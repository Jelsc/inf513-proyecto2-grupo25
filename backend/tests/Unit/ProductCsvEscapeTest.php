<?php

namespace Tests\Unit;

use App\Repositories\ProductExportRepository;
use App\Services\ProductExportService;
use PHPUnit\Framework\TestCase;

class ProductCsvEscapeTest extends TestCase
{
    public function test_formula_prefixes_and_leading_controls_are_escaped(): void
    {
        $service = new ProductExportService(new ProductExportRepository);
        foreach (['=formula', '+formula', '-formula', '@formula', "\ttext", "\rtext", " \t=unsafe"] as $value) {
            $this->assertSame("'".$value, $service->escape($value));
        }
        $this->assertSame('Plain metadata', $service->escape('Plain metadata'));
    }
}
