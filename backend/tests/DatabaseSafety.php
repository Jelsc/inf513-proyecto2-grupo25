<?php

namespace Tests;

use RuntimeException;

final class DatabaseSafety
{
    public static function assertConfiguration(string $environment, string $driver, mixed $database, mixed $host, mixed $url): void
    {
        $sqlite = getenv('P2_DISPOSABLE_PG') !== '1' && $driver === 'sqlite' && $database === ':memory:';
        $postgres = getenv('P2_DISPOSABLE_PG') === '1' && $driver === 'pgsql'
            && $database === 'p2_throwaway_test' && $host === 'p2-test-postgres';
        if ($environment !== 'testing' || $url || (! $sqlite && ! $postgres)) {
            throw new RuntimeException('Unsafe test database rejected before database setup.');
        }
    }
}
