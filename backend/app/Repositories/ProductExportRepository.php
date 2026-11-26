<?php

namespace App\Repositories;

use App\Models\AcademicProduct;

class ProductExportRepository
{
    public function rows(array $filters): iterable
    {
        $query = AcademicProduct::query()->with(['productType:id,name', 'researchLine:id,name']);
        foreach (['year' => 'production_year', 'product_type_id' => 'product_type_id', 'research_line_id' => 'research_line_id', 'status' => 'status'] as $filter => $column) {
            if (isset($filters[$filter])) {
                $query->where($column, $filters[$filter]);
            }
        }
        // Fixed upper bound prevents an unending export while new rows arrive.
        $maxId = (clone $query)->max('id') ?? 0;

        return $query->where('id', '<=', $maxId)->lazyById(200);
    }
}
