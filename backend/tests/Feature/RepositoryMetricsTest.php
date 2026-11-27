<?php

namespace Tests\Feature;

use App\Models\AcademicProduct;
use App\Models\News;
use App\Models\ProductType;
use App\Models\RepositoryMetricEvent;
use App\Models\ResearchLine;
use App\Models\SubjectArea;
use App\Models\User;
use App\Repositories\RepositoryMetricsRepository;
use App\Services\RepositoryMetricsService;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class RepositoryMetricsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(ValidateCsrfToken::class);
    }

    public function test_page_counter_accepts_only_allowlisted_pages_and_published_product_codes(): void
    {
        $firstLoad = (string) Str::uuid();
        $this->postJson('/api/metrics/page-visits', ['page' => 'portal', 'event_id' => $firstLoad])->assertOk()->assertJsonPath('count', 1);
        $this->postJson('/api/metrics/page-visits', ['page' => 'portal', 'event_id' => $firstLoad])->assertOk()->assertJsonPath('count', 1);
        $this->postJson('/api/metrics/page-visits', ['page' => 'portal', 'event_id' => (string) Str::uuid()])->assertOk()->assertJsonPath('count', 2);
        $this->getJson('/api/metrics/page-visits?page=portal')->assertOk()->assertJsonPath('count', 2);
        $this->postJson('/api/metrics/page-visits', ['page' => '../admin/users', 'event_id' => (string) Str::uuid()])->assertUnprocessable();
        $this->postJson('/api/metrics/page-visits', ['page' => 'product:AP-'.str_repeat('A', 26), 'event_id' => (string) Str::uuid()])->assertNotFound();

        $owner = User::factory()->create();
        $product = $this->createProduct($owner, 'published');
        $this->postJson('/api/metrics/page-visits', ['page' => 'product:'.$product->code, 'event_id' => (string) Str::uuid()])->assertOk()->assertJsonPath('count', 1);

        $draft = $this->createProduct($owner, 'draft');
        $this->postJson('/api/metrics/page-visits', ['page' => 'product:'.$draft->code, 'event_id' => (string) Str::uuid()])->assertNotFound();
    }

    public function test_page_counter_accepts_only_published_news_slugs(): void
    {
        $published = News::query()->create([
            'title' => 'Published story',
            'slug' => 'published-story',
            'summary' => 'Summary',
            'body' => 'Body',
            'status' => 'published',
            'published_at' => now(),
        ]);
        News::query()->create([
            'title' => 'Draft story',
            'slug' => 'draft-story',
            'summary' => 'Summary',
            'body' => 'Body',
            'status' => 'draft',
        ]);

        $eventId = (string) Str::uuid();
        $this->postJson('/api/metrics/page-visits', ['page' => 'news:'.$published->slug, 'event_id' => $eventId])
            ->assertOk()->assertJsonPath('count', 1);
        $this->postJson('/api/metrics/page-visits', ['page' => 'news:'.$published->slug, 'event_id' => $eventId])
            ->assertOk()->assertJsonPath('count', 1);
        $this->postJson('/api/metrics/page-visits', ['page' => 'news:'.$published->slug, 'event_id' => (string) Str::uuid()])
            ->assertOk()->assertJsonPath('count', 2);
        $this->getJson('/api/metrics/page-visits?page=news%3Apublished-story')
            ->assertOk()->assertJsonPath('count', 2);

        $this->postJson('/api/metrics/page-visits', ['page' => 'news:draft-story', 'event_id' => (string) Str::uuid()])->assertNotFound();
        $this->getJson('/api/metrics/page-visits?page=news%3Adraft-story')->assertNotFound();
        $this->getJson('/api/metrics/page-visits?page=news%3Aunknown-story')->assertNotFound();
        $this->postJson('/api/metrics/page-visits', ['page' => 'news:Bad--Slug', 'event_id' => (string) Str::uuid()])->assertUnprocessable();
        $this->assertDatabaseCount('repository_metric_events', 2);
    }

    public function test_page_counter_rate_limits_repeated_events(): void
    {
        foreach (range(1, 30) as $_) {
            $this->postJson('/api/metrics/page-visits', ['page' => 'portal', 'event_id' => (string) Str::uuid()])->assertOk();
        }

        $this->postJson('/api/metrics/page-visits', ['page' => 'portal', 'event_id' => (string) Str::uuid()])->assertTooManyRequests();
    }

    public function test_reports_aggregate_counts_and_exclude_unpublished_products_and_personal_data(): void
    {
        $owner = User::factory()->create();
        $published = $this->createProduct($owner, 'published');
        $this->createProduct($owner, 'draft');
        $metrics = app(RepositoryMetricsService::class);
        $metrics->recordProductView($published->code);
        $metrics->recordProductView($published->code);
        $metrics->recordProductDownload($published->code);
        $metrics->recordLoginAttempt(true);
        $metrics->recordLoginAttempt(false);

        $this->getJson('/api/admin/reports')->assertUnauthorized();
        $teacher = User::factory()->create(['role' => 'teacher']);
        $this->actingAs($teacher)->getJson('/api/admin/reports')->assertForbidden();

        $admin = User::factory()->create(['role' => 'administrator']);
        $response = $this->actingAs($admin)->getJson('/api/admin/reports')->assertOk()
            ->assertJsonPath('data.business.academic_products_total', 2)
            ->assertJsonPath('data.business.published_products', 1)
            ->assertJsonPath('data.access.accepted_logins', 1)
            ->assertJsonPath('data.access.failed_logins', 1)
            ->assertJsonPath('data.access.most_viewed_products.0.views', 2)
            ->assertJsonPath('data.access.most_downloaded_products.0.downloads', 1)
            ->assertJsonMissing(['owner_id' => $owner->id])
            ->assertJsonMissing(['email' => $owner->email]);

        $this->assertSame([$published->code], array_column($response->json('data.access.most_viewed_products'), 'code'));
    }

    public function test_public_product_view_counts_only_after_public_detail_is_resolved(): void
    {
        $product = $this->createProduct(User::factory()->create(), 'published');
        $viewEventId = (string) Str::uuid();
        $this->withHeader('X-Event-ID', $viewEventId)->getJson('/api/portal/products/'.$product->code)->assertOk();
        $this->withHeader('X-Event-ID', $viewEventId)->getJson('/api/portal/products/'.$product->code)->assertOk();
        $this->withHeader('X-Event-ID', (string) Str::uuid())->getJson('/api/portal/products/'.$product->code)->assertOk();
        $this->getJson('/api/portal/products/AP-'.str_repeat('B', 26))->assertNotFound();

        $admin = User::factory()->create(['role' => 'administrator']);
        $this->actingAs($admin)->getJson('/api/admin/reports')->assertJsonPath('data.access.most_viewed_products.0.views', 2);
    }

    public function test_login_attempts_feed_aggregate_report_counts(): void
    {
        $user = User::factory()->create(['email' => 'login-metric@example.test', 'password' => 'correct-password']);
        $this->withHeader('Origin', 'http://localhost:8081')->postJson('/api/login', ['email' => $user->email, 'password' => 'incorrect-password'])->assertUnprocessable();
        $this->withHeader('Origin', 'http://localhost:8081')->postJson('/api/login', ['email' => $user->email, 'password' => 'correct-password'])->assertOk();

        $metrics = app(RepositoryMetricsRepository::class);
        $this->assertSame(1, $metrics->count('login:accepted'));
        $this->assertSame(1, $metrics->count('login:failed'));
    }

    public function test_detailed_login_audit_is_admin_only_and_keeps_encrypted_ip_and_success_user(): void
    {
        $this->getJson('/api/admin/login-events')->assertUnauthorized();
        $this->withHeader('Origin', 'http://localhost:8081')->postJson('/api/login', ['email' => 'malformed', 'password' => ''])->assertUnprocessable();
        $user = User::factory()->create(['email' => 'audit@example.test', 'password' => 'correct-password']);
        $this->withHeader('Origin', 'http://localhost:8081')->withServerVariables(['REMOTE_ADDR' => '192.0.2.42'])
            ->postJson('/api/login', ['email' => $user->email, 'password' => 'wrong-password'])->assertUnprocessable();
        $inactive = User::factory()->create(['is_active' => false, 'password' => 'inactive-password']);
        $this->withHeader('Origin', 'http://localhost:8081')->withServerVariables(['REMOTE_ADDR' => '192.0.2.42'])
            ->postJson('/api/login', ['email' => $inactive->email, 'password' => 'inactive-password'])->assertUnprocessable();
        $this->withHeader('Origin', 'http://localhost:8081')->withServerVariables(['REMOTE_ADDR' => '192.0.2.42'])
            ->postJson('/api/login', ['email' => $user->email, 'password' => 'correct-password'])->assertOk();

        $this->assertDatabaseCount('repository_metric_events', 3);
        $success = RepositoryMetricEvent::query()->where('outcome', 'accepted')->firstOrFail();
        $failure = RepositoryMetricEvent::query()->where('outcome', 'wrong_credentials')->firstOrFail();
        $inactiveEvent = RepositoryMetricEvent::query()->where('outcome', 'inactive_account')->firstOrFail();
        $this->assertSame($user->id, $success->user_id);
        $this->assertNull($failure->user_id);
        $this->assertNull($inactiveEvent->user_id);
        $this->assertNotSame('192.0.2.42', $success->getRawOriginal('source_ip'));
        $this->assertSame('192.0.2.42', $success->source_ip);

        $this->postJson('/api/logout')->assertOk();
        $teacher = User::factory()->create(['role' => 'teacher']);
        $this->actingAs($teacher)->getJson('/api/admin/login-events')->assertForbidden();
        $inactiveAdmin = User::factory()->create(['role' => 'administrator', 'is_active' => false]);
        $this->actingAs($inactiveAdmin)->getJson('/api/admin/login-events')->assertUnauthorized();
        $admin = User::factory()->create(['role' => 'administrator']);
        $this->actingAs($admin)->getJson('/api/admin/login-events')->assertOk()
            ->assertJsonPath('data.data.0.source_ip', '192.0.2.42');
    }

    public function test_validation_fallback_is_spanish(): void
    {
        $this->postJson('/api/metrics/page-visits', [])->assertUnprocessable()
            ->assertJsonPath('errors.page.0', 'El campo página es obligatorio.');
        $this->postJson('/api/login', [])->assertUnprocessable()
            ->assertJsonPath('errors.email.0', 'Ingresá tu correo electrónico.');
    }

    private function createProduct(User $owner, string $status): AcademicProduct
    {
        $type = ProductType::query()->where('is_active', true)->firstOrFail();
        $line = ResearchLine::query()->firstOrCreate(['name' => 'Métrica investigación'], ['is_active' => true]);
        $area = SubjectArea::query()->firstOrCreate(['name' => 'Métrica temática'], ['is_active' => true]);

        return AcademicProduct::query()->create([
            'code' => 'AP-'.strtoupper((string) Str::ulid()),
            'owner_id' => $owner->id,
            'product_type_id' => $type->id,
            'research_line_id' => $line->id,
            'subject_area_id' => $area->id,
            'title' => 'Producto de prueba '.$status,
            'career_unit' => 'Administración de Empresas',
            'production_year' => 2025,
            'summary' => 'Resumen de prueba.',
            'keywords' => ['prueba'],
            'status' => $status,
            'published_at' => $status === 'published' ? now() : null,
        ]);
    }
}
