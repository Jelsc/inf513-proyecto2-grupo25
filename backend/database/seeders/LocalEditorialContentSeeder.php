<?php

namespace Database\Seeders;

use App\Models\AcademicAuthor;
use App\Models\AcademicProduct;
use App\Models\ExtensionParticipant;
use App\Models\ExtensionRecord;
use App\Models\News;
use App\Models\ProductType;
use App\Models\ResearchLine;
use App\Models\ResearchProject;
use App\Models\Researcher;
use App\Models\SubjectArea;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

class LocalEditorialContentSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->environment('local')) {
            throw new RuntimeException('Editorial sample content is restricted to APP_ENV=local.');
        }

        if (! Schema::hasTable('extension_record_products')) {
            throw new RuntimeException('Run pending migrations before seeding editorial sample content.');
        }

        DB::transaction(function (): void {
            $owners = User::query()->where('role', 'teacher')->where('is_active', true)->orderBy('id')->get();
            if ($owners->count() !== 1) {
                throw new RuntimeException('Editorial sample content requires exactly one active teacher account.');
            }
            $owner = $owners->first();

            $productType = ProductType::firstOrCreate(
                ['name' => 'Informe técnico'],
                ['group' => 'research', 'is_active' => true],
            );
            $researchLine = ResearchLine::firstOrCreate(
                ['name' => 'Desarrollo productivo regional'],
                ['is_active' => true],
            );
            $subjectArea = SubjectArea::firstOrCreate(
                ['name' => 'Economía regional'],
                ['is_active' => true],
            );

            News::firstOrCreate(['slug' => 'borrador-cadenas-valor-regionales'], [
                'title' => 'Cadenas de valor regionales: borrador de trabajo',
                'summary' => 'Borrador editorial sobre preguntas y enfoques para estudiar las cadenas de valor regionales.',
                'body' => 'Este borrador propone organizar una conversación académica sobre actores, procesos y oportunidades de análisis en las cadenas de valor regionales. El contenido requiere revisión editorial antes de cualquier publicación.',
                'status' => 'draft',
                'published_at' => null,
            ]);

            $product = AcademicProduct::firstOrCreate(['code' => 'LOCAL-TECNO-001'], [
                'owner_id' => $owner->id,
                'product_type_id' => $productType->id,
                'research_line_id' => $researchLine->id,
                'subject_area_id' => $subjectArea->id,
                'title' => 'Guía metodológica para analizar cadenas de valor regionales',
                'career_unit' => 'Ciencias Económicas y Empresariales',
                'production_year' => now()->year,
                'summary' => 'Borrador de una guía para describir actores, etapas y relaciones de una cadena de valor. Requiere revisión y no contiene resultados de investigación.',
                'keywords' => ['cadenas de valor', 'desarrollo regional', 'metodología'],
                'status' => 'draft',
            ]);
            if ($product->owner_id !== $owner->id) {
                throw new RuntimeException('The reserved local catalog code belongs to a different owner.');
            }
            $author = AcademicAuthor::firstOrCreate(['name' => 'Equipo de investigación regional']);
            $product->authors()->syncWithoutDetaching([$author->id => ['position' => 1]]);

            $project = ResearchProject::firstOrCreate(
                ['title' => 'Análisis académico de cadenas de valor regionales'],
                [
                    'owner_id' => $owner->id,
                    'research_line_id' => $researchLine->id,
                    'start_date' => now()->startOfYear()->toDateString(),
                    'end_date' => now()->endOfYear()->toDateString(),
                    'summary' => 'Borrador de proyecto para describir metodologías de análisis de cadenas de valor, sin afirmar resultados ni participantes reales.',
                    'status' => 'draft',
                ],
            );
            if ($project->owner_id !== $owner->id) {
                throw new RuntimeException('The reserved local research project belongs to a different owner.');
            }
            $project->products()->syncWithoutDetaching([$product->id]);
            $researcher = Researcher::firstOrCreate(
                ['name' => 'Equipo de investigación regional'],
                ['career_unit' => 'Ciencias Económicas y Empresariales'],
            );
            $project->researchers()->syncWithoutDetaching([$researcher->id => ['position' => 1]]);

            $extensionTypeId = DB::table('extension_types')->where('name', 'Programa')->value('id');
            if (! $extensionTypeId) {
                throw new RuntimeException('The required Programa extension type is unavailable.');
            }
            $extension = ExtensionRecord::firstOrCreate(
                ['title' => 'Conversatorio académico sobre cadenas de valor'],
                [
                    'owner_id' => $owner->id,
                    'extension_type_id' => $extensionTypeId,
                    'organization_name' => 'Comunidad académica regional',
                    'start_date' => now()->startOfYear()->toDateString(),
                    'end_date' => now()->endOfYear()->toDateString(),
                    'summary' => 'Borrador de una actividad de intercambio académico; no representa un convenio ni una actividad ejecutada.',
                    'status' => 'draft',
                ],
            );
            if ($extension->owner_id !== $owner->id) {
                throw new RuntimeException('The reserved local extension record belongs to a different owner.');
            }
            $extension->products()->syncWithoutDetaching([$product->id]);
            $participant = ExtensionParticipant::firstOrCreate(['name' => 'Comunidad académica regional']);
            $extension->participants()->syncWithoutDetaching([$participant->id => ['position' => 1]]);
        });
    }
}
