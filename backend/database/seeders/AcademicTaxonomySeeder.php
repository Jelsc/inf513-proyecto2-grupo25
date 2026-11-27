<?php

namespace Database\Seeders;

use App\Models\ResearchLine;
use App\Models\SubjectArea;
use Illuminate\Database\Seeder;

class AcademicTaxonomySeeder extends Seeder
{
    public function run(): void
    {
        foreach ([
            'Gestión estratégica y desarrollo organizacional',
            'Emprendimiento e innovación empresarial',
            'Desarrollo empresarial y sostenibilidad',
            'Transformación digital y toma de decisiones',
        ] as $name) {
            ResearchLine::query()->firstOrCreate(['name' => $name]);
        }

        foreach ([
            'Administración y estrategia',
            'Finanzas y contabilidad',
            'Mercadotecnia e investigación de mercados',
            'Gestión del talento humano',
            'Operaciones y logística',
            'Sistemas de información y analítica empresarial',
        ] as $name) {
            SubjectArea::query()->firstOrCreate(['name' => $name]);
        }
    }
}
