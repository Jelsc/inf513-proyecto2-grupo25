<?php

namespace Tests\Feature;

use App\Models\AcademicProduct;
use App\Models\News;
use App\Models\ProductType;
use App\Models\ResearchLine;
use App\Models\SubjectArea;
use App\Models\User;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AcademicCatalogTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(ValidateCsrfToken::class);
    }

    public function test_catalog_requires_metadata_and_returns_validation_messages_in_spanish(): void
    {
        $teacher = User::factory()->create(['role' => 'teacher']);

        $this->actingAs($teacher)->postJson('/api/catalog/products', [
            'product_type_id' => 999,
            'authors' => [],
            'keywords' => [],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['product_type_id', 'research_line_id', 'subject_area_id', 'title', 'authors', 'career_unit', 'production_year', 'summary', 'keywords'])
            ->assertJsonPath('errors.title.0', 'El campo título es obligatorio.')
            ->assertJsonPath('errors.authors.0', 'El campo autores es obligatorio.');
    }

    public function test_authenticated_teachers_and_students_can_create_but_public_visitors_cannot(): void
    {
        $this->getJson('/api/catalog/products')->assertUnauthorized();
        $this->postJson('/api/catalog/products', [])->assertUnauthorized();

        $student = User::factory()->create(['role' => 'student']);
        $created = $this->actingAs($student)->postJson('/api/catalog/products', $this->validProduct())
            ->assertCreated()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.owner_id', $student->id);

        $this->assertMatchesRegularExpression('/^AP-[0-9A-HJKMNP-TV-Z]{26}$/', $created->json('data.code'));
        $this->assertDatabaseHas('academic_products', ['id' => $created->json('data.id'), 'owner_id' => $student->id]);

        $teacher = User::factory()->create(['role' => 'teacher']);
        $this->actingAs($teacher)->postJson('/api/catalog/products', $this->validProduct(['title' => 'Registro docente']))
            ->assertCreated()
            ->assertJsonPath('data.owner_id', $teacher->id);
    }

    public function test_product_code_is_unique_and_immutable_and_authors_keep_their_order(): void
    {
        $teacher = User::factory()->create(['role' => 'teacher']);
        $this->actingAs($teacher);
        $first = $this->postJson('/api/catalog/products', $this->validProduct([
            'authors' => ['Lucía Álvarez', 'Mateo Rojas'],
        ]))->assertCreated();
        $second = $this->postJson('/api/catalog/products', $this->validProduct([
            'title' => 'Otro trabajo de investigación',
        ]))->assertCreated();

        $this->assertNotSame($first->json('data.code'), $second->json('data.code'));
        $this->assertSame(['Lucía Álvarez', 'Mateo Rojas'], array_column($first->json('data.authors'), 'name'));
        $this->assertSame([1, 2], array_column($first->json('data.authors'), 'position'));
        $this->assertDatabaseCount('academic_authors', 3);

        $this->putJson('/api/catalog/products/'.$first->json('data.id'), [
            ...$this->validProduct(['title' => 'Título actualizado']),
            'code' => 'AP-ALTERADO',
        ])->assertOk()
            ->assertJsonPath('data.code', $first->json('data.code'))
            ->assertJsonPath('data.status', 'draft');
        $this->assertDatabaseMissing('academic_products', ['code' => 'AP-ALTERADO']);
    }

    public function test_only_product_owner_or_administrator_can_edit_and_lists_are_scoped_and_paginated(): void
    {
        $owner = User::factory()->create(['role' => 'teacher']);
        $other = User::factory()->create(['role' => 'student']);
        $product = $this->actingAs($owner)->postJson('/api/catalog/products', $this->validProduct())->assertCreated();
        $this->postJson('/api/catalog/products', $this->validProduct(['title' => 'Segundo trabajo']))->assertCreated();
        $this->putJson('/api/catalog/products/'.$product->json('data.id'), [
            'title' => 'Edición de la autoría',
        ])->assertOk()->assertJsonPath('data.title', 'Edición de la autoría');

        $this->actingAs($other)->putJson('/api/catalog/products/'.$product->json('data.id'), $this->validProduct())
            ->assertForbidden();
        $this->getJson('/api/catalog/products?per_page=1')
            ->assertOk()
            ->assertJsonCount(0, 'data')
            ->assertJsonPath('meta.total', 0);

        $admin = User::factory()->create(['role' => 'administrator']);
        $this->actingAs($admin)->postJson('/api/catalog/products', $this->validProduct([
            'title' => 'Registro administrativo',
        ]))->assertCreated()->assertJsonPath('data.owner_id', $admin->id);
        $this->actingAs($admin)->putJson('/api/catalog/products/'.$product->json('data.id'), [
            'title' => 'Edición administrativa',
        ])->assertOk()->assertJsonPath('data.title', 'Edición administrativa');
        $this->getJson('/api/catalog/products?per_page=1&page=1')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('meta.total', 3)
            ->assertJsonPath('meta.last_page', 3);
    }

    public function test_administrator_can_manage_taxonomies_without_deleting_referenced_values(): void
    {
        $teacher = User::factory()->create(['role' => 'teacher']);
        $this->actingAs($teacher)->getJson('/api/admin/catalog/taxonomies/research-lines')->assertForbidden();

        $admin = User::factory()->create(['role' => 'administrator']);
        $line = $this->actingAs($admin)->postJson('/api/admin/catalog/taxonomies/research-lines', [
            'name' => 'Gestión académica',
        ])->assertCreated()->assertJsonPath('data.is_active', true);
        $product = $this->postJson('/api/catalog/products', $this->validProduct([
            'research_line_id' => $line->json('data.id'),
        ]))->assertCreated();
        $this->putJson('/api/admin/catalog/taxonomies/research-lines/'.$line->json('data.id'), [
            'is_active' => false,
        ])->assertOk()->assertJsonPath('data.is_active', false);
        $this->deleteJson('/api/admin/catalog/taxonomies/research-lines/'.$line->json('data.id'))->assertMethodNotAllowed();
        $this->putJson('/api/catalog/products/'.$product->json('data.id'), [
            'title' => 'El registro conserva su clasificación deshabilitada',
        ])->assertOk()->assertJsonPath('data.title', 'El registro conserva su clasificación deshabilitada');

        $this->actingAs($teacher)->getJson('/api/catalog/taxonomies')
            ->assertOk()
            ->assertJsonFragment(['name' => 'Gestión académica', 'is_active' => false]);
        $this->actingAs($admin);
        $this->getJson('/api/admin/catalog/taxonomies/product-types')
            ->assertOk()
            ->assertJsonCount(17, 'data')
            ->assertJsonFragment(['name' => 'PIA', 'group' => 'research']);
    }

    public function test_public_portal_does_not_expose_draft_products_and_keeps_news_visible(): void
    {
        $teacher = User::factory()->create(['role' => 'teacher']);
        $this->actingAs($teacher)->postJson('/api/catalog/products', $this->validProduct());
        News::query()->create([
            'title' => 'Noticia publicada',
            'slug' => 'noticia-publicada',
            'summary' => 'Resumen visible.',
            'body' => 'Contenido visible.',
            'status' => 'published',
            'published_at' => now(),
        ]);

        $this->getJson('/api/portal/home')
            ->assertOk()
            ->assertJsonPath('data.featured_academic_content', [])
            ->assertJsonPath('data.news.0.title', 'Noticia publicada')
            ->assertDontSee('Informe académico confidencial');
        $this->assertSame('draft', AcademicProduct::query()->firstOrFail()->status);
    }

    private function validProduct(array $overrides = []): array
    {
        $type = ProductType::query()->where('name', 'Proyecto de investigación')->firstOrFail();
        $line = ResearchLine::query()->firstOrCreate(['name' => 'Línea de prueba'], ['is_active' => true]);
        $area = SubjectArea::query()->firstOrCreate(['name' => 'Área de prueba'], ['is_active' => true]);

        return array_replace([
            'product_type_id' => $type->id,
            'research_line_id' => $line->id,
            'subject_area_id' => $area->id,
            'title' => 'Informe académico confidencial',
            'authors' => ['Lucía Álvarez'],
            'career_unit' => 'Unidad de investigación',
            'production_year' => 2024,
            'summary' => 'Resumen del producto académico de prueba.',
            'keywords' => ['investigación', 'comunidad'],
        ], $overrides);
    }
}
