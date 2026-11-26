<?php

namespace Tests\Unit;

use App\Services\BackupArchiveService;
use PHPUnit\Framework\TestCase;

class BackupArchiveSafetyTest extends TestCase
{
    public function test_only_generated_academic_document_relative_paths_are_accepted(): void
    {
        $service = new BackupArchiveService;
        $this->assertTrue($service->safeRelative('products/12/known-file.pdf'));
        foreach (['../.env', '/etc/passwd', 'products/1/../../.env', 'products/1/link/secret', 'C:\\dev\\file', 'https://example.test/file'] as $path) {
            $this->assertFalse($service->safeRelative($path));
        }
    }
}
