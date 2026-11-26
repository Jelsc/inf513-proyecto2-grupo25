<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthenticationAndUserManagementTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(ValidateCsrfToken::class);
    }

    public function test_active_user_can_log_in_get_identity_and_log_out(): void
    {
        $this->withHeader('Origin', 'http://localhost:8081')->getJson('/api/user')->assertUnauthorized();
        $user = User::factory()->create(['email' => 'docente@example.test', 'password' => 'correct-password', 'role' => 'teacher']);

        $this->withHeader('Origin', 'http://localhost:8081')->postJson('/api/login', ['email' => $user->email, 'password' => 'correct-password'])
            ->assertOk()->assertJsonPath('data.role', 'teacher');
        $this->withHeader('Origin', 'http://localhost:8081')->getJson('/api/user')->assertOk()->assertJsonPath('data.email', $user->email);
        $this->withHeader('Origin', 'http://localhost:8081')->postJson('/api/logout')->assertOk();
    }

    public function test_wrong_password_and_inactive_account_cannot_log_in(): void
    {
        $user = User::factory()->create(['password' => 'correct-password']);
        $this->withHeader('Origin', 'http://localhost:8081')->postJson('/api/login', ['email' => $user->email, 'password' => 'wrong-password'])->assertUnprocessable();
        $user->update(['is_active' => false]);
        $this->withHeader('Origin', 'http://localhost:8081')->postJson('/api/login', ['email' => $user->email, 'password' => 'correct-password'])->assertUnprocessable();
        $this->withHeader('Origin', 'http://localhost:8081')->actingAs($user)->getJson('/api/user')->assertUnauthorized();
    }

    public function test_only_administrator_can_manage_accounts_and_admin_cannot_be_created_via_api(): void
    {
        $teacher = User::factory()->create(['role' => 'teacher']);
        $this->actingAs($teacher)->getJson('/api/admin/users')->assertForbidden();
        $this->postJson('/api/admin/users', [
            'name' => 'Sin permiso', 'email' => 'no-permiso@example.test',
            'password' => 'una-clave-segura-123', 'role' => 'student',
        ])->assertForbidden();

        $admin = User::factory()->create(['role' => 'administrator']);
        $created = $this->actingAs($admin)->postJson('/api/admin/users', [
            'name' => 'Nueva estudiante', 'email' => 'estudiante@example.test',
            'password' => 'una-clave-segura-123', 'role' => 'student',
        ])->assertCreated()->assertJsonPath('data.role', 'student')->assertJsonMissingPath('data.password');
        $userId = $created->json('data.id');
        $this->patchJson('/api/admin/users/'.$userId, ['is_active' => false])->assertOk()->assertJsonPath('data.is_active', false);
        $this->putJson('/api/admin/users/'.$userId, ['role' => 'teacher'])->assertOk()->assertJsonPath('data.role', 'teacher');
        $this->postJson('/api/admin/users', [
            'name' => 'Escalation', 'email' => 'admin2@example.test',
            'password' => 'una-clave-segura-123', 'role' => 'administrator',
        ])->assertUnprocessable();
    }
}
