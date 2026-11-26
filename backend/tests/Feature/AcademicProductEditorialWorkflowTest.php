<?php

namespace Tests\Feature;

use App\Models\AcademicProduct;
use App\Models\AcademicProductFile;
use App\Models\ProductType;
use App\Models\ResearchLine;
use App\Models\SubjectArea;
use App\Models\User;
use App\Repositories\AcademicProductFileRepository;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Mockery;
use RuntimeException;
use Tests\TestCase;

class AcademicProductEditorialWorkflowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(ValidateCsrfToken::class);
        Storage::fake('academic_private');
    }

    public function test_owner_uploads_private_documents_and_invalid_types_or_sizes_are_rejected(): void
    {
        $this->get('/api/catalog/products')->assertUnauthorized();
        $owner = User::factory()->create(['role' => 'teacher']);
        $product = $this->createProduct($owner);

        $this->actingAs($owner)->post('/api/catalog/products/'.$product->id.'/files', [
            'file' => UploadedFile::fake()->create('malware.exe', 2, 'application/x-msdownload'),
        ], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors(['file']);
        Storage::disk('academic_private')->assertDirectoryEmpty('products/'.$product->id);

        config(['academic.files.max_kilobytes' => 1]);
        $this->post('/api/catalog/products/'.$product->id.'/files', [
            'file' => UploadedFile::fake()->create('documento.pdf', 2, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors(['file']);
        Storage::disk('academic_private')->assertDirectoryEmpty('products/'.$product->id);
        config(['academic.files.max_kilobytes' => 20480]);

        $uploaded = $this->post('/api/catalog/products/'.$product->id.'/files', [
            'file' => UploadedFile::fake()->create('../documento.pdf', 1, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonPath('data.original_name', 'documento.pdf')
            ->assertJsonPath('data.version', 1)
            ->assertJsonPath('data.is_primary', true)
            ->assertJsonMissingPath('data.path');

        $files = Storage::disk('academic_private')->allFiles('products/'.$product->id);
        $this->assertCount(1, $files);
        $this->assertStringNotContainsString('documento.pdf', $files[0]);
        Storage::disk('academic_private')->assertExists($files[0]);

        $other = User::factory()->create(['role' => 'student']);
        $this->actingAs($other)->getJson('/api/catalog/products/'.$product->id.'/files')->assertForbidden();
        $this->get('/api/catalog/products/'.$product->id.'/files/'.$uploaded->json('data.id').'/download')->assertForbidden();
        $this->actingAs($owner)->get('/api/catalog/products/'.$product->id.'/files/'.$uploaded->json('data.id').'/download')
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff');

        $this->postJson('/api/catalog/products/'.$product->id.'/files/'.$uploaded->json('data.id').'/archive')
            ->assertOk()->assertJsonPath('data.is_active', false);
        Storage::disk('academic_private')->assertExists($files[0]);
        $this->get('/api/catalog/products/'.$product->id.'/files/'.$uploaded->json('data.id').'/download')->assertNotFound();
    }

    public function test_owner_can_choose_the_primary_file_and_archiving_never_erases_the_stored_blob(): void
    {
        $owner = User::factory()->create(['role' => 'teacher']);
        $product = $this->createProduct($owner);
        $primary = $this->actingAs($owner)->post('/api/catalog/products/'.$product->id.'/files', [
            'file' => UploadedFile::fake()->create('primero.pdf', 1, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertCreated();
        $secondary = $this->post('/api/catalog/products/'.$product->id.'/files', [
            'file' => UploadedFile::fake()->create('segundo.pdf', 1, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertCreated();

        $this->patchJson('/api/catalog/products/'.$product->id.'/files/'.$secondary->json('data.id').'/primary')
            ->assertOk()->assertJsonPath('data.is_primary', true);
        $this->assertDatabaseHas('academic_product_files', [
            'id' => $primary->json('data.id'), 'is_primary' => false, 'is_active' => true,
        ]);
        $storedPaths = Storage::disk('academic_private')->allFiles('products/'.$product->id);
        $this->postJson('/api/catalog/products/'.$product->id.'/files/'.$secondary->json('data.id').'/archive')
            ->assertOk()->assertJsonPath('data.is_active', false)->assertJsonPath('data.is_primary', false);
        Storage::disk('academic_private')->assertCount('products/'.$product->id, 2);
        foreach ($storedPaths as $storedPath) {
            Storage::disk('academic_private')->assertExists($storedPath);
        }
        $this->assertSame(1, AcademicProductFile::query()->where('academic_product_id', $product->id)->where('is_active', true)->where('is_primary', true)->count());
    }

    public function test_editorial_state_machine_records_reviewers_and_publishes_only_the_primary_file(): void
    {
        $owner = User::factory()->create(['role' => 'teacher']);
        $admin = User::factory()->create(['role' => 'administrator']);
        $product = $this->createProduct($owner);
        $this->actingAs($owner)->post('/api/catalog/products/'.$product->id.'/files', [
            'file' => UploadedFile::fake()->create('documento-principal.pdf', 4, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertCreated();
        $secondary = $this->post('/api/catalog/products/'.$product->id.'/files', [
            'file' => UploadedFile::fake()->create('anexo.doc', 4, 'application/msword'),
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonPath('data.version', 2)
            ->assertJsonPath('data.is_primary', false);

        $this->getJson('/api/portal/products/'.$product->code)->assertNotFound();
        $this->get('/api/portal/products/'.$product->code.'/file')->assertNotFound();
        $this->postJson('/api/admin/catalog/products/'.$product->id.'/publish')->assertForbidden();

        $this->postJson('/api/catalog/products/'.$product->id.'/submit')
            ->assertOk()->assertJsonPath('data.status', 'in_review');
        $this->putJson('/api/catalog/products/'.$product->id, ['title' => 'Bloqueado durante revisión'])->assertConflict();
        $this->actingAs($owner)->post('/api/catalog/products/'.$product->id.'/files', [
            'file' => UploadedFile::fake()->create('bloqueado-revision.pdf', 2, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertConflict();
        $this->getJson('/api/admin/catalog/review-queue')->assertForbidden();
        $this->actingAs($admin)->getJson('/api/admin/catalog/review-queue')->assertOk()->assertJsonCount(1, 'data');
        $this->postJson('/api/admin/catalog/products/'.$product->id.'/observe')->assertUnprocessable()
            ->assertJsonPath('errors.note.0', 'El campo nota es obligatorio.');
        $this->postJson('/api/admin/catalog/products/'.$product->id.'/reject', ['note' => 'Falta precisar el resumen.'])
            ->assertOk()->assertJsonPath('data.status', 'rejected');
        $this->getJson('/api/catalog/products/'.$product->id.'/history')
            ->assertOk()
            ->assertJsonPath('data.1.actor.id', $admin->id)
            ->assertJsonPath('data.1.to_status', 'rejected')
            ->assertJsonPath('data.1.note', 'Falta precisar el resumen.');
        $this->putJson('/api/catalog/products/'.$product->id, ['title' => 'No se puede editar rechazado'])->assertConflict();

        $this->postJson('/api/catalog/products/'.$product->id.'/revise')->assertOk()->assertJsonPath('data.status', 'draft');
        $this->putJson('/api/catalog/products/'.$product->id, ['summary' => 'Resumen corregido.'])->assertOk()->assertJsonPath('data.status', 'draft');
        $this->postJson('/api/catalog/products/'.$product->id.'/submit')->assertOk()->assertJsonPath('data.status', 'in_review');
        $this->actingAs($admin)->postJson('/api/admin/catalog/products/'.$product->id.'/observe', ['note' => 'Agregar una referencia.'])
            ->assertOk()->assertJsonPath('data.status', 'observed');
        $this->actingAs($owner)->putJson('/api/catalog/products/'.$product->id, ['title' => 'Título revisado'])->assertOk()->assertJsonPath('data.status', 'observed');
        $this->postJson('/api/catalog/products/'.$product->id.'/revise')->assertOk()->assertJsonPath('data.status', 'draft');
        $this->postJson('/api/catalog/products/'.$product->id.'/submit')->assertOk()->assertJsonPath('data.status', 'in_review');

        $this->actingAs($admin)->postJson('/api/admin/catalog/products/'.$product->id.'/approve')
            ->assertOk()->assertJsonPath('data.status', 'approved');
        $this->getJson('/api/portal/products/'.$product->code)->assertNotFound();
        $this->get('/api/portal/products/'.$product->code.'/file')->assertNotFound();
        $this->actingAs($owner)->putJson('/api/catalog/products/'.$product->id, ['title' => 'Edición bloqueada'])->assertConflict();
        $this->actingAs($owner)->post('/api/catalog/products/'.$product->id.'/files', [
            'file' => UploadedFile::fake()->create('bloqueado.pdf', 2, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertConflict();

        $this->actingAs($owner)->postJson('/api/catalog/products/'.$product->id.'/authorization', [
            'accepted' => true, 'declaration_version' => 'provisional-v1', 'access_mode' => 'public',
        ])->assertOk();
        $this->actingAs($admin)->postJson('/api/admin/catalog/products/'.$product->id.'/publish')
            ->assertOk()->assertJsonPath('data.status', 'published');
        $this->getJson('/api/portal/products/'.$product->code)
            ->assertOk()
            ->assertJsonPath('data.code', $product->code)
            ->assertJsonPath('data.file.name', 'documento-principal.pdf')
            ->assertJsonMissingPath('data.owner_id')
            ->assertJsonMissingPath('data.file.path');
        $this->get('/api/portal/products/'.$product->code.'/file')
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('content-disposition', 'attachment; filename=documento-principal.pdf');
        AcademicProductFile::query()->where('academic_product_id', $product->id)->where('is_primary', true)->update(['is_active' => false]);
        $this->get('/api/portal/products/'.$product->code.'/file')->assertNotFound();
        $history = $this->getJson('/api/catalog/products/'.$product->id.'/history')->assertOk()->json('data');
        $this->assertCount(9, $history);
        $this->assertDatabaseHas('academic_product_review_events', [
            'academic_product_id' => $product->id,
            'actor_id' => $admin->id,
            'to_status' => 'published',
        ]);
        $this->assertDatabaseHas('academic_product_files', [
            'academic_product_id' => $product->id,
            'original_name' => 'anexo.doc',
            'is_primary' => false,
            'is_active' => true,
        ]);
        $this->assertSame(1, AcademicProductFile::query()->where('academic_product_id', $product->id)->where('is_primary', true)->count());
        $this->assertSame('published', AcademicProduct::query()->findOrFail($product->id)->status);
        $this->assertSame($secondary->json('data.id'), AcademicProductFile::query()->where('original_name', 'anexo.doc')->value('id'));
    }

    public function test_administrator_cannot_approve_or_publish_without_an_active_primary_document(): void
    {
        $owner = User::factory()->create(['role' => 'teacher']);
        $admin = User::factory()->create(['role' => 'administrator']);
        $product = $this->createProduct($owner);
        $this->actingAs($owner)->postJson('/api/catalog/products/'.$product->id.'/submit')->assertOk();

        $this->actingAs($admin)->postJson('/api/admin/catalog/products/'.$product->id.'/approve')
            ->assertUnprocessable()
            ->assertJsonPath('message', 'Adjuntá un documento principal antes de aprobar o publicar el producto.');
        $this->postJson('/api/admin/catalog/products/'.$product->id.'/publish')->assertConflict();
        $this->assertSame('in_review', $product->refresh()->status);
    }

    public function test_storage_failure_does_not_leave_a_private_file_or_persist_file_metadata(): void
    {
        $owner = User::factory()->create(['role' => 'teacher']);
        $product = $this->createProduct($owner);
        $repository = Mockery::mock(AcademicProductFileRepository::class);
        $repository->shouldReceive('create')->once()->andThrow(new RuntimeException('Database write failed.'));
        $this->app->instance(AcademicProductFileRepository::class, $repository);

        $this->actingAs($owner)->post('/api/catalog/products/'.$product->id.'/files', [
            'file' => UploadedFile::fake()->create('fallo.pdf', 2, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertInternalServerError();

        Storage::disk('academic_private')->assertDirectoryEmpty('products/'.$product->id);
        $this->assertDatabaseCount('academic_product_files', 0);
    }

    private function createProduct(User $owner): AcademicProduct
    {
        $type = ProductType::query()->where('name', 'Proyecto de investigación')->firstOrFail();
        $line = ResearchLine::query()->firstOrCreate(['name' => 'Línea de archivo'], ['is_active' => true]);
        $area = SubjectArea::query()->firstOrCreate(['name' => 'Área de archivo'], ['is_active' => true]);

        return AcademicProduct::query()->create([
            'code' => 'AP-'.strtoupper((string) Str::ulid()),
            'owner_id' => $owner->id,
            'product_type_id' => $type->id,
            'research_line_id' => $line->id,
            'subject_area_id' => $area->id,
            'title' => 'Producto de prueba editorial',
            'career_unit' => 'Administración',
            'production_year' => 2024,
            'summary' => 'Descripción de prueba.',
            'keywords' => ['archivo'],
            'status' => 'draft',
        ]);
    }
}
