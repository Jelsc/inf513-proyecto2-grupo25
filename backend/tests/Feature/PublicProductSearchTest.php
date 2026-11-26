<?php

namespace Tests\Feature;

use App\Models\AcademicAuthor;
use App\Models\AcademicProduct;
use App\Models\ProductType;
use App\Models\ResearchLine;
use App\Models\SubjectArea;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class PublicProductSearchTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_search_combines_filters_and_matches_keywords_and_authors(): void
    {
        $type = ProductType::query()->where('is_active', true)->firstOrFail();
        $line = ResearchLine::query()->firstOrCreate(['name' => 'Línea pública'], ['is_active' => true]);
        $area = SubjectArea::query()->firstOrCreate(['name' => 'Área pública'], ['is_active' => true]);
        $owner = User::factory()->create(['role' => 'teacher']);
        $match = $this->createPublished($owner, $type, $line, $area, [
            'title' => 'Estudio universitario', 'production_year' => 2024,
            'keywords' => ['biodiversidad'], 'authors' => ['Ana Investigadora'],
        ]);
        $this->createPublished($owner, $type, $line, $area, [
            'title' => 'Otro estudio', 'production_year' => 2023,
            'keywords' => ['biodiversidad'], 'authors' => ['Otra autora'],
        ]);
        $this->createPublished($owner, $type, $line, $area, [
            'title' => 'Estudio privado', 'production_year' => 2024,
            'keywords' => ['biodiversidad'], 'authors' => ['Ana Investigadora'], 'status' => 'draft',
        ]);

        $this->getJson('/api/portal/products?search=ANA%20INVESTIGADORA&year=2024&product_type_id='.$type->id.'&research_line_id='.$line->id.'&subject_area_id='.$area->id)
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.code', $match->code)
            ->assertJsonPath('data.0.authors.0', 'Ana Investigadora')
            ->assertJsonMissingPath('data.0.status')
            ->assertJsonMissingPath('data.0.owner_id');

        $this->getJson('/api/portal/products?search=biodiversidad')
            ->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_search_bounds_pagination_and_returns_only_active_filter_taxonomies(): void
    {
        $type = ProductType::query()->where('is_active', true)->firstOrFail();
        $line = ResearchLine::query()->firstOrCreate(['name' => 'Línea acotada'], ['is_active' => true]);
        $area = SubjectArea::query()->firstOrCreate(['name' => 'Área acotada'], ['is_active' => true]);
        $owner = User::factory()->create(['role' => 'teacher']);
        foreach (range(1, 3) as $index) {
            $this->createPublished($owner, $type, $line, $area, ['title' => 'Registro '.$index]);
        }
        ResearchLine::query()->create(['name' => 'Línea inactiva', 'is_active' => false]);

        $this->getJson('/api/portal/products?per_page=50&page=1000000')
            ->assertOk()->assertJsonPath('per_page', 50)->assertJsonPath('current_page', 1000000);
        $this->getJson('/api/portal/products?per_page=0')->assertUnprocessable();
        $this->getJson('/api/portal/products?per_page=51')->assertUnprocessable();
        $this->getJson('/api/portal/products?page=1000001')->assertUnprocessable();
        $options = $this->getJson('/api/portal/product-filters')->assertOk()
            ->assertJsonFragment(['id' => $line->id, 'name' => 'Línea acotada']);
        $this->assertNotContains('Línea inactiva', array_column($options->json('data.research_lines'), 'name'));
    }

    public function test_anonymous_search_and_product_details_expose_only_published_public_metadata(): void
    {
        $type = ProductType::query()->where('is_active', true)->firstOrFail();
        $line = ResearchLine::query()->firstOrCreate(['name' => 'Línea detalle'], ['is_active' => true]);
        $area = SubjectArea::query()->firstOrCreate(['name' => 'Área detalle'], ['is_active' => true]);
        $owner = User::factory()->create(['role' => 'teacher']);
        $published = $this->createPublished($owner, $type, $line, $area);
        $draft = $this->createPublished($owner, $type, $line, $area, ['status' => 'draft']);

        $this->getJson('/api/portal/products')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/portal/products/'.$published->code)->assertOk()
            ->assertJsonPath('data.code', $published->code)
            ->assertJsonPath('data.research_line.name', $line->name)
            ->assertJsonPath('data.subject_area.name', $area->name)
            ->assertJsonStructure(['data' => ['title', 'career_unit', 'production_year', 'summary', 'keywords', 'published_at']])
            ->assertJsonMissingPath('data.status')
            ->assertJsonMissingPath('data.owner_id')
            ->assertJsonMissingPath('data.files');
        $this->getJson('/api/portal/products/'.$draft->code)->assertNotFound();
        $this->getJson('/api/portal/products/AP-DOES-NOT-EXIST')->assertNotFound();
    }

    private function createPublished(User $owner, ProductType $type, ResearchLine $line, SubjectArea $area, array $overrides = []): AcademicProduct
    {
        $authors = $overrides['authors'] ?? ['Autor de prueba'];
        unset($overrides['authors']);
        $product = AcademicProduct::query()->create([
            'code' => 'AP-'.strtoupper((string) Str::ulid()),
            'owner_id' => $owner->id,
            'product_type_id' => $type->id,
            'research_line_id' => $line->id,
            'subject_area_id' => $area->id,
            'title' => 'Producto académico',
            'career_unit' => 'Administración de Empresas',
            'production_year' => 2024,
            'summary' => 'Resumen académico de prueba.',
            'keywords' => ['investigación'],
            'status' => 'published',
            'published_at' => now(),
            ...$overrides,
        ]);
        foreach ($authors as $position => $name) {
            $author = AcademicAuthor::query()->create(['name' => $name]);
            $product->authors()->attach($author->id, ['position' => $position + 1]);
        }

        return $product;
    }
}
