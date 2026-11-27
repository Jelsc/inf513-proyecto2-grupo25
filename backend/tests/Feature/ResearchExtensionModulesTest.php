<?php

namespace Tests\Feature;

use App\Models\AcademicProduct;
use App\Models\ExtensionType;
use App\Models\News;
use App\Models\ProductType;
use App\Models\ResearchLine;
use App\Models\SubjectArea;
use App\Models\User;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ResearchExtensionModulesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(ValidateCsrfToken::class);
    }

    public function test_research_projects_keep_ordered_researchers_and_link_owned_catalog_products(): void
    {
        $teacher = User::factory()->create(['role' => 'teacher']);
        $this->actingAs($teacher);
        $product = $this->postJson('/api/catalog/products', $this->productPayload())->assertCreated();
        $project = $this->postJson('/api/research/projects', $this->researchPayload([
            'product_ids' => [$product->json('data.id')],
        ]))->assertCreated()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.title', 'Estudio de cadenas productivas');

        $this->assertSame(['Lucía Álvarez', 'Mateo Rojas'], array_column($project->json('data.researchers'), 'name'));
        $this->assertSame([1, 2], array_column($project->json('data.researchers'), 'position'));
        $this->assertSame($product->json('data.id'), $project->json('data.products.0.id'));
        $this->assertDatabaseHas('research_projects', ['id' => $project->json('data.id'), 'owner_id' => $teacher->id, 'status' => 'draft']);
        $this->getJson('/api/research/projects/'.$project->json('data.id'))->assertOk()->assertJsonPath('data.title', 'Estudio de cadenas productivas');

        $student = User::factory()->create(['role' => 'student']);
        $this->actingAs($student)->getJson('/api/research/projects')->assertJsonCount(0, 'data');
        $this->getJson('/api/research/projects/'.$project->json('data.id'))->assertForbidden();
        $this->putJson('/api/research/projects/'.$project->json('data.id'), $this->researchPayload())
            ->assertForbidden();

        $staff = User::factory()->create(['role' => User::STAFF_ROLE]);
        $this->actingAs($staff)->getJson('/api/research/projects/'.$project->json('data.id'))->assertForbidden();
        $this->patchJson('/api/research/projects/'.$project->json('data.id'), ['title' => 'Hidden'])->assertForbidden();

        $admin = User::factory()->create(['role' => 'administrator']);
        $this->actingAs($admin)->patchJson('/api/research/projects/'.$project->json('data.id'), [
            'title' => 'Estudio actualizado',
        ])->assertOk()->assertJsonPath('data.title', 'Estudio actualizado');
        $this->getJson('/api/research/projects/'.$project->json('data.id'))->assertOk();
        $this->getJson('/api/research/projects')->assertJsonCount(1, 'data');
    }

    public function test_extension_activity_stores_organization_and_ordered_participants_under_owner_scope(): void
    {
        $teacher = User::factory()->create(['role' => 'teacher']);
        $type = ExtensionType::query()->where('name', 'Proyecto con empresa u organización')->firstOrFail();
        $this->actingAs($teacher);
        $record = $this->postJson('/api/extension/records', $this->extensionPayload([
            'extension_type_id' => $type->id,
            'organization_name' => 'Organización de prueba',
        ]))->assertCreated()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.organization_name', 'Organización de prueba');

        $this->assertSame(['Ana Gómez', 'Diego Paz'], array_column($record->json('data.participants'), 'name'));
        $this->assertSame([1, 2], array_column($record->json('data.participants'), 'position'));
        $this->assertDatabaseHas('extension_records', ['id' => $record->json('data.id'), 'owner_id' => $teacher->id]);
        $this->getJson('/api/extension/records/'.$record->json('data.id'))->assertOk()->assertJsonPath('data.title', 'Actividad de extensión interna');

        $student = User::factory()->create(['role' => 'student']);
        $this->actingAs($student)->putJson('/api/extension/records/'.$record->json('data.id'), [
            'title' => 'Edición ajena',
        ])->assertForbidden();
        $this->getJson('/api/extension/records/'.$record->json('data.id'))->assertForbidden();
        $staff = User::factory()->create(['role' => User::STAFF_ROLE]);
        $this->actingAs($staff)->getJson('/api/extension/records/'.$record->json('data.id'))->assertForbidden();
        $this->patchJson('/api/extension/records/'.$record->json('data.id'), ['title' => 'Hidden'])->assertForbidden();
        $this->actingAs($teacher)->putJson('/api/extension/records/'.$record->json('data.id'), [
            'title' => 'Actividad actualizada',
        ])->assertOk()->assertJsonPath('data.title', 'Actividad actualizada');
    }

    public function test_extension_types_cannot_be_deleted_and_disabling_preserves_linked_records(): void
    {
        $teacher = User::factory()->create(['role' => 'teacher']);
        $this->actingAs($teacher)->postJson('/api/admin/extension/types', ['name' => 'Programa piloto'])->assertForbidden();

        $admin = User::factory()->create(['role' => 'administrator']);
        $type = $this->actingAs($admin)->postJson('/api/admin/extension/types', ['name' => 'Programa piloto'])
            ->assertCreated()->assertJsonPath('data.is_active', true);
        $record = $this->postJson('/api/extension/records', $this->extensionPayload([
            'extension_type_id' => $type->json('data.id'),
        ]))->assertCreated();
        $this->patchJson('/api/admin/extension/types/'.$type->json('data.id'), ['is_active' => false])
            ->assertOk()->assertJsonPath('data.is_active', false);
        $this->deleteJson('/api/admin/extension/types/'.$type->json('data.id'))->assertMethodNotAllowed();
        $this->patchJson('/api/extension/records/'.$record->json('data.id'), ['title' => 'Registro conservado'])
            ->assertOk()->assertJsonPath('data.title', 'Registro conservado');
        $this->getJson('/api/extension/types')->assertJsonFragment(['name' => 'Programa piloto', 'is_active' => false]);
    }

    public function test_extension_links_and_product_options_follow_the_record_owner_even_for_administrator_edits(): void
    {
        $owner = User::factory()->create(['role' => 'teacher']);
        $other = User::factory()->create(['role' => 'student']);
        $admin = User::factory()->create(['role' => 'administrator']);
        $staff = User::factory()->create(['role' => User::STAFF_ROLE]);
        $owned = $this->actingAs($owner)->postJson('/api/catalog/products', $this->productPayload())->assertCreated()->json('data');
        $foreign = $this->actingAs($other)->postJson('/api/catalog/products', $this->productPayload())->assertCreated()->json('data');

        $this->actingAs($owner)->getJson('/api/extension/product-options?search='.$owned['code'])->assertOk()
            ->assertJsonPath('data.items', [array_intersect_key($owned, array_flip(['id', 'code', 'title']))]);
        $this->getJson('/api/extension/product-options?search='.$foreign['code'])->assertOk()->assertJsonCount(0, 'data.items');
        $this->postJson('/api/extension/records', $this->extensionPayload(['product_ids' => [$foreign['id']]]))
            ->assertUnprocessable()->assertJsonValidationErrors('product_ids');
        $record = $this->postJson('/api/extension/records', $this->extensionPayload(['product_ids' => [$owned['id']]]))
            ->assertCreated()->assertJsonPath('data.products.0.id', $owned['id'])->json('data');
        $path = '/api/extension/records/'.$record['id'];

        $this->actingAs($other)->getJson($path.'/product-options')->assertForbidden();
        $this->actingAs($staff)->getJson($path.'/product-options')->assertForbidden();
        $this->actingAs($admin)->getJson($path.'/product-options')->assertOk()
            ->assertJsonCount(1, 'data.items')->assertJsonPath('data.items.0.id', $owned['id']);
        $this->patchJson($path, ['title' => 'Rejected transaction', 'product_ids' => [$foreign['id']]])
            ->assertUnprocessable()->assertJsonValidationErrors('product_ids');
        $this->getJson($path)->assertOk()->assertJsonPath('data.title', $record['title'])
            ->assertJsonPath('data.products.0.id', $owned['id']);
        $this->patchJson($path, ['organization_name' => 'New partner'])->assertOk()
            ->assertJsonPath('data.products.0.id', $owned['id']);
        $this->patchJson($path, ['product_ids' => []])->assertOk()->assertJsonCount(0, 'data.products');
    }

    public function test_product_publication_and_origin_diffusion_are_independent_and_only_the_reviewed_text_is_public(): void
    {
        Storage::fake('academic_private');
        $queue = '/api/admin/catalog/origin-review';
        $this->getJson($queue)->assertUnauthorized();
        $this->getJson('/api/extension/records/1/origins')->assertUnauthorized();
        $owner = User::factory()->create(['role' => 'teacher']);
        $other = User::factory()->create(['role' => 'student']);
        $staff = User::factory()->create(['role' => User::STAFF_ROLE]);
        $inactiveStaff = User::factory()->create(['role' => User::STAFF_ROLE, 'is_active' => false]);
        $admin = User::factory()->create(['role' => 'administrator']);
        $product = $this->actingAs($owner)->postJson('/api/catalog/products', $this->productPayload())->assertCreated()->json('data');
        $catalog = '/api/catalog/products/'.$product['id'];
        $editorial = '/api/admin/catalog/products/'.$product['id'];
        $public = '/api/portal/products/'.$product['code'];
        $activity = '/api/extension/records/'.$this->postJson('/api/extension/records', $this->extensionPayload([
            'product_ids' => [$product['id']], 'organization_name' => 'Private partner',
        ]))->assertCreated()->json('data.id');
        $origins = $activity.'/origins';
        $text = ['name' => 'Community workshop', 'summary' => 'A short public account of the workshop.'];
        $payload = ['product_id' => $product['id'], ...$text];

        $this->actingAs($other)->postJson($origins, $payload)->assertForbidden();
        $this->getJson($queue)->assertForbidden();
        $this->actingAs($admin)->postJson($origins, $payload)->assertForbidden();
        $this->actingAs($owner)->postJson($origins, [...$payload, 'summary' => str_repeat('a', 501)])
            ->assertUnprocessable()->assertJsonValidationErrors('summary');
        $this->postJson($origins, [...$payload, 'product_id' => $product['id'] + 987])->assertUnprocessable();
        $this->postJson($origins, [...$payload, 'status' => 'approved', 'note' => 'Internal note'])->assertCreated();
        $origin = $this->getJson($origins)->assertOk()->assertJsonPath('data.0.status', 'pending')->json('data.0.id');
        $decision = "$queue/$origin/decision";
        $this->postJson($decision, ['decision' => 'approved'])->assertForbidden();

        $this->actingAs($staff)->getJson($activity)->assertForbidden();
        $this->getJson($origins)->assertForbidden();
        $this->getJson($queue)->assertOk()->assertJsonCount(0, 'data.items');
        $this->postJson($decision, ['decision' => 'approved'])->assertConflict();
        $this->getJson($public)->assertNotFound();

        $this->actingAs($owner)->post($catalog.'/files', ['file' => UploadedFile::fake()->create('document.pdf', 1, 'application/pdf')], ['Accept' => 'application/json'])->assertCreated();
        $this->postJson($catalog.'/authorization', [
            'accepted' => true, 'declaration_version' => 'provisional-v1', 'access_mode' => 'restricted',
        ])->assertOk();
        $this->postJson($catalog.'/submit')->assertOk();
        $this->actingAs($staff)->getJson($queue)->assertOk()->assertJsonPath('data.items', [
            ['id' => $origin, 'product_code' => $product['code'], ...$text],
        ]);
        $this->actingAs($inactiveStaff)->getJson($queue)->assertUnauthorized();
        $this->actingAs($staff)->postJson($editorial.'/approve')->assertOk();
        $this->getJson($public)->assertNotFound();
        $this->postJson($editorial.'/publish')->assertOk();
        $this->getJson($public)->assertOk()->assertJsonMissingPath('data.origin');

        $this->postJson($decision, ['decision' => 'approved', 'name' => 'Unreviewed replacement'])->assertNoContent();
        $this->getJson($public)->assertOk()->assertJsonPath('data.origin', $text)
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertDontSee('Actividad de extensión interna')->assertDontSee('Private partner')
            ->assertDontSee('Ana Gómez')->assertDontSee('Internal note')->assertDontSee($origin);
        $this->getJson('/api/portal/products')->assertOk()->assertJsonMissingPath('data.0.origin');
        $this->getJson('/api/portal/home')->assertOk()->assertJsonMissingPath('data.featured_academic_content.0.origin');
        $this->postJson($decision, ['decision' => 'rejected'])->assertConflict();
        $this->actingAs($owner)->postJson($origins, [...$payload, 'summary' => 'Unchecked replacement'])->assertConflict();
        $this->deleteJson("$origins/$origin")->assertNoContent();
        $this->getJson($public)->assertOk()->assertJsonMissingPath('data.origin');

        $this->postJson($origins, [...$payload, 'name' => 'Another public snapshot'])->assertCreated();
        $newOrigin = $this->getJson($origins)->assertOk()->json('data.0.id');
        $this->actingAs($admin)->postJson($decision, ['decision' => 'approved'])->assertConflict();
        $this->postJson("$queue/$newOrigin/decision", ['decision' => 'rejected'])->assertNoContent();
        $this->getJson($public)->assertOk()->assertJsonMissingPath('data.origin');
    }

    public function test_research_edits_and_both_types_of_unlink_invalidate_diffusion_without_reapproving_new_text(): void
    {
        $owner = User::factory()->create(['role' => 'administrator']);
        $staff = User::factory()->create(['role' => User::STAFF_ROLE]);
        $product = $this->actingAs($owner)->postJson('/api/catalog/products', $this->productPayload())->assertCreated()->json('data');
        AcademicProduct::query()->whereKey($product['id'])->update(['status' => 'published', 'published_at' => now()]);
        $pivots = ['product_ids' => [$product['id']]];
        $project = '/api/research/projects/'.$this->postJson('/api/research/projects', $this->researchPayload($pivots))->assertCreated()->json('data.id');
        $activity = '/api/extension/records/'.$this->postJson('/api/extension/records', $this->extensionPayload($pivots))->assertCreated()->json('data.id');
        $public = '/api/portal/products/'.$product['code'];
        $payload = ['product_id' => $product['id'], 'name' => 'Public origin name', 'summary' => 'Public origin description'];
        $queue = '/api/admin/catalog/origin-review';

        foreach ([$project => ['summary' => 'New confidential research text'], $activity => ['title' => 'New private extension title']] as $source => $edit) {
            $this->actingAs($owner)->postJson($source.'/origins', $payload)->assertCreated();
            $id = $this->getJson($source.'/origins')->assertOk()->json('data.0.id');
            $decision = "$queue/$id/decision";
            $this->getJson($queue)->assertOk()->assertJsonCount(0, 'data.items');
            $this->postJson($decision, ['decision' => 'approved'])->assertConflict();
            $this->actingAs($staff)->postJson($decision, ['decision' => 'approved'])->assertNoContent();
            $this->getJson($public)->assertOk()->assertJsonPath('data.origin.name', $payload['name']);
            $this->actingAs($owner)->patchJson($source, $edit)->assertOk();
            $this->getJson($public)->assertOk()->assertJsonMissingPath('data.origin');
            $this->getJson($source.'/origins')->assertOk()->assertJsonCount(0, 'data');

            $this->postJson($source.'/origins', $payload)->assertCreated();
            $replacement = $this->getJson($source.'/origins')->assertOk()->json('data.0.id');
            $this->actingAs($staff)->postJson("$queue/$replacement/decision", ['decision' => 'approved'])->assertNoContent();
            $this->actingAs($owner)->patchJson($source, ['product_ids' => []])->assertOk();
            $this->patchJson($source, $pivots)->assertOk();
            $this->actingAs($staff)->postJson("$queue/$replacement/decision", ['decision' => 'approved'])->assertConflict();
            $this->getJson($public)->assertOk()->assertJsonMissingPath('data.origin');
        }
    }

    public function test_research_and_extension_metadata_validation_is_in_spanish(): void
    {
        $teacher = User::factory()->create(['role' => 'teacher']);
        $this->actingAs($teacher)->postJson('/api/research/projects', [
            'title' => '',
            'researchers' => [],
            'summary' => '',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['research_line_id', 'title', 'researchers', 'summary'])
            ->assertJsonPath('errors.title.0', 'El campo título es obligatorio.')
            ->assertJsonPath('errors.researchers.0', 'El campo investigadores es obligatorio.');

        $this->postJson('/api/extension/records', [
            'extension_type_id' => ExtensionType::query()->value('id'),
            'title' => 'Fechas invertidas',
            'start_date' => '2026-11-10',
            'end_date' => '2026-11-01',
            'summary' => 'Descripción.',
        ])->assertUnprocessable()
            ->assertJsonPath('errors.end_date.0', 'La fecha de finalización debe ser igual o posterior a la fecha de inicio.');
    }

    public function test_anonymous_users_cannot_read_modules_and_drafts_do_not_change_portal_content(): void
    {
        $this->getJson('/api/research/projects')->assertUnauthorized();
        $this->getJson('/api/extension/records')->assertUnauthorized();
        $this->getJson('/api/research/projects/1')->assertUnauthorized();
        $this->getJson('/api/extension/records/1')->assertUnauthorized();

        $teacher = User::factory()->create(['role' => 'teacher']);
        $this->actingAs($teacher)->postJson('/api/research/projects', $this->researchPayload());
        $this->postJson('/api/extension/records', $this->extensionPayload());
        News::query()->create([
            'title' => 'Noticia del portal', 'slug' => 'noticia-del-portal',
            'summary' => 'Resumen.', 'body' => 'Texto publicado.', 'status' => 'published', 'published_at' => now(),
        ]);

        $this->getJson('/api/portal/home')
            ->assertOk()
            ->assertJsonPath('data.featured_academic_content', [])
            ->assertJsonPath('data.news.0.title', 'Noticia del portal')
            ->assertDontSee('Proyecto de investigación interno')
            ->assertDontSee('Actividad de extensión interna');
        $this->assertDatabaseCount('research_projects', 1);
        $this->assertDatabaseCount('extension_records', 1);
    }

    private function researchPayload(array $overrides = []): array
    {
        $line = ResearchLine::query()->firstOrCreate(['name' => 'Investigación productiva'], ['is_active' => true]);

        return array_replace([
            'research_line_id' => $line->id,
            'title' => 'Estudio de cadenas productivas',
            'researchers' => [
                ['name' => 'Lucía Álvarez', 'career_unit' => 'Administración'],
                ['name' => 'Mateo Rojas'],
            ],
            'product_ids' => [],
            'start_date' => '2024-03-01',
            'end_date' => '2025-03-01',
            'summary' => 'Descripción del proyecto de investigación.',
        ], $overrides);
    }

    private function extensionPayload(array $overrides = []): array
    {
        return array_replace([
            'extension_type_id' => ExtensionType::query()->where('name', 'Actividad social')->value('id'),
            'title' => 'Actividad de extensión interna',
            'organization_name' => null,
            'participants' => ['Ana Gómez', 'Diego Paz'],
            'start_date' => '2025-05-01',
            'end_date' => '2025-05-02',
            'summary' => 'Descripción de la actividad de extensión.',
        ], $overrides);
    }

    private function productPayload(): array
    {
        return [
            'product_type_id' => ProductType::query()->where('name', 'Proyecto de investigación')->value('id'),
            'research_line_id' => ResearchLine::query()->firstOrCreate(['name' => 'Investigación productiva'], ['is_active' => true])->id,
            'subject_area_id' => SubjectArea::query()->firstOrCreate(['name' => 'Gestión'], ['is_active' => true])->id,
            'title' => 'Producto asociado',
            'authors' => ['Lucía Álvarez'],
            'career_unit' => 'Administración',
            'production_year' => 2024,
            'summary' => 'Descripción de un producto asociado.',
            'keywords' => ['investigación'],
        ];
    }
}
