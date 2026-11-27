<?php

namespace Tests\Feature;

use App\Models\AcademicProduct;
use App\Models\News;
use App\Models\User;
use Database\Seeders\LocalEditorialContentSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LocalEditorialContentSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_seeds_draft_editorial_content_and_related_module_links_idempotently_without_file_metadata(): void
    {
        $this->app->detectEnvironment(fn () => 'local');
        User::factory()->create(['role' => 'teacher', 'is_active' => true]);

        $seeder = new LocalEditorialContentSeeder;
        $seeder->run();
        $seeder->run();

        $news = News::query()->where('slug', 'borrador-cadenas-valor-regionales')->firstOrFail();
        $product = AcademicProduct::query()->where('code', 'LOCAL-TECNO-001')->firstOrFail();
        $research = \App\Models\ResearchProject::query()->where('title', 'Análisis académico de cadenas de valor regionales')->firstOrFail();
        $extension = \App\Models\ExtensionRecord::query()->where('title', 'Conversatorio académico sobre cadenas de valor')->firstOrFail();

        $this->assertSame('draft', $news->status);
        $this->assertStringNotContainsString('[Demostración]', $news->title);
        $this->assertNull($news->published_at);
        $this->assertSame('draft', $product->status);
        $this->assertStringNotContainsString('[Demostración]', $product->title);
        $this->assertNull($product->published_at);
        $this->assertSame($research->owner_id, $product->owner_id);
        $this->assertSame($extension->owner_id, $product->owner_id);
        $this->assertDatabaseHas('academic_product_authors', ['academic_product_id' => $product->id]);
        $this->assertDatabaseHas('research_project_products', [
            'research_project_id' => $research->id,
            'academic_product_id' => $product->id,
        ]);
        $this->assertDatabaseHas('extension_record_products', [
            'extension_record_id' => $extension->id,
            'academic_product_id' => $product->id,
        ]);
        $this->assertDatabaseCount('news', 1);
        $this->assertDatabaseCount('academic_products', 1);
        $this->assertDatabaseCount('research_projects', 1);
        $this->assertDatabaseCount('extension_records', 1);
        $this->assertDatabaseCount('academic_product_files', 0);
        $this->assertDatabaseCount('news_photos', 0);
        $this->assertDatabaseCount('product_releases', 0);
        $this->assertDatabaseCount('publication_authorizations', 0);
        $this->assertDatabaseCount('academic_product_origins', 0);
    }
}
