<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    public function createApplication()
    {
        $app = parent::createApplication();

        // createApplication precedes setUpTraits / RefreshDatabase.
        $driver = config('database.default');
        DatabaseSafety::assertConfiguration($app->environment(), $driver, config("database.connections.$driver.database"), config("database.connections.$driver.host"), config("database.connections.$driver.url"));

        config(['mail.default' => 'array']);

        return $app;
    }
}
