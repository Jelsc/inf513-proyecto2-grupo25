<?php

namespace Database\Seeders;

use App\Models\ProductType;
use App\Models\ResearchLine;
use App\Models\SubjectArea;
use Illuminate\Database\Seeder;

class P2DemoTaxonomySeeder extends Seeder
{
    public function run(): void
    {
        foreach ([['Proyecto de investigación', 'research'], ['Artículo', 'research'], ['Informe técnico', 'research'], ['Guía académica', 'academic']] as [$name, $group]) {
            ProductType::firstOrCreate(['name' => '[DEMOSTRACIÓN] '.$name], ['group' => $group, 'is_active' => true]);
        }

        foreach (['Gestión Estratégica', 'Marketing y Consumidor', 'Finanzas y Valor', 'Talento Humano', 'Producción y Operaciones'] as $name) {
            ResearchLine::firstOrCreate(['name' => '[DEMOSTRACIÓN] '.$name], ['is_active' => true]);
        }

        SubjectArea::firstOrCreate(['name' => '[DEMOSTRACIÓN] Administración de Empresas'], ['is_active' => true]);
    }
}
