<?php

namespace App\Services;

use App\Models\AcademicProduct;
use App\Models\ExtensionRecord;
use App\Models\News;
use App\Models\ResearchProject;
use App\Models\User;
use App\Repositories\RepositoryMetricsRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class RepositoryMetricsService
{
    private const PAGE_KEYS = [
        'portal', 'login', 'member-catalog', 'member-research-extension',
        'admin-users', 'admin-news', 'admin-catalog', 'admin-research-extension', 'admin-reports',
        'admin-audit', 'admin-backups', 'admin-settings',
    ];

    private const STAFF_PAGE_KEYS = ['admin-users', 'admin-reports', 'admin-audit'];

    public function __construct(private readonly RepositoryMetricsRepository $metrics) {}

    public function recordPageVisit(string $page, ?User $user, string $eventId): int
    {
        $page = $this->validatedPage($page, $user);
        $this->metrics->recordEvent(['id' => $eventId, 'event_type' => 'page_view', 'metric_key' => 'page:'.$page]);

        return $this->metrics->count('page:'.$page);
    }

    public function pageVisitCount(string $page, ?User $user): int
    {
        $page = $this->validatedPage($page, $user);

        return $this->metrics->count('page:'.$page);
    }

    public function recordLoginAttempt(bool $accepted, ?User $user = null, ?string $sourceIp = null, string $failureOutcome = 'failed'): void
    {
        $outcome = $accepted ? 'accepted' : $failureOutcome;
        $this->metrics->recordEvent([
            'id' => (string) Str::uuid(),
            'event_type' => 'login',
            'metric_key' => 'login:'.($accepted ? 'accepted' : 'failed'),
            'outcome' => $outcome,
            'user_id' => $accepted ? $user?->id : null,
            'source_ip' => $sourceIp,
        ]);
    }

    public function recordProductView(string $code, ?string $eventId = null): void
    {
        $this->recordPublishedProductMetric($code, 'product-view:', $eventId);
    }

    public function recordProductDownload(string $code, ?string $eventId = null): void
    {
        $this->recordPublishedProductMetric($code, 'product-download:', $eventId);
    }

    public function reports(User $actor): array
    {
        $products = AcademicProduct::query();
        $byStatus = (clone $products)->select('status', DB::raw('COUNT(*) AS total'))->groupBy('status')->pluck('total', 'status');
        $byType = (clone $products)->join('product_types', 'product_types.id', '=', 'academic_products.product_type_id')
            ->select('product_types.name', DB::raw('COUNT(*) AS total'))->groupBy('product_types.name')->orderBy('product_types.name')->get();
        $byYear = (clone $products)->select('production_year', DB::raw('COUNT(*) AS total'))->groupBy('production_year')->orderByDesc('production_year')->get();

        $pageVisits = $this->metrics->counts('page:');
        $popular = collect();
        if ($actor->isAdministrator()) {
            $views = $this->metrics->counts('product-view:');
            $downloads = $this->metrics->counts('product-download:');
            $published = AcademicProduct::query()->where('status', 'published')->orderBy('code')->get(['code', 'title']);
            $popular = $published->map(fn (AcademicProduct $product) => [
                'code' => $product->code,
                'title' => $product->title,
                'views' => $views['product-view:'.$product->code] ?? 0,
                'downloads' => $downloads['product-download:'.$product->code] ?? 0,
            ]);
        } else {
            $pageVisits = array_filter($pageVisits, fn (string $key): bool => ! str_starts_with($key, 'page:admin-')
                || in_array(substr($key, 5), self::STAFF_PAGE_KEYS, true), ARRAY_FILTER_USE_KEY);
        }

        return [
            'business' => [
                'academic_products_total' => (clone $products)->count(),
                'published_products' => (int) ($byStatus['published'] ?? 0),
                'research_projects' => ResearchProject::query()->count(),
                'extension_records' => ExtensionRecord::query()->count(),
                'by_status' => $byStatus->map(fn ($count) => (int) $count),
                'by_type' => $byType,
                'by_year' => $byYear,
            ],
            'access' => [
                'accepted_logins' => $this->metrics->count('login:accepted'),
                'failed_logins' => $this->metrics->count('login:failed'),
                'page_visits' => $pageVisits,
                'most_viewed_products' => $popular->filter(fn (array $product) => $product['views'] > 0)->sortByDesc('views')->take(10)->values(),
                'most_downloaded_products' => $popular->filter(fn (array $product) => $product['downloads'] > 0)->sortByDesc('downloads')->take(10)->values(),
            ],
        ];
    }

    private function recordPublishedProductMetric(string $code, string $prefix, ?string $eventId): void
    {
        DB::transaction(function () use ($code, $prefix, $eventId): void {
            $product = AcademicProduct::query()->where('code', $code)->where('status', 'published')->lockForUpdate()->first();
            abort_if($product === null, 404, 'El producto solicitado no está publicado.');
            $this->metrics->recordEvent([
                'id' => $eventId ?? (string) Str::uuid(),
                'event_type' => $prefix === 'product-view:' ? 'product_view' : 'product_download',
                'metric_key' => $prefix.$product->code,
            ]);
        });
    }

    private function validatedPage(string $page, ?User $user): string
    {
        if (preg_match('/^product:(AP-[A-Z0-9]{26})$/', $page, $matches) === 1) {
            abort_unless(AcademicProduct::query()->where('code', $matches[1])->where('status', 'published')->exists(), 404);
        } elseif (preg_match('/^news:([a-z0-9]+(?:-[a-z0-9]+)*)$/', $page, $matches) === 1) {
            abort_unless(News::query()->where('slug', $matches[1])->where('status', 'published')->exists(), 404);
        } else {
            abort_unless(in_array($page, self::PAGE_KEYS, true), 422, 'La página indicada no está habilitada para métricas.');
            if (str_starts_with($page, 'admin-')) {
                abort_unless($user?->canReviewSubmissions() && ($user->isAdministrator() || in_array($page, self::STAFF_PAGE_KEYS, true)), 403);
            } elseif (str_starts_with($page, 'member-')) {
                abort_unless($user !== null, 401);
                abort_unless($user->canUseAuthorWorkspace(), 403);
            }
        }

        return $page;
    }
}
