<?php

namespace App\Services;

use App\Repositories\ProductExportRepository;

class ProductExportService
{
    public function __construct(private readonly ProductExportRepository $repository) {}

    public function stream(array $filters)
    {
        return response()->streamDownload(function () use ($filters): void {
            $output = fopen('php://output', 'w');
            fputcsv($output, ['Código', 'Título', 'Año', 'Tipo', 'Línea', 'Estado'], ',', '"', '');
            foreach ($this->repository->rows($filters) as $product) {
                $row = [$product->code, $product->title, $product->production_year, $product->productType->name, $product->researchLine->name, $product->status];
                fputcsv($output, array_map($this->escape(...), $row), ',', '"', '');
            }
            fclose($output);
        }, 'productos-academicos.csv', ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function escape(mixed $value): string
    {
        $value = (string) $value;

        return preg_match('/^[\s\x00-\x1f]*[=+@\-]|^[\t\r\n]/u', $value) ? "'".$value : $value;
    }
}
