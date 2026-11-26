<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ProductExportService;
use Illuminate\Http\Request;

class ProductExportController extends Controller
{
    public function __invoke(Request $request, ProductExportService $service)
    {
        $data = $request->validate([
            'year' => ['sometimes', 'integer', 'min:1900', 'max:'.now(config('app.display_timezone'))->year],
            'product_type_id' => ['sometimes', 'integer', 'exists:product_types,id'],
            'research_line_id' => ['sometimes', 'integer', 'exists:research_lines,id'],
            'status' => ['sometimes', 'in:draft,in_review,observed,rejected,approved,published,withdrawn'],
        ]);

        return $service->stream($data);
    }
}
