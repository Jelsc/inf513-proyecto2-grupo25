<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use RuntimeException;

class P2DemoSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->environment('local') || env('DEMO_DATA_ENABLED') !== '1') {
            throw new RuntimeException('P2 demo data is restricted to APP_ENV=local with DEMO_DATA_ENABLED=1.');
        }

        if (! env('DEMO_SEED_PASSWORD')) {
            throw new RuntimeException('Set DEMO_SEED_PASSWORD for this seeding run.');
        }

        $this->call([
            P2DemoUsersSeeder::class,
            P2DemoTaxonomySeeder::class,
            P2DemoPortalSeeder::class,
            P2DemoCatalogSeeder::class,
            P2DemoModulesSeeder::class,
        ]);
    }
}
