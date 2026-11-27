<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\NavigationItem;
use App\Models\User;
use App\Services\InstitutionalSettingsService;
use App\Services\NavigationMenuService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class GovernanceController extends Controller
{
    private const REVIEW_AUDIT_ACTIONS = [
        'POST api/admin/catalog/products/{product}/observe',
        'POST api/admin/catalog/products/{product}/reject',
        'POST api/admin/catalog/products/{product}/approve',
        'POST api/admin/catalog/products/{product}/releases/{release}/review/{action}',
    ];

    private const ACCOUNT_AUDIT_ACTIONS = [
        'POST api/admin/users',
        'PUT api/admin/users/{user}',
        'PATCH api/admin/users/{user}',
    ];

    private const AUDIT_LABEL_COLUMNS = [
        'users' => 'name',
        'academic_products' => 'title',
        'research_projects' => 'title',
        'extension_records' => 'title',
        'news' => 'title',
        'product_types' => 'name',
        'research_lines' => 'name',
        'subject_areas' => 'name',
        'extension_types' => 'name',
        'navigation_items' => 'label',
    ];

    public function audits(Request $request)
    {
        $data = $request->validate(['actor_id' => ['sometimes', 'integer', 'min:1'], 'action' => ['sometimes', 'string', 'max:160'], 'outcome' => ['sometimes', 'in:success,failed'], 'from' => ['sometimes', 'date_format:Y-m-d'], 'to' => ['sometimes', 'date_format:Y-m-d', ...($request->filled('from') ? ['after_or_equal:from'] : [])], 'page' => ['sometimes', 'integer', 'min:1', 'max:100000'], 'per_page' => ['sometimes', 'integer', 'between:1,50']]);
        $query = DB::table('action_audits');
        $actor = $request->user();
        $scoped = $actor->isAdministrativeStaff();
        if ($scoped) {
            $query->select(['id', 'actor_id', 'action', 'target_type', 'target_id', 'outcome', 'created_at'])
                ->where(function ($query) use ($actor): void {
                    $query->whereIn('action', self::REVIEW_AUDIT_ACTIONS)
                        ->orWhere(fn ($query) => $query->whereIn('action', self::ACCOUNT_AUDIT_ACTIONS)->where('actor_id', $actor->id));
                });
            if (isset($data['actor_id']) && (int) $data['actor_id'] !== $actor->id) {
                $query->whereRaw('1 = 0');
            }
        }
        foreach (['actor_id', 'action', 'outcome'] as $field) {
            if (isset($data[$field])) {
                $query->where($field, $data[$field]);
            }
        }
        $timezone = config('app.display_timezone');
        if (isset($data['from'])) {
            $query->where('created_at', '>=', Carbon::parse($data['from'], $timezone)->utc());
        }
        if (isset($data['to'])) {
            $query->where('created_at', '<', Carbon::parse($data['to'], $timezone)->addDay()->utc());
        }

        $page = $query->orderByDesc('id')->paginate($data['per_page'] ?? 25);
        $entries = $page->getCollection();
        $actorNames = $scoped
            ? collect([$actor->id => $actor->name])
            : DB::table('users')->whereIn('id', $entries->pluck('actor_id')->filter()->unique())->pluck('name', 'id');
        $targetLabels = $this->auditTargetLabels($entries, $scoped);
        $page->through(function (object $entry) use ($actor, $scoped, $actorNames, $targetLabels): object {
            $entry->created_at = $entry->created_at === null ? null : Carbon::parse($entry->created_at, 'UTC')->toISOString();
            if ($scoped) {
                $entry->actor_id = (int) $entry->actor_id === $actor->id ? $actor->id : null;
            }
            $entry->actor_current_name = $actorNames->get($entry->actor_id);
            $entry->target_current_label = $entry->outcome === 'success'
                ? ($targetLabels[$entry->target_type] ?? collect())->get($entry->target_id)
                : null;

            return $entry;
        });

        return response()->json(['data' => $page, 'retention_days' => config('governance.audit_retention_days')]);
    }

    private function auditTargetLabels(Collection $entries, bool $scoped): array
    {
        $labels = [];
        $columns = $scoped ? ['users' => 'name'] : self::AUDIT_LABEL_COLUMNS;
        $groups = $entries->where('outcome', 'success')->groupBy('target_type');
        foreach ($columns as $table => $column) {
            $ids = $groups->get($table, collect())->pluck('target_id')
                ->filter(fn ($id): bool => filter_var($id, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) !== false)
                ->unique();
            if ($ids->isEmpty()) {
                continue;
            }

            $query = DB::table($table)->whereIn('id', $ids);
            if ($scoped) {
                // The page already limits account actions to this actor. Only the
                // accounts still visible in the staff directory can supply labels.
                $query->whereIn('role', User::MEMBER_ROLES);
            }
            $labels[$table] = $query->pluck($column, 'id');
        }

        return $labels;
    }

    public function menu()
    {
        return response()->json(['data' => NavigationItem::query()->whereIn('route_key', NavigationMenuService::ROUTES)->orderBy('sort_order')->orderBy('id')->get(), 'protected_entry' => 'settings']);
    }

    public function updateMenu(Request $request, NavigationItem $item)
    {
        abort_unless($item->route_key !== 'settings' && in_array($item->route_key, NavigationMenuService::ROUTES, true), 404);
        $data = $request->validate([
            'route_key' => ['prohibited'], 'label' => ['required', 'string', 'max:80', 'regex:/^[\pL\pN .,:()–—\-]+$/u', 'not_regex:/(?:javascript|vbscript|data)\s*:/i'],
            'sort_order' => ['required', 'integer', 'between:0,999'], 'is_visible' => ['required', 'boolean'],
            'roles' => ['required', 'array', 'min:1', 'max:4'], 'roles.*' => ['required', Rule::in(['visitor', 'student', 'teacher', 'administrator']), 'distinct'],
        ]);
        $item->update($data);

        return response()->json(['data' => $item]);
    }

    public function settings(InstitutionalSettingsService $service)
    {
        return response()->json(['data' => $service->publicValues()]);
    }

    public function updateSettings(Request $request, InstitutionalSettingsService $service)
    {
        $plain = ['nullable', 'string', 'not_regex:/[<>\x00-\x08\x0B\x0C\x0E-\x1F]/u'];
        $rules = ['version' => ['required', 'integer', 'min:1'], 'values' => ['required', 'array:'.implode(',', InstitutionalSettingsService::FIELDS)]];
        foreach (InstitutionalSettingsService::FIELDS as $field) {
            $rules['values.'.$field] = ['sometimes', ...$plain, 'max:'.(in_array($field, ['description', 'public_policy'], true) ? 2000 : 255)];
        }
        foreach (['name', 'faculty', 'career'] as $field) {
            $rules['values.'.$field] = ['sometimes', 'required', 'string', 'max:200', 'not_regex:/[<>\x00-\x1F]/u'];
        }
        $rules['values.email'][] = 'email';
        $rules['values.website'][] = 'url:http,https';
        $rules['values.website'][] = function (string $attribute, mixed $value, \Closure $fail): void {
            if (is_string($value) && (parse_url($value, PHP_URL_USER) !== null || parse_url($value, PHP_URL_PASS) !== null)) {
                $fail('El sitio institucional no puede incluir credenciales.');
            }
        };
        $data = $request->validate($rules);

        return response()->json(['data' => $service->update(array_map(fn ($value) => $value ?? '', $data['values']), $data['version'], $request->user()->id)]);
    }
}
