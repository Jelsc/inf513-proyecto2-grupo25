<?php

namespace Tests\Feature;

use App\Models\AcademicProduct;
use App\Models\NavigationItem;
use App\Models\ProductRelease;
use App\Models\ResearchLine;
use App\Models\SubjectArea;
use App\Models\User;
use App\Services\AcademicProductService;
use App\Services\ActionAuditService;
use App\Services\RepositoryMetricsService;
use App\Services\UserAccountService;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Tests\TestCase;

class AdministrativeStaffAccessTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(ValidateCsrfToken::class);
        $this->withHeader('Origin', 'http://localhost:8081');
        Storage::fake('academic_private');
    }

    public function test_staff_only_list_create_and_update_teacher_and_student_accounts(): void
    {
        $master = $this->user('administrator');
        $staff = $this->user(User::STAFF_ROLE);
        $peer = $this->user(User::STAFF_ROLE);
        $teacher = $this->user('teacher');
        $student = $this->user('student');

        $directory = $this->actingAs($staff)->getJson('/api/admin/users')->assertOk()->assertJsonCount(2, 'data');
        $this->assertEqualsCanonicalizing([$teacher->id, $student->id], array_column($directory->json('data'), 'id'));
        $new = $this->postJson('/api/admin/users', $this->account('teacher'))->assertCreated()->assertJsonPath('data.role', 'teacher')->json('data.id');
        $this->putJson("/api/admin/users/{$new}", ['role' => 'student'])->assertOk()->assertJsonPath('data.role', 'student');
        $this->patchJson("/api/admin/users/{$new}", ['is_active' => false])->assertOk()->assertJsonPath('data.is_active', false);
        $this->patchJson("/api/admin/users/{$new}", ['is_active' => true])->assertOk()->assertJsonPath('data.is_active', true);
        $this->patchJson("/api/admin/users/{$teacher->id}", ['email' => 'different@example.test'])->assertForbidden();
        $this->patchJson("/api/admin/users/{$teacher->id}", ['password' => 'different-password'])->assertForbidden();
        $this->postJson('/api/admin/users', $this->account(User::STAFF_ROLE))->assertForbidden();
        $this->patchJson("/api/admin/users/{$teacher->id}", ['role' => User::STAFF_ROLE])->assertForbidden();
        $this->patchJson("/api/admin/users/{$teacher->id}", ['role' => 'administrator'])->assertUnprocessable();
        foreach ([$master, $staff, $peer] as $protected) {
            $this->patchJson("/api/admin/users/{$protected->id}", ['is_active' => false])->assertForbidden();
            $this->putJson("/api/admin/users/{$protected->id}", ['name' => 'Should not change'])->assertForbidden();
            $this->assertTrue($protected->refresh()->is_active);
        }
    }

    public function test_master_can_provision_and_maintain_staff_without_converting_accounts_or_mutating_a_master(): void
    {
        $master = $this->user('administrator');
        $otherMaster = $this->user('administrator');
        $member = $this->user('student');
        $directory = '/api/admin/users';
        $created = $this->actingAs($master)->postJson($directory, $this->account(User::STAFF_ROLE))
            ->assertCreated()->assertJsonPath('data.role', User::STAFF_ROLE)->assertJsonPath('data.is_active', true)->assertJsonMissingPath('data.password');
        $staffId = $created->json('data.id');
        $this->putJson("$directory/$staffId", ['name' => 'Personal actualizado', 'role' => User::STAFF_ROLE])
            ->assertOk()->assertJsonPath('data.name', 'Personal actualizado');
        $this->patchJson("$directory/$staffId", ['is_active' => false])->assertOk()->assertJsonPath('data.is_active', false);
        $this->patchJson("$directory/$staffId", ['role' => 'teacher'])->assertForbidden();
        $this->patchJson("$directory/{$member->id}", ['role' => User::STAFF_ROLE])->assertForbidden();
        $this->patchJson("$directory/{$master->id}", ['password' => 'not-a-real-password'])->assertForbidden();
        $this->patchJson("$directory/{$otherMaster->id}", ['role' => 'student', 'is_active' => false])->assertForbidden();
        $this->assertDatabaseCount('users', 4);
        $this->assertTrue($otherMaster->refresh()->is_active);
        $this->assertSame('administrator', $otherMaster->role);
    }

    public function test_account_writes_recheck_persisted_actor_and_target_roles(): void
    {
        $staff = $this->user(User::STAFF_ROLE);
        $target = $this->user('teacher');
        $accounts = app(UserAccountService::class);
        DB::table('users')->where('id', $target->id)->update(['role' => User::STAFF_ROLE]);
        try {
            $accounts->update($staff, $target, ['is_active' => false]);
            $this->fail('A stale target role must not authorize a status change.');
        } catch (HttpExceptionInterface $exception) {
            $this->assertSame(403, $exception->getStatusCode());
        }
        $this->assertTrue($target->refresh()->is_active);

        $staleMaster = $this->user('administrator');
        DB::table('users')->where('id', $staleMaster->id)->update(['role' => 'student']);
        try {
            $accounts->create($staleMaster, $this->account(User::STAFF_ROLE));
            $this->fail('A stale master role must not authorize a new staff account.');
        } catch (HttpExceptionInterface $exception) {
            $this->assertSame(403, $exception->getStatusCode());
        }
        $this->assertDatabaseCount('users', 3);
    }

    public function test_staff_cannot_open_master_or_author_workspace_endpoints_even_with_menu_visibility(): void
    {
        $master = $this->user('administrator');
        $staff = $this->user(User::STAFF_ROLE);
        $product = $this->product($staff);
        $backup = (string) Str::uuid();
        DB::table('backup_runs')->insert(['id' => $backup, 'actor_id' => $master->id, 'status' => 'ready', 'driver' => 'sqlite', 'key_id' => 'fixture', 'schema_version' => str_repeat('a', 64)]);
        $navigation = NavigationItem::query()->where('route_key', 'backups')->firstOrFail();
        $this->actingAs($master)->patchJson("/api/admin/navigation/{$navigation->id}", [
            'label' => 'Backups', 'sort_order' => 50, 'is_visible' => true, 'roles' => ['administrator'],
        ])->assertOk();
        $this->getJson('/api/admin/backups')->assertOk();
        $this->getJson("/api/admin/backups/$backup/history")->assertOk();

        $menu = $this->actingAs($staff)->getJson('/api/navigation-menu')->assertOk();
        $this->assertEqualsCanonicalizing(['portal', 'news-admin', 'catalog', 'research-extension', 'users', 'reports', 'audit'], array_column($menu->json('data'), 'route_key'));
        $this->getJson('/api/institutional-settings')->assertOk();
        foreach ([
            ['GET', '/api/admin/navigation'], ['PATCH', "/api/admin/navigation/{$navigation->id}"],
            ['GET', '/api/admin/institutional-settings'], ['PATCH', '/api/admin/institutional-settings'],
            ['POST', '/api/admin/reauthenticate'], ['GET', '/api/admin/backups'], ['POST', '/api/admin/backups'],
            ['GET', "/api/admin/backups/$backup/history"], ['GET', "/api/admin/backups/$backup/download"], ['POST', "/api/admin/backups/$backup/restore"],
            ['GET', '/api/admin/login-events'], ['GET', '/api/admin/reports/products.csv'],
            ['GET', '/api/catalog/products'], ['GET', '/api/catalog/taxonomies'], ['POST', '/api/catalog/products'],
            ['PUT', "/api/catalog/products/{$product->id}"], ['GET', "/api/catalog/products/{$product->id}/publication"],
            ['GET', "/api/catalog/products/{$product->id}/history"], ['GET', "/api/catalog/products/{$product->id}/files"],
            ['POST', "/api/catalog/products/{$product->id}/files"], ['POST', "/api/catalog/products/{$product->id}/submit"],
            ['POST', "/api/catalog/products/{$product->id}/revise"], ['POST', "/api/catalog/products/{$product->id}/authorization"],
            ['POST', "/api/catalog/products/{$product->id}/releases"], ['PATCH', "/api/catalog/products/{$product->id}/releases/1"],
            ['POST', "/api/catalog/products/{$product->id}/releases/1/file"], ['POST', "/api/catalog/products/{$product->id}/releases/1/submit"],
            ['POST', "/api/catalog/products/{$product->id}/publication-requests"], ['POST', "/api/catalog/products/{$product->id}/publication-requests/1/decision"],
            ['POST', "/api/catalog/products/{$product->id}/withdraw"],
            ['GET', '/api/research/projects'], ['POST', '/api/research/projects'],
            ['GET', '/api/extension/types'], ['GET', '/api/extension/records'], ['POST', '/api/extension/records'],
        ] as [$method, $path]) {
            $this->json($method, $path)->assertForbidden();
        }

        $menuPreference = NavigationItem::query()->where('route_key', 'reports')->firstOrFail();
        $menuPreference->update(['is_visible' => false]);
        $this->getJson('/api/navigation-menu')->assertJsonMissing(['route_key' => 'reports']);
        $this->getJson('/api/admin/reports')->assertOk();
    }

    public function test_only_active_administrative_roles_can_manage_taxonomies_and_extension_types(): void
    {
        $routes = [
            '/api/admin/catalog/taxonomies/product-types' => ['group' => 'academic'],
            '/api/admin/catalog/taxonomies/research-lines' => [],
            '/api/admin/catalog/taxonomies/subject-areas' => [],
            '/api/admin/extension/types' => [],
        ];
        foreach (array_keys($routes) as $path) {
            $this->getJson($path)->assertUnauthorized();
        }
        foreach (['student', 'teacher'] as $role) {
            $this->actingAs($this->user($role));
            $this->getJson('/api/catalog/taxonomies')->assertOk();
            $this->getJson('/api/extension/types')->assertOk();
            foreach (array_keys($routes) as $path) {
                $this->getJson($path)->assertForbidden();
                $this->postJson($path, ['name' => 'Not allowed'])->assertForbidden();
                $this->patchJson("$path/1", ['name' => 'Not allowed'])->assertForbidden();
            }
        }
        $staff = $this->user(User::STAFF_ROLE);
        $master = $this->user('administrator');
        foreach ($routes as $path => $attributes) {
            $this->actingAs($staff)->getJson($path)->assertOk();
            $id = $this->postJson($path, ['name' => 'New taxonomy'] + $attributes)->assertCreated()->json('data.id');
            $this->putJson("$path/$id", ['name' => 'Renamed taxonomy'] + $attributes)->assertOk()->assertJsonPath('data.name', 'Renamed taxonomy');
            $this->patchJson("$path/$id", ['is_active' => false])->assertOk()->assertJsonPath('data.is_active', false);
            $this->deleteJson("$path/$id")->assertMethodNotAllowed();
            $this->actingAs($master)->getJson($path)->assertOk()->assertJsonFragment(['id' => $id, 'name' => 'Renamed taxonomy', 'is_active' => false]);
        }
        $staff->update(['is_active' => false]);
        foreach (array_keys($routes) as $path) {
            $this->actingAs($staff)->getJson($path)->assertUnauthorized();
            $this->postJson($path)->assertUnauthorized();
        }
    }

    public function test_operations_reads_are_denied_to_visitors_members_and_inactive_staff(): void
    {
        $paths = ['/api/admin/users', '/api/admin/catalog/review-queue', '/api/admin/reports', '/api/admin/action-audits'];
        foreach ($paths as $path) {
            $this->getJson($path)->assertUnauthorized();
        }
        foreach (['teacher', 'student'] as $role) {
            $this->actingAs($this->user($role));
            $this->getJson('/api/catalog/products')->assertOk();
            foreach ($paths as $path) {
                $this->getJson($path)->assertForbidden();
            }
        }
        $inactive = User::factory()->create(['role' => User::STAFF_ROLE, 'is_active' => false]);
        foreach ($paths as $path) {
            $this->actingAs($inactive)->getJson($path)->assertUnauthorized();
        }
        $this->actingAs($inactive)->withoutHeader('Origin')->getJson('/api/admin/reports')->assertUnauthorized();
    }

    public function test_staff_can_publish_approved_catalog_products_and_versions_with_matching_authorization(): void
    {
        $owner = $this->user('teacher');
        $staff = $this->user(User::STAFF_ROLE);
        $student = $this->user('student');
        $inactive = User::factory()->create(['role' => User::STAFF_ROLE, 'is_active' => false]);
        $product = $this->product($owner);
        $other = $this->product($owner);
        $path = "/api/catalog/products/{$product->id}";
        $review = "/api/admin/catalog/products/{$product->id}";
        $evidence = "$review/review-evidence";
        $mainFile = $this->actingAs($owner)->upload("$path/files", 'initial.pdf');
        $otherFile = $this->upload("$path/files", 'appendix.pdf');
        $this->postJson("$path/submit")->assertOk();

        $this->getJson($evidence)->assertForbidden();
        $this->actingAs($staff)->getJson('/api/admin/catalog/review-queue')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $product->id)->assertJsonMissingPath('data.0.owner_id');
        $this->getJson($evidence)->assertOk()->assertJsonPath('data.file.id', $mainFile)->assertJsonPath('data.authorization', null)
            ->assertJsonMissingPath('data.file.path');
        $this->getJson("/api/admin/catalog/products/{$other->id}/review-evidence")->assertNotFound();
        $this->get("$evidence/$mainFile/download")->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $this->get("$evidence/$otherFile/download")->assertNotFound();
        $this->get("$path/files/$mainFile/download")->assertForbidden();
        $this->postJson("$review/publish")->assertConflict();
        $this->postJson("/api/admin/catalog/products/{$other->id}/publish")->assertConflict();
        $this->postJson("$review/observe", ['note' => 'Revise el resumen.'])->assertOk()->assertJsonPath('data.status', 'observed');
        $this->getJson($evidence)->assertNotFound();
        $this->get("$evidence/$mainFile/download")->assertNotFound();
        $this->actingAs($owner)->postJson("$path/revise")->assertOk();
        $this->postJson("$path/submit")->assertOk();
        $this->actingAs($staff)->postJson("$review/reject", ['note' => 'Falta información.'])->assertOk()->assertJsonPath('data.status', 'rejected');
        $this->actingAs($owner)->postJson("$path/revise")->assertOk();
        $this->postJson("$path/submit")->assertOk();
        $this->actingAs($staff)->postJson("$review/approve")->assertOk()->assertJsonPath('data.status', 'approved');
        $this->getJson('/api/admin/catalog/review-queue')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.status', 'approved')->assertJsonPath('data.0.review_release_id', null);
        $this->getJson($evidence)->assertOk()->assertJsonPath('data.authorization', null);
        $this->get("$evidence/$mainFile/download")->assertNotFound();
        $this->postJson("$review/publish")->assertUnprocessable();
        $this->getJson("/api/portal/products/{$product->code}")->assertNotFound();
        $this->actingAs($owner)->postJson("$path/authorization", $this->consent())->assertOk();
        $this->actingAs($student)->postJson("$review/publish")->assertForbidden();
        $this->actingAs($inactive)->postJson("$review/publish")->assertUnauthorized();
        $files = $product->files()->whereKey($mainFile);
        $files->update(['is_active' => false]);
        $this->actingAs($staff)->postJson("$review/publish")->assertUnprocessable();
        $files->update(['is_active' => true]);
        $this->postJson("$review/publish")->assertOk()->assertExactJson(['data' => ['id' => $product->id, 'status' => 'published']]);
        $this->assertDatabaseHas('academic_product_review_events', ['academic_product_id' => $product->id, 'actor_id' => $staff->id, 'from_status' => 'approved', 'to_status' => 'published']);
        $this->getJson('/api/admin/catalog/review-queue')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson($evidence)->assertNotFound();
        $this->getJson("/api/portal/products/{$product->code}")->assertOk();
        $this->get("/api/portal/products/{$product->code}/file")->assertNotFound();
        $initialRelease = $product->refresh()->current_release_id;

        $candidate = $this->actingAs($owner)->postJson("$path/releases")->assertCreated()->json('data.id');
        $candidateFile = $this->upload("$path/releases/$candidate/file", 'candidate.pdf');
        $this->patchJson("$path/releases/$candidate", ['title' => 'Submitted candidate title'])->assertOk();
        $this->postJson("$path/authorization", [...$this->consent(), 'release_id' => $candidate])->assertOk();
        $this->postJson("$path/releases/$candidate/submit")->assertOk();
        $this->actingAs($staff)->getJson('/api/admin/catalog/review-queue')->assertOk()
            ->assertJsonPath('data.0.title', 'Submitted candidate title')->assertJsonPath('data.0.review_release_id', $candidate);
        $this->getJson($evidence)->assertOk()->assertJsonPath('data.file.id', $candidateFile)
            ->assertJsonPath('data.authorization.access_mode', 'restricted')->assertJsonMissingPath('data.authorization.actor_id');
        $this->get("$evidence/$candidateFile/download")->assertOk();
        $this->get("$evidence/$mainFile/download")->assertNotFound();
        $publishCandidate = "$review/releases/$candidate/review/publish";
        $this->postJson($publishCandidate)->assertConflict();
        $this->postJson("$review/releases/$candidate/review/approve")->assertOk()->assertJsonPath('data.status', 'approved');
        $this->getJson('/api/admin/catalog/review-queue')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.status', 'approved')->assertJsonPath('data.0.review_release_id', $candidate)
            ->assertJsonMissingPath('data.0.owner_id');
        $this->getJson($evidence)->assertOk()->assertJsonPath('data.file.id', $candidateFile);
        $this->get("$evidence/$candidateFile/download")->assertNotFound();
        $this->postJson("$path/releases/$candidate/publish")->assertForbidden();
        $this->actingAs($student)->postJson($publishCandidate)->assertForbidden();
        $this->actingAs($inactive)->postJson($publishCandidate)->assertUnauthorized();
        $release = ProductRelease::query()->findOrFail($candidate);
        $metadata = $release->metadata;
        $release->update(['metadata' => [...$metadata, 'title' => 'Does not match the authorization']]);
        $this->actingAs($staff)->postJson($publishCandidate)->assertUnprocessable();
        $this->assertSame($initialRelease, $product->refresh()->current_release_id);
        $release->update(['metadata' => $metadata]);
        $this->postJson($publishCandidate)->assertOk()->assertExactJson(['data' => ['id' => $candidate, 'status' => 'published']]);
        $this->postJson($publishCandidate)->assertConflict();
        $this->assertDatabaseHas('release_review_events', ['release_id' => $candidate, 'actor_id' => $staff->id, 'from_status' => 'approved', 'to_status' => 'published']);
        $this->assertDatabaseHas('action_audits', ['action' => 'POST api/admin/catalog/products/{product}/releases/{release}/review/publish', 'actor_id' => $staff->id, 'outcome' => 'success']);
        $this->assertDatabaseHas('product_releases', ['id' => $initialRelease, 'status' => 'superseded']);
        $this->assertDatabaseHas('academic_products', ['id' => $product->id, 'current_release_id' => $candidate, 'title' => 'Submitted candidate title']);
        $this->getJson('/api/admin/catalog/review-queue')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson($evidence)->assertNotFound();
        $this->get("/api/portal/products/{$product->code}/file")->assertNotFound();
    }

    public function test_staff_reports_are_aggregate_and_bitacora_is_read_only_and_redacted(): void
    {
        $master = $this->user('administrator');
        $staff = $this->user(User::STAFF_ROLE);
        $metrics = app(RepositoryMetricsService::class);
        $metrics->recordLoginAttempt(true, $master, '192.0.2.88');
        $metrics->recordPageVisit('admin-backups', $master, (string) Str::uuid());
        $metrics->recordPageVisit('admin-users', $staff, (string) Str::uuid());
        $audit = app(ActionAuditService::class);
        $audit->record('backup.restore', 'backup_runs', 'hidden-backup', actor: $master);
        $audit->record('PATCH api/admin/users/{user}', 'users', $staff->id, actor: $master);
        $audit->record('POST api/admin/catalog/products/{product}/approve', 'academic_products', 100, before: ['status' => 'in_review'], after: ['status' => 'approved'], actor: $master);
        $this->actingAs($staff)->postJson('/api/admin/users', $this->account('student'))->assertCreated();
        $this->getJson('/api/admin/reports')->assertOk()->assertJsonPath('data.access.accepted_logins', 1)
            ->assertJsonPath('data.access.page_visits.page:admin-users', 1)->assertJsonMissingPath('data.access.page_visits.page:admin-backups')
            ->assertJsonMissingPath('data.access.source_ip')->assertJsonCount(0, 'data.access.most_viewed_products');
        $this->getJson('/api/metrics/page-visits?page=admin-backups')->assertForbidden();
        $this->getJson('/api/metrics/page-visits?page=admin-users')->assertOk()->assertJsonPath('count', 1);
        $this->getJson('/api/admin/action-audits')->assertOk()->assertJsonCount(2, 'data.data')
            ->assertJsonPath('data.data.0.actor_id', $staff->id)->assertJsonPath('data.data.1.actor_id', $staff->id)
            ->assertJsonPath('data.data.1.after', '{"role":"student"}')->assertJsonMissingPath('data.data.0.correlation_id')
            ->assertDontSee('192.0.2.88')->assertDontSee('backup.restore')->assertDontSee('disposable-password');
        $this->getJson("/api/admin/action-audits?actor_id={$master->id}")->assertOk()->assertJsonPath('data.total', 0);
        $this->postJson('/api/admin/action-audits')->assertMethodNotAllowed();
        $this->actingAs($master)->getJson('/api/admin/login-events')->assertOk()
            ->assertJsonPath('data.data.0.source_ip', '192.0.2.88')
            ->assertJsonPath('data.data.0.user_id', $master->id)
            ->assertJsonPath('data.data.0.user_current_name', $master->name);
        $this->getJson('/api/admin/action-audits?action=backup.restore')->assertOk()->assertJsonPath('data.total', 1);
    }

    public function test_staff_bitacora_filters_and_counts_all_verified_non_master_actions(): void
    {
        $master = $this->user('administrator');
        $staff = $this->user(User::STAFF_ROLE);
        $peer = $this->user(User::STAFF_ROLE);
        $teacher = $this->user('teacher');
        $student = $this->user('student');
        $path = '/api/admin/action-audits';
        $news = ['title' => 'Original news title', 'summary' => 'Private fixture summary', 'body' => 'Private fixture body'];
        $newsId = $this->actingAs($staff)->postJson('/api/admin/news', $news)->assertCreated()->json('data.id');
        $this->actingAs($peer)->postJson('/api/admin/extension/types', ['name' => 'Peer extension type'])->assertCreated();
        $this->actingAs($peer)->postJson('/api/admin/extension/types', [])->assertUnprocessable();
        $this->actingAs($master)->patchJson("/api/admin/news/$newsId", ['title' => 'Hidden administrator title'] + $news)->assertOk();

        foreach ([$teacher, $student] as $member) {
            $product = $this->product($member);
            $productPath = "/api/catalog/products/{$product->id}";
            $this->actingAs($member)->upload("$productPath/files", 'fixture.pdf');
            $this->postJson("$productPath/submit")->assertOk();
        }

        $this->actingAs($staff);
        $filtered = $path.'?'.http_build_query(['action' => 'created', 'outcome' => 'success', 'per_page' => 1]);
        $this->getJson($filtered)->assertOk()->assertJsonPath('data.total', 4)->assertJsonPath('data.last_page', 4)
            ->assertJsonPath('data.data.0.actor_id', $student->id)->assertJsonPath('data.data.0.target_type', 'academic_product_files');
        $this->getJson("$filtered&page=2")->assertOk()->assertJsonPath('data.data.0.actor_id', $teacher->id);
        $this->getJson("$filtered&page=3")->assertOk()->assertJsonPath('data.data.0.actor_id', $peer->id)
            ->assertJsonPath('data.data.0.actor_current_name', $peer->name)->assertJsonPath('data.data.0.target_type', 'extension_types');
        $this->getJson("$filtered&page=4")->assertOk()->assertJsonPath('data.data.0.actor_id', $staff->id)
            ->assertJsonPath('data.data.0.target_id', (string) $newsId)->assertJsonPath('data.data.0.target_current_label', null)
            ->assertDontSee('Hidden administrator title')->assertDontSee('Private fixture body')->assertDontSee($staff->email);
        $teacherUpdates = $this->getJson("$path?actor_id={$teacher->id}&action=updated")->assertOk()->assertJsonPath('data.total', 1);
        $this->assertSame('in_review', json_decode($teacherUpdates->json('data.data.0.after'), true)['status']);
        $this->getJson("$path?actor_id={$peer->id}&outcome=failed")->assertOk()->assertJsonPath('data.total', 1)
            ->assertJsonPath('data.data.0.after', '{"http_status":422}');
        $this->getJson("$path?actor_id={$master->id}")->assertOk()->assertJsonPath('data.total', 0)->assertJsonPath('data.data', []);
        $this->getJson($path.'?action='.urlencode('PATCH api/admin/news/{newsItem}'))->assertOk()->assertJsonPath('data.total', 0);

        $this->actingAs($master)->getJson("$path?actor_id={$master->id}")->assertOk()->assertJsonPath('data.total', 2)
            ->assertJsonPath('data.data.0.actor_current_name', $master->name)
            ->assertJsonPath('data.data.0.target_current_label', 'Hidden administrator title');
    }

    public function test_staff_bitacora_fails_closed_without_event_time_and_current_role_evidence(): void
    {
        $master = $this->user('administrator');
        $staff = $this->user(User::STAFF_ROLE);
        $formerMaster = $this->user('administrator');
        $promoted = $this->user(User::STAFF_ROLE);
        $deleted = $this->user('teacher');
        $unknown = $this->user('student');
        $audit = app(ActionAuditService::class);
        $audit->record('fixture', 'test', 1, actor: $formerMaster);
        $audit->record('fixture', 'test', 2, actor: $promoted);
        $audit->record('fixture', 'test', 3, actor: $deleted);
        $audit->record('fixture', 'test', 4, actor: $unknown);
        DB::table('action_audits')->insert([
            'actor_id' => $staff->id, 'action' => 'fixture', 'target_type' => 'test', 'target_id' => '5',
            'outcome' => 'success', 'correlation_id' => (string) Str::uuid(), 'created_at' => now(),
        ]);
        $formerMaster->update(['role' => User::STAFF_ROLE]);
        DB::table('users')->where('id', $promoted->id)->update(['role' => 'administrator']);
        $audit->record('fixture-stale', 'test', 6, actor: $promoted);
        $deleted->delete();
        $unknown->update(['role' => 'unknown']);
        $audit->record('fixture', 'test', 7, actor: 999999);
        $audit->record('fixture', 'test', 8, actor: $staff, before: ['password' => 'fixture-password'], after: [
            'status' => 'approved', 'role' => ['token' => 'nested-secret'], 'note' => 'private-note', 'ip' => '192.0.2.97',
        ]);

        $path = '/api/admin/action-audits';
        $this->actingAs($staff)->getJson($path)->assertOk()->assertJsonPath('data.total', 1)
            ->assertJsonPath('data.data.0.target_id', '8')->assertJsonPath('data.data.0.after', '{"status":"approved"}')
            ->assertJsonPath('data.data.0.before', '[]')->assertJsonMissingPath('data.data.0.actor_role')
            ->assertDontSee('fixture-password')->assertDontSee('nested-secret')->assertDontSee('private-note')->assertDontSee('192.0.2.97');
        foreach ([$formerMaster->id, $promoted->id, $deleted->id, $unknown->id, 999999] as $hiddenActorId) {
            $this->getJson("$path?actor_id=$hiddenActorId")->assertOk()->assertJsonPath('data.total', 0);
        }
        $promoted->update(['role' => 'student']);
        $this->getJson("$path?actor_id={$promoted->id}")->assertOk()->assertJsonPath('data.total', 1)
            ->assertJsonPath('data.data.0.target_id', '2');
        $this->actingAs($master)->getJson($path)->assertOk()->assertJsonPath('data.total', 8)
            ->assertJsonPath('data.data.5.actor_current_name', null);
        DB::table('users')->where('id', $master->id)->update(['role' => User::STAFF_ROLE]);
        $this->getJson($path)->assertOk()->assertJsonPath('data.total', 0);
    }

    private function user(string $role): User
    {
        return User::factory()->create(['role' => $role]);
    }

    private function account(string $role): array
    {
        return ['role' => $role, 'name' => 'Test account', 'email' => Str::uuid().'@example.test', 'password' => 'disposable-password'];
    }

    private function product(User $owner): AcademicProduct
    {
        $line = ResearchLine::query()->firstOrCreate(['name' => 'Role test line'], ['is_active' => true]);
        $area = SubjectArea::query()->firstOrCreate(['name' => 'Role test area'], ['is_active' => true]);

        return app(AcademicProductService::class)->create($owner, [
            'title' => 'Pending product', 'summary' => 'Submitted summary', 'authors' => ['Fixture author'], 'keywords' => ['review'],
            'career_unit' => 'Unit', 'production_year' => 2025, 'product_type_id' => DB::table('product_types')->value('id'),
            'research_line_id' => $line->id, 'subject_area_id' => $area->id,
        ]);
    }

    private function upload(string $path, string $name): int
    {
        return $this->post($path, ['file' => UploadedFile::fake()->create($name, 1, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertCreated()->json('data.id');
    }

    private function consent(): array
    {
        return ['accepted' => true, 'declaration_version' => config('publication.declaration_version'), 'access_mode' => 'restricted'];
    }
}
