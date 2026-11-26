<?php

namespace Database\Seeders;

use App\Models\ExtensionParticipant;
use App\Models\ExtensionRecord;
use App\Models\ResearchProject;
use App\Models\Researcher;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class P2DemoModulesSeeder extends Seeder
{
    public function run(): void
    {
        $teacher = User::where('email', 'demo.teacher@example.test')->firstOrFail();
        $lineId = DB::table('research_lines')->where('name', '[DEMOSTRACIÓN] Talento Humano')->value('id');
        $project = ResearchProject::firstOrCreate(['title' => '[DEMOSTRACIÓN] Diseño ficticio de una guía de bienestar laboral'], [
            'owner_id' => $teacher->id, 'research_line_id' => $lineId,
            'start_date' => '2026-01-01', 'end_date' => '2026-12-31',
            'summary' => '[DEMOSTRACIÓN] Proyecto ficticio para explorar el módulo. No representa participantes, mediciones ni resultados reales.', 'status' => 'active',
        ]);
        $publishedProductId = DB::table('academic_products')->where('code', 'DEMO-P2-001')->value('id');
        $project->products()->syncWithoutDetaching([$publishedProductId]);
        foreach (['Camila Roca Méndez', 'Bruno Soria Paz'] as $position => $name) {
            $researcher = Researcher::firstOrCreate(['name' => '[DEMOSTRACIÓN] '.$name], ['career_unit' => 'Administración de Empresas - FCEE - UAGRM (ficticio)']);
            $project->researchers()->syncWithoutDetaching([$researcher->id => ['position' => $position + 1]]);
        }

        $typeId = DB::table('extension_types')->where('name', 'Actividad social')->value('id');
        $record = ExtensionRecord::firstOrCreate(['title' => '[DEMOSTRACIÓN] Taller ficticio de presupuesto familiar'], [
            'owner_id' => $teacher->id, 'extension_type_id' => $typeId,
            'organization_name' => '[DEMOSTRACIÓN] Organización comunitaria ficticia',
            'start_date' => '2026-03-01', 'end_date' => '2026-06-30',
            'summary' => '[DEMOSTRACIÓN] Registro ficticio para navegar extensión. No implica convenio, socio, comunidad ni actividad real.', 'status' => 'active',
        ]);
        foreach (['Elena Paredes (persona ficticia)', 'Organización Vecinal Horizonte (entidad ficticia)'] as $position => $name) {
            $participant = ExtensionParticipant::firstOrCreate(['name' => '[DEMOSTRACIÓN] '.$name]);
            $record->participants()->syncWithoutDetaching([$participant->id => ['position' => $position + 1]]);
        }
    }
}
