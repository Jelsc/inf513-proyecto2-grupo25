<?php

namespace Tests\Feature;

use App\Models\ResearchLine;
use App\Models\SubjectArea;
use Database\Seeders\AcademicTaxonomySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AcademicTaxonomySeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_initial_taxonomies_are_idempotent_and_preserve_existing_classifications(): void
    {
        $line = ResearchLine::query()->create(['name' => 'Gestión estratégica y desarrollo organizacional', 'is_active' => false]);
        $area = SubjectArea::query()->create(['name' => 'Existing subject area', 'is_active' => false]);
        $productTypes = DB::table('product_types')->orderBy('id')->get()->toJson();
        $extensionTypes = DB::table('extension_types')->orderBy('id')->get()->toJson();

        $this->seed();
        $this->assertDatabaseHas('research_lines', ['name' => 'Transformación digital y toma de decisiones', 'is_active' => true]);
        $this->assertDatabaseHas('subject_areas', ['name' => 'Finanzas y contabilidad', 'is_active' => true]);
        $lines = ResearchLine::query()->orderBy('id')->get()->toJson();
        $areas = SubjectArea::query()->orderBy('id')->get()->toJson();
        $this->seed(AcademicTaxonomySeeder::class);
        $this->seed(AcademicTaxonomySeeder::class);

        $this->assertSame($lines, ResearchLine::query()->orderBy('id')->get()->toJson());
        $this->assertSame($areas, SubjectArea::query()->orderBy('id')->get()->toJson());
        $this->assertFalse($line->refresh()->is_active);
        $this->assertFalse($area->refresh()->is_active);
        $this->assertStringNotContainsString('[Demostracion]', $lines.$areas);
        $this->assertSame($productTypes, DB::table('product_types')->orderBy('id')->get()->toJson());
        $this->assertSame($extensionTypes, DB::table('extension_types')->orderBy('id')->get()->toJson());
    }
}
