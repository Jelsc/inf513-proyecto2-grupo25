<?php

namespace Database\Seeders;

use App\Models\NavigationItem;
use App\Models\News;
use Illuminate\Database\Seeder;

class P2DemoPortalSeeder extends Seeder
{
    public function run(): void
    {
        foreach ([
            ['portal', 'Portal', ['visitor', 'teacher', 'student', 'administrator'], 10],
            ['news-admin', 'Noticias', ['administrator'], 20],
            ['catalog', 'Catálogo académico', ['teacher', 'student', 'administrator'], 30],
            ['research-extension', 'Investigación y extensión', ['teacher', 'student', 'administrator'], 40],
            ['users', 'Cuentas de usuario', ['administrator'], 50],
            ['reports', 'Informes y estadísticas', ['administrator'], 60],
        ] as [$route, $label, $roles, $order]) {
            NavigationItem::firstOrCreate(['route_key' => $route], ['label' => $label, 'roles' => $roles, 'sort_order' => $order, 'is_visible' => true]);
        }

        foreach ([
            ['demo-p2-gestion-estrategica', 'Agenda ficticia: decisiones y gestión estratégica', 'published', 7],
            ['demo-p2-marketing-consumidor', 'Nota ficticia: preguntas para estudiar hábitos de consumo', 'published', 14],
            ['demo-p2-finanzas-valor', 'Boletín ficticio: conceptos de finanzas y creación de valor', 'published', 21],
            ['demo-p2-operaciones-borrador', 'Borrador de demostración: operaciones responsables', 'draft', null],
        ] as [$slug, $title, $status, $days]) {
            News::firstOrCreate(['slug' => $slug], [
                'title' => '[DEMOSTRACIÓN] '.$title,
                'summary' => '[DEMOSTRACIÓN] Contenido enteramente ficticio para recorrer el portal; no describe actividades ni resultados reales de la UAGRM.',
                'body' => '[DEMOSTRACIÓN] Este texto es un ejemplo local de interfaz. No representa una convocatoria, estudio, decisión institucional ni estadística real.',
                'status' => $status,
                'published_at' => $days ? now()->subDays($days) : null,
            ]);
        }
    }
}
