<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use RuntimeException;

class LocalDemoAccountsSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->environment('local')) {
            return;
        }

        if (env('DEMO_ACCOUNTS_ENABLED') !== '1') {
            throw new RuntimeException('Demo accounts require APP_ENV=local and DEMO_ACCOUNTS_ENABLED=1.');
        }

        foreach ([
            ['name' => 'Demo Super Administrator', 'email' => 'adminsuper@test.com', 'role' => 'administrator'],
            ['name' => 'Demo Administrative Staff', 'email' => 'admin@test.com', 'role' => 'administrative_staff'],
            ['name' => 'Demo Teacher', 'email' => 'docente@test.com', 'role' => 'teacher'],
            ['name' => 'Demo Student', 'email' => 'estudiante@test.com', 'role' => 'student'],
        ] as $user) {
            User::firstOrCreate(['email' => $user['email']], [
                ...$user,
                'password' => 'Demo123',
                'is_active' => true,
            ]);
        }
    }
}
