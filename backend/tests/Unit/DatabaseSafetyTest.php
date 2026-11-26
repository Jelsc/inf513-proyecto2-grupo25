<?php

namespace Tests\Unit;

use PHPUnit\Framework\TestCase;
use RuntimeException;
use Tests\DatabaseSafety;

class DatabaseSafetyTest extends TestCase
{
    public function test_development_configuration_is_rejected_even_with_memory_database(): void
    {
        $this->expectException(RuntimeException::class);
        DatabaseSafety::assertConfiguration('local', 'sqlite', ':memory:', null, null);
    }

    public function test_development_postgres_is_rejected_even_with_explicit_integration_flag(): void
    {
        $this->expectException(RuntimeException::class);
        DatabaseSafety::assertConfiguration('testing', 'pgsql', 'academic_repository', 'db', null);
    }
}
