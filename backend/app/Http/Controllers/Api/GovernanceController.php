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
    private const STAFF_VISIBLE_ACTOR_ROLES = [...User::MEMBER_ROLES, User::STAFF_ROLE];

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
        $viewer = $request->user();
        $scoped = $viewer->isAdministrativeStaff();
        $query = DB::table('action_audits')
            ->leftJoin('users as audit_actor', 'audit_actor.id', '=', 'action_audits.actor_id')
            // A stale authorized session cannot query under a role the account no longer has.
            ->whereExists(DB::table('users')->where('id', $viewer->id)->where('role', $viewer->role)->where('is_active', true))
            ->select([
                'action_audits.id', 'action_audits.actor_id', 'audit_actor.name as actor_current_name',
                'action_audits.action', 'action_audits.target_type', 'action_audits.target_id',
                'action_audits.outcome', 'action_audits.before', 'action_audits.after', 'action_audits.created_at',
            ]);
        if ($scoped) {
            // Require both event-time proof and a known, currently non-superadmin actor.
            $query->whereIn('action_audits.actor_role', self::STAFF_VISIBLE_ACTOR_ROLES)
                ->whereIn('audit_actor.role', self::STAFF_VISIBLE_ACTOR_ROLES);
        } else {
            $query->addSelect('action_audits.correlation_id');
        }
        foreach (['actor_id', 'action', 'outcome'] as $field) {
            if (isset($data[$field])) {
                $query->where('action_audits.'.$field, $data[$field]);
            }
        }
        $timezone = config('app.display_timezone');
        if (isset($data['from'])) {
            $query->where('action_audits.created_at', '>=', Carbon::parse($data['from'], $timezone)->utc());
        }
        if (isset($data['to'])) {
            $query->where('action_audits.created_at', '<', Carbon::parse($data['to'], $timezone)->addDay()->utc());
        }

        $page = $query->orderByDesc('action_audits.id')->paginate($data['per_page'] ?? 25);
        // Current target names could reflect hidden changes made after the recorded event.
        $targetLabels = $scoped ? [] : $this->auditTargetLabels($page->getCollection());
        $page->through(function (object $entry) use ($targetLabels): object {
            $entry->created_at = $entry->created_at === null ? null : Carbon::parse($entry->created_at, 'UTC')->toISOString();
            $entry->target_current_label = $entry->outcome === 'success'
                ? ($targetLabels[$entry->target_type] ?? collect())->get($entry->target_id)
                : null;

            return $entry;
        });

        return response()->json(['data' => $page, 'retention_days' => config('governance.audit_retention_days')]);
    }

    private function auditTargetLabels(Collection $entries): array
    {
        $labels = [];
        $groups = $entries->where('outcome', 'success')->groupBy('target_type');
        foreach (self::AUDIT_LABEL_COLUMNS as $table => $column) {
            $ids = $groups->get($table, collect())->pluck('target_id')
                ->filter(fn ($id): bool => filter_var($id, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) !== false)
                ->unique();
            if ($ids->isEmpty()) {
                continue;
            }

            $labels[$table] = DB::table($table)->whereIn('id', $ids)->pluck($column, 'id');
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
