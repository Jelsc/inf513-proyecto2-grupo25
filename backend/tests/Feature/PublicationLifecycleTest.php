<?php

namespace Tests\Feature;

use App\Models\AcademicProduct;
use App\Models\ProductRelease;
use App\Models\ProductType;
use App\Models\ResearchLine;
use App\Models\SubjectArea;
use App\Models\User;
use App\Services\AcademicProductService;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PublicationLifecycleTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private User $admin;

    private AcademicProduct $product;

    private string $base;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('academic_private');
        $this->owner = User::factory()->create(['role' => 'teacher']);
        $this->admin = User::factory()->create(['role' => 'administrator']);
        $this->product = app(AcademicProductService::class)->create($this->owner, [
            'product_type_id' => ProductType::query()->firstOrFail()->id,
            'research_line_id' => ResearchLine::query()->create(['name' => 'Lifecycle', 'is_active' => true])->id,
            'subject_area_id' => SubjectArea::query()->create(['name' => 'Lifecycle', 'is_active' => true])->id,
            'title' => 'Original publication', 'authors' => ['Original Author', 'Second Author'],
            'career_unit' => 'Academic unit', 'production_year' => 2025, 'summary' => 'Original summary', 'keywords' => ['original'],
        ]);
        $this->base = '/api/catalog/products/'.$this->product->id;
    }

    private function upload(string $suffix = '/files', string $name = 'original.pdf'): int
    {
        return $this->actingAs($this->owner)->post($this->base.$suffix, ['file' => UploadedFile::fake()->create($name, 2, 'application/pdf')], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
    }

    private function consent(string $mode, ?int $release = null): void
    {
        $this->actingAs($this->owner)->postJson($this->base.'/authorization', ['accepted' => true, 'declaration_version' => 'provisional-v1', 'access_mode' => $mode, 'release_id' => $release])->assertOk();
    }

    private function publish(string $mode = 'public'): int
    {
        $this->upload();
        $this->consent($mode);
        $this->postJson($this->base.'/submit')->assertOk();
        $this->actingAs($this->admin)->postJson('/api/admin/catalog/products/'.$this->product->id.'/approve')->assertOk();
        $this->postJson('/api/admin/catalog/products/'.$this->product->id.'/publish')->assertOk();

        return $this->product->refresh()->current_release_id;
    }

    public function test_cu10_publication_requires_matching_explicit_authorization_and_owner_authority(): void
    {
        $this->getJson($this->base.'/publication')->assertUnauthorized();
        $this->upload();
        $this->actingAs($this->admin)->postJson($this->base.'/authorization', ['accepted' => true, 'declaration_version' => 'provisional-v1', 'access_mode' => 'public'])->assertForbidden();
        $this->consent('public');
        $this->patchJson($this->base, ['title' => 'Changed after declaration'])->assertOk();
        $this->postJson($this->base.'/submit')->assertOk();
        $this->actingAs($this->admin)->postJson('/api/admin/catalog/products/'.$this->product->id.'/approve')->assertOk();
        $this->postJson('/api/admin/catalog/products/'.$this->product->id.'/publish')->assertUnprocessable();
        $this->consent('public');
        $this->actingAs($this->admin)->postJson('/api/admin/catalog/products/'.$this->product->id.'/publish')->assertOk();
        $this->assertDatabaseCount('publication_authorizations', 2);
    }

    public function test_cu10_restricted_metadata_discoverable_but_file_has_no_public_url(): void
    {
        $id = $this->publish('restricted');
        $fileId = ProductRelease::query()->findOrFail($id)->primary_file_id;
        $this->getJson('/api/portal/products/'.$this->product->code)->assertOk()->assertJsonPath('data.file', null);
        $this->get('/api/portal/products/'.$this->product->code.'/file')->assertNotFound();
        $this->actingAs($this->owner)->get($this->base.'/files/'.$fileId.'/download')->assertOk();
        $other = User::factory()->create(['role' => 'student']);
        $this->actingAs($other)->get($this->base.'/files/'.$fileId.'/download')->assertForbidden();
        $this->getJson($this->base.'/publication')->assertForbidden();
    }

    public function test_cu10_legacy_backfill_retains_metadata_and_never_fabricates_evidence(): void
    {
        $this->upload();
        $this->product->update(['status' => 'published', 'published_at' => now()]);
        $migration = require database_path('migrations/2026_11_16_000001_create_publication_lifecycle.php');
        $migration->backfill();
        $release = ProductRelease::query()->firstOrFail();
        $this->assertSame('legacy_unverified', $release->access_mode);
        $this->assertSame(['Original Author', 'Second Author'], $release->metadata['authors']);
        $this->assertDatabaseCount('publication_authorizations', 0);
        $this->getJson('/api/portal/products/'.$this->product->code)->assertOk()->assertJsonPath('data.file', null);
        $this->get('/api/portal/products/'.$this->product->code.'/file')->assertNotFound();
        $this->consent('public', $release->id);
        $this->get('/api/portal/products/'.$this->product->code.'/file')->assertOk();
    }

    public function test_cu11_confirmed_reasoned_withdrawal_revokes_all_public_routes_without_deletion(): void
    {
        $this->publish();
        $this->actingAs($this->owner)->postJson($this->base.'/withdraw', ['confirmed' => true, 'reason' => 'Request'])->assertForbidden();
        $this->actingAs($this->admin)->postJson($this->base.'/withdraw', ['confirmed' => true])->assertUnprocessable();
        $this->postJson($this->base.'/withdraw', ['confirmed' => false, 'reason' => 'Institutional withdrawal'])->assertUnprocessable();
        $this->postJson($this->base.'/withdraw', ['confirmed' => true, 'reason' => 'Institutional withdrawal'])->assertOk();
        $this->getJson('/api/portal/products/'.$this->product->code)->assertNotFound();
        $this->get('/api/portal/products/'.$this->product->code.'/file')->assertNotFound();
        $this->getJson('/api/portal/products?search='.$this->product->code)->assertJsonCount(0, 'data');
        $this->assertDatabaseCount('academic_products', 1);
        $this->assertDatabaseCount('academic_product_files', 1);
        $this->assertDatabaseHas('academic_product_review_events', ['to_status' => 'withdrawn', 'note' => 'Institutional withdrawal']);
        Storage::disk('academic_private')->assertCount('products/'.$this->product->id, 1);
        $this->postJson($this->base.'/releases')->assertConflict();
    }

    public function test_cu11_owner_withdrawal_request_can_be_rejected_then_approved_by_another_admin(): void
    {
        $release = $this->publish();
        $payload = ['kind' => 'withdrawal', 'reason' => 'Owner request', 'release_id' => $release, 'revision' => 0];
        $request = $this->actingAs($this->owner)->postJson($this->base.'/publication-requests', $payload)->assertCreated()->json('data.id');
        $this->actingAs($this->admin)->postJson($this->base.'/publication-requests/'.$request.'/decision', ['approve' => false, 'reason' => 'Keep available'])->assertOk();
        $this->assertSame('published', $this->product->refresh()->status);
        $request = $this->actingAs($this->owner)->postJson($this->base.'/publication-requests', $payload)->assertCreated()->json('data.id');
        $this->actingAs($this->admin)->postJson($this->base.'/publication-requests/'.$request.'/decision', ['approve' => true, 'reason' => 'Approved withdrawal'])->assertOk();
        $this->get('/api/portal/products/'.$this->product->code.'/file')->assertNotFound();
    }

    public function test_cu12_candidate_review_and_atomic_switch_preserve_old_release_and_research_link(): void
    {
        $first = $this->publish();
        $original = ProductRelease::query()->findOrFail($first)->metadata;
        $candidate = $this->actingAs($this->owner)->postJson($this->base.'/releases')->assertCreated()->json('data.id');
        $this->postJson($this->base.'/releases')->assertConflict();
        $this->postJson($this->base.'/authorization', ['accepted' => true, 'declaration_version' => 'provisional-v1', 'access_mode' => 'public', 'release_id' => $candidate])->assertUnprocessable();
        $this->patchJson($this->base.'/releases/'.$candidate, ['title' => 'Second release', 'authors' => ['New Author']])->assertOk();
        $secondFile = $this->upload('/releases/'.$candidate.'/file', 'second.pdf');
        $this->getJson('/api/portal/products/'.$this->product->code)->assertJsonPath('data.title', 'Original publication')->assertJsonPath('data.file.name', 'original.pdf');
        $this->postJson($this->base.'/releases/'.$candidate.'/submit')->assertUnprocessable();
        $this->consent('public', $candidate);
        $this->postJson($this->base.'/releases/'.$candidate.'/submit')->assertOk();
        $this->patchJson($this->base.'/releases/'.$candidate, ['title' => 'Forbidden'])->assertConflict();
        $this->postJson($this->base.'/releases/'.$candidate.'/approve')->assertForbidden();
        $this->actingAs($this->admin)->postJson($this->base.'/releases/'.$candidate.'/observe', ['note' => 'Revise'])->assertOk();
        $this->actingAs($this->owner)->postJson($this->base.'/releases/'.$candidate.'/revise')->assertOk();
        $this->postJson($this->base.'/releases/'.$candidate.'/submit')->assertOk();
        $this->actingAs($this->admin)->postJson($this->base.'/releases/'.$candidate.'/approve')->assertOk();
        $this->postJson($this->base.'/releases/'.$candidate.'/publish')->assertOk();
        $this->postJson($this->base.'/releases/'.$candidate.'/publish')->assertConflict();
        $this->getJson('/api/portal/products/'.$this->product->code)->assertJsonPath('data.title', 'Second release')->assertJsonPath('data.authors.0', 'New Author')->assertJsonPath('data.file.name', 'second.pdf');
        $this->assertSame($original, ProductRelease::query()->findOrFail($first)->metadata);
        $this->assertSame('superseded', ProductRelease::query()->findOrFail($first)->status);
        $this->assertSame($secondFile, ProductRelease::query()->findOrFail($candidate)->primary_file_id);
        $this->assertSame($this->product->id, AcademicProduct::query()->where('code', $this->product->code)->value('id'));
        $this->getJson($this->base.'/publication')->assertOk()->assertJsonCount(2, 'data.releases');
    }

    public function test_cu12_restricted_new_release_does_not_expose_previously_public_file_or_old_history(): void
    {
        $first = $this->publish();
        $candidate = $this->actingAs($this->owner)->postJson($this->base.'/releases')->assertCreated()->json('data.id');
        $this->upload('/releases/'.$candidate.'/file');
        $this->consent('restricted', $candidate);
        $this->postJson($this->base.'/releases/'.$candidate.'/submit')->assertOk();
        $this->actingAs($this->admin)->postJson($this->base.'/releases/'.$candidate.'/approve')->assertOk();
        $this->postJson($this->base.'/releases/'.$candidate.'/publish')->assertOk();
        $this->get('/api/portal/products/'.$this->product->code.'/file')->assertNotFound();
        $this->getJson('/api/portal/products/'.$this->product->code)->assertJsonPath('data.file', null);
        $other = User::factory()->create();
        $this->actingAs($other)->get($this->base.'/files/'.ProductRelease::query()->findOrFail($first)->primary_file_id.'/download')->assertForbidden();
    }

    public function test_cu13_csv_filters_access_and_formula_escaping(): void
    {
        $this->product->update(['title' => " \t=HYPERLINK(\"evil\")"]);
        $this->getJson('/api/admin/reports/products.csv')->assertUnauthorized();
        $this->actingAs($this->owner)->getJson('/api/admin/reports/products.csv')->assertForbidden();
        $this->actingAs($this->admin)->getJson('/api/admin/reports/products.csv?status=invalid')->assertUnprocessable();
        $this->getJson('/api/admin/reports/products.csv?year=1899')->assertUnprocessable();
        $csv = $this->get('/api/admin/reports/products.csv?year=2025&status=draft&product_type_id='.$this->product->product_type_id.'&research_line_id='.$this->product->research_line_id)->assertOk()->streamedContent();
        $this->assertStringContainsString("' \t=HYPERLINK", $csv);
        $this->assertStringNotContainsString($this->owner->email, $csv);
        $csv = $this->get('/api/admin/reports/products.csv?year=2024')->assertOk()->streamedContent();
        $this->assertStringNotContainsString($this->product->code, $csv);
    }

    public function test_cu14_correction_is_allowlisted_reviewed_audited_and_optimistically_locked(): void
    {
        $release = $this->publish();
        $payload = ['kind' => 'correction', 'release_id' => $release, 'revision' => 0, 'reason' => 'Typographical error', 'proposed' => ['title' => 'Corrected title']];
        $this->actingAs($this->owner)->postJson($this->base.'/publication-requests', [...$payload, 'proposed' => ['status' => 'draft']])->assertUnprocessable();
        $one = $this->postJson($this->base.'/publication-requests', $payload)->assertCreated()->json('data.id');
        $two = $this->postJson($this->base.'/publication-requests', $payload)->assertCreated()->json('data.id');
        $this->postJson($this->base.'/publication-requests/'.$one.'/decision', ['approve' => true, 'reason' => 'Self-review'])->assertForbidden();
        $this->actingAs($this->admin)->postJson($this->base.'/publication-requests/'.$one.'/decision', ['approve' => true, 'reason' => 'Verified correction'])->assertOk()
            ->assertJsonPath('data.before.title', 'Original publication')->assertJsonPath('data.after.title', 'Corrected title');
        $this->postJson($this->base.'/publication-requests/'.$two.'/decision', ['approve' => true, 'reason' => 'Stale'])->assertConflict();
        $this->postJson($this->base.'/publication-requests/'.$one.'/decision', ['approve' => true, 'reason' => 'Replay'])->assertConflict();
        $this->assertSame('Original publication', ProductRelease::query()->findOrFail($release)->metadata['title']);
        $this->getJson('/api/portal/products/'.$this->product->code)->assertJsonPath('data.title', 'Corrected title');
        $this->actingAs($this->owner)->postJson($this->base.'/publication-requests', $payload)->assertConflict();
    }

    public function test_cu14_non_current_release_is_rejected_after_version_switch(): void
    {
        $release = $this->publish();
        $payload = ['kind' => 'correction', 'release_id' => $release, 'revision' => 0, 'reason' => 'Correction', 'proposed' => ['title' => 'Stale title']];
        $request = $this->actingAs($this->owner)->postJson($this->base.'/publication-requests', $payload)->assertCreated()->json('data.id');
        $candidate = $this->postJson($this->base.'/releases')->assertCreated()->json('data.id');
        $this->upload('/releases/'.$candidate.'/file');
        $this->consent('public', $candidate);
        $this->postJson($this->base.'/releases/'.$candidate.'/submit')->assertOk();
        $this->actingAs($this->admin)->postJson($this->base.'/releases/'.$candidate.'/approve')->assertOk();
        $this->postJson($this->base.'/releases/'.$candidate.'/publish')->assertOk();
        $this->postJson($this->base.'/publication-requests/'.$request.'/decision', ['approve' => true, 'reason' => 'Outdated'])->assertConflict();
        $this->actingAs($this->owner)->postJson($this->base.'/publication-requests', [...$payload, 'revision' => 1])->assertConflict();
    }

    public function test_cu14_withdrawn_and_non_current_targets_are_locked_and_no_self_review(): void
    {
        $release = $this->publish();
        $payload = ['kind' => 'correction', 'release_id' => $release, 'revision' => 0, 'reason' => 'Correction', 'proposed' => ['summary' => 'Corrected']];
        $request = $this->actingAs($this->owner)->postJson($this->base.'/publication-requests', $payload)->assertCreated()->json('data.id');
        $this->owner->update(['role' => 'administrator']);
        $this->postJson($this->base.'/publication-requests/'.$request.'/decision', ['approve' => true, 'reason' => 'Self'])->assertForbidden();
        $this->actingAs($this->admin)->postJson($this->base.'/withdraw', ['confirmed' => true, 'reason' => 'Withdraw'])->assertOk();
        $this->postJson($this->base.'/publication-requests/'.$request.'/decision', ['approve' => true, 'reason' => 'Too late'])->assertConflict();
        $this->actingAs($this->owner)->postJson($this->base.'/publication-requests', $payload)->assertConflict();
    }

    public function test_authorization_evidence_cannot_be_modified_even_through_a_database_update(): void
    {
        $this->publish();
        $this->expectException(QueryException::class);
        DB::table('publication_authorizations')->update(['access_mode' => 'restricted']);
    }

    public function test_published_release_content_cannot_be_modified_even_through_a_database_update(): void
    {
        $release = $this->publish();
        $this->expectException(QueryException::class);
        DB::table('product_releases')->where('id', $release)->update(['metadata' => json_encode(['title' => 'Changed snapshot'])]);
    }
}
