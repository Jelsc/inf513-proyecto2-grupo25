<?php

use Tests\DatabaseSafety;

// This runs before Laravel boots or any RefreshDatabase trait can execute.
require __DIR__.'/../vendor/autoload.php';

DatabaseSafety::assertConfiguration((string) getenv('APP_ENV'), (string) getenv('DB_CONNECTION'), getenv('DB_DATABASE'), getenv('DB_HOST'), getenv('DB_URL'));

// Docker also populates $_SERVER. Laravel's environment repository reads it
// before getenv(), so PHPUnit's forced values must replace both representations.
foreach (['APP_ENV', 'APP_KEY', 'APP_LOCALE', 'DB_CONNECTION', 'DB_DATABASE', 'DB_HOST', 'DB_URL', 'CACHE_STORE', 'MAIL_MAILER', 'SESSION_DRIVER', 'QUEUE_CONNECTION', 'SANCTUM_STATEFUL_DOMAINS'] as $key) {
    if (getenv($key) !== false) {
        $_SERVER[$key] = $_ENV[$key] = getenv($key);
    }
}

if (file_exists(__DIR__.'/../bootstrap/cache/config.php')) {
    throw new RuntimeException('Tests refuse cached application configuration.');
}
