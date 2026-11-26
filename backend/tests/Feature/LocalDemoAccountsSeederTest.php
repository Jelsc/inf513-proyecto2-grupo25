<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\LocalDemoAccountsSeeder;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use RuntimeException;
use Tests\TestCase;

class LocalDemoAccountsSeederTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        putenv('DEMO_ACCOUNTS_ENABLED');
        unset($_ENV['DEMO_ACCOUNTS_ENABLED']);
        parent::tearDown();
    }

    public function test_opted_in_local_seed_creates_accounts_and_preserves_existing_users(): void
    {
        app()->detectEnvironment(fn () => 'local');
        putenv('DEMO_ACCOUNTS_ENABLED=1');
        $_ENV['DEMO_ACCOUNTS_ENABLED'] = '1';

        $existing = User::factory()->create([
            'email' => 'admin@test.com', 'password' => 'existing-password',
            'role' => 'student', 'is_active' => false,
        ]);
        $hash = $existing->password;

        $this->seed(LocalDemoAccountsSeeder::class);
        $this->seed(LocalDemoAccountsSeeder::class);

        $this->assertSame(4, User::count());
        $this->assertSame($hash, $existing->fresh()->password);
        $this->assertSame('student', $existing->fresh()->role);
        $this->assertFalse($existing->fresh()->is_active);
        foreach (['adminsuper@test.com' => 'administrator', 'docente@test.com' => 'teacher', 'estudiante@test.com' => 'student'] as $email => $role) {
            $user = User::where('email', $email)->firstOrFail();
            $this->assertSame($role, $user->role);
            $this->assertTrue($user->is_active);
            $this->assertTrue(Hash::check('Demo123', $user->password));
        }
    }

    public function test_all_four_fresh_accounts_can_log_in_with_their_roles(): void
    {
        app()->detectEnvironment(fn () => 'local');
        putenv('DEMO_ACCOUNTS_ENABLED=1');
        $_ENV['DEMO_ACCOUNTS_ENABLED'] = '1';
        $this->seed(LocalDemoAccountsSeeder::class);
        $this->withoutMiddleware(ValidateCsrfToken::class);

        foreach (['adminsuper@test.com' => 'administrator', 'admin@test.com' => 'administrative_staff', 'docente@test.com' => 'teacher', 'estudiante@test.com' => 'student'] as $email => $role) {
            Auth::shouldUse('web');
            $this->withHeader('Origin', 'http://localhost:8081')->postJson('/api/login', ['email' => $email, 'password' => 'Demo123'])
                ->assertOk()->assertJsonPath('data.role', $role);
            $this->postJson('/api/logout')->assertOk();
        }
    }

    public function test_seeder_rejects_missing_opt_in(): void
    {
        app()->detectEnvironment(fn () => 'local');
        putenv('DEMO_ACCOUNTS_ENABLED=0');
        $_ENV['DEMO_ACCOUNTS_ENABLED'] = '0';
        $this->expectException(RuntimeException::class);
        $this->seed(LocalDemoAccountsSeeder::class);
    }

    public function test_seeder_skips_production_even_when_enabled(): void
    {
        app()->instance('env', 'production');
        putenv('DEMO_ACCOUNTS_ENABLED=1');
        $_ENV['DEMO_ACCOUNTS_ENABLED'] = '1';
        app(LocalDemoAccountsSeeder::class)->run();
        $this->assertSame(0, User::count());
    }
}
