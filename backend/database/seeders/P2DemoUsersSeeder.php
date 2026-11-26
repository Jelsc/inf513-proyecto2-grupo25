<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class P2DemoUsersSeeder extends Seeder
{
    public function run(): void
    {
        foreach ([
            ['name' => '[DEMOSTRACIÓN] Administración', 'email' => 'demo.admin@example.test', 'role' => 'administrator'],
            ['name' => '[DEMOSTRACIÓN] Docencia', 'email' => 'demo.teacher@example.test', 'role' => 'teacher'],
            ['name' => '[DEMOSTRACIÓN] Estudiante', 'email' => 'demo.student@example.test', 'role' => 'student'],
        ] as $user) {
            User::firstOrCreate(['email' => $user['email']], [
                ...$user,
                'password' => Hash::make((string) env('DEMO_SEED_PASSWORD')),
                'is_active' => true,
                'email_verified_at' => now(),
            ]);
        }
    }
}
