<?php

namespace Database\Seeders;

use App\Models\AcademicAuthor;
use App\Models\AcademicProduct;
use App\Models\ProductRelease;
use App\Models\User;
use App\Repositories\PublicationRepository;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class P2DemoCatalogSeeder extends Seeder
{
    public function run(): void
    {
        $teacher = User::where('email', 'demo.teacher@example.test')->firstOrFail();
        $admin = User::where('email', 'demo.admin@example.test')->firstOrFail();
        $type = DB::table('product_types')->where('name', '[DEMOSTRACIÓN] Proyecto de investigación')->value('id');
        $area = DB::table('subject_areas')->where('name', '[DEMOSTRACIÓN] Administración de Empresas')->value('id');
        $repository = app(PublicationRepository::class);

        foreach ([
            ['DEMO-P2-001', 'Caso ficticio de planificación estratégica en una organización', 'Gestión Estratégica', 'published', ['Andrea Salvatierra Rojas', 'Mateo Quiroga Lima']],
            ['DEMO-P2-002', 'Propuesta ficticia para explorar preferencias de consumidores', 'Marketing y Consumidor', 'approved', ['Lucía Arce Montero']],
            ['DEMO-P2-003', 'Guía ficticia de lectura de estados financieros', 'Finanzas y Valor', 'draft', ['Diego Vaca Rivero']],
        ] as [$code, $title, $lineName, $status, $authorNames]) {
            $lineId = DB::table('research_lines')->where('name', '[DEMOSTRACIÓN] '.$lineName)->value('id');
            $product = AcademicProduct::firstOrCreate(['code' => $code], [
                'owner_id' => $teacher->id,
                'product_type_id' => $type,
                'research_line_id' => $lineId,
                'subject_area_id' => $area,
                'title' => '[DEMOSTRACIÓN] '.$title,
                'career_unit' => 'Carrera de Administración de Empresas - FCEE - UAGRM (datos ficticios)',
                'production_year' => 2026,
                'summary' => '[DEMOSTRACIÓN] Ejercicio académico ficticio para probar ficha, clasificación y estados. No presenta investigación ni resultados reales.',
                'keywords' => ['demostración', 'ficticio', mb_strtolower($lineName)],
                'status' => $status,
                'submitted_at' => $status === 'approved' ? now()->subDays(2) : null,
                'approved_at' => $status === 'approved' ? now()->subDay() : null,
                'published_at' => $status === 'published' ? now()->subDays(5) : null,
            ]);

            foreach ($authorNames as $position => $authorName) {
                $author = AcademicAuthor::firstOrCreate(['name' => '[DEMOSTRACIÓN] '.$authorName]);
                $product->authors()->syncWithoutDetaching([$author->id => ['position' => $position + 1]]);
            }

            if ($status !== 'published') {
                continue;
            }

            $disk = config('academic.disk') ?: 'academic_private';
            $path = 'demo/p2/'.$code.'/v1.pdf';
            $pdf = $this->pdf($title, $lineName);
            if (! Storage::disk($disk)->exists($path)) {
                Storage::disk($disk)->put($path, $pdf);
            }
            $file = DB::table('academic_product_files')->where('path', $path)->first();
            if (! $file) {
                $fileId = DB::table('academic_product_files')->insertGetId([
                    'academic_product_id' => $product->id, 'uploaded_by_id' => $teacher->id,
                    'disk' => $disk, 'path' => $path, 'original_name' => $code.'.pdf',
                    'mime_type' => 'application/pdf', 'extension' => 'pdf', 'size_bytes' => strlen($pdf),
                    'sha256' => hash('sha256', $pdf), 'version' => 1, 'is_primary' => true,
                    'is_active' => true, 'created_at' => now(), 'updated_at' => now(),
                ]);
            } else {
                $fileId = $file->id;
            }

            $metadata = $repository->metadata($product);
            $release = ProductRelease::firstOrCreate(
                ['academic_product_id' => $product->id, 'number' => 1],
                ['status' => 'published', 'metadata' => $metadata, 'primary_file_id' => $fileId, 'access_mode' => 'public', 'created_by' => $teacher->id, 'published_at' => now()],
            );
            if (! $product->current_release_id) {
                $product->forceFill(['current_release_id' => $release->id])->save();
                $hash = $repository->hash($metadata);
                if (! DB::table('publication_authorizations')->where('academic_product_id', $product->id)->where('release_id', $release->id)->where('file_id', $fileId)->where('metadata_hash', $hash)->exists()) {
                    DB::table('publication_authorizations')->insert([
                        'academic_product_id' => $product->id, 'release_id' => $release->id, 'file_id' => $fileId,
                        'actor_id' => $teacher->id, 'declaration_version' => 'demo-local-fictitious-v1',
                        'declaration' => '[DEMOSTRACIÓN LOCAL FICTICIA] Evidencia técnica de prueba, sin valor legal y no representa consentimiento real.',
                        'metadata_hash' => $hash, 'access_mode' => 'public', 'created_at' => now(),
                    ]);
                }
            }
        }
    }

    private function pdf(string $title, string $line): string
    {
        $lines = [
            '[DEMOSTRACION LOCAL - CONTENIDO FICTICIO]',
            'Repositorio academico de prueba - FCEE / UAGRM',
            'Linea: '.$line,
            'Titulo: '.$title,
            'Este documento se genero localmente para explorar la descarga.',
            'No contiene estudios, resultados ni autorizaciones reales.',
            'Sin valor legal. No representa consentimiento institucional.',
        ];
        $stream = "BT\n/F1 11 Tf\n50 780 Td\n";
        foreach ($lines as $index => $lineText) {
            $safe = str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $lineText);
            $stream .= ($index === 0 ? '' : "0 -24 Td\n").'('.$safe.") Tj\n";
        }
        $stream .= "ET\n";
        $objects = [
            '<< /Type /Catalog /Pages 2 0 R >>',
            '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
            '<< /Length '.strlen($stream).">>\nstream\n".$stream."endstream",
        ];
        $pdf = "%PDF-1.4\n%Demo text-only document\n";
        $offsets = [0];
        foreach ($objects as $index => $object) {
            $offsets[] = strlen($pdf);
            $pdf .= ($index + 1)." 0 obj\n".$object."\nendobj\n";
        }
        $xref = strlen($pdf);
        $pdf .= "xref\n0 ".(count($objects) + 1)."\n0000000000 65535 f \n";
        foreach (array_slice($offsets, 1) as $offset) {
            $pdf .= sprintf('%010d 00000 n ', $offset)."\n";
        }

        return $pdf."trailer\n<< /Size ".(count($objects) + 1)." /Root 1 0 R >>\nstartxref\n".$xref."\n%%EOF\n";
    }
}
