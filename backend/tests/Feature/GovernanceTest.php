<?php

namespace Tests\Feature;

use App\Models\NavigationItem;
use App\Models\User;
use App\Services\ActionAuditService;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class GovernanceTest extends TestCase
{
    use RefreshDatabase;

    public function test_audit_attributes_mutations_redacts_credentials_and_denies_non_admins(): void
    {
        $admin = User::factory()->create(['role' => 'administrator']);
        $this->actingAs($admin)->postJson('/api/admin/users', ['name' => 'New member', 'email' => 'new@example.test', 'role' => 'teacher', 'password' => 'Secret-Password123!'])->assertCreated();
        $audit = DB::table('action_audits')->where('target_type', 'users')->first();
        $this->assertSame($admin->id, $audit->actor_id);
        $raw = json_encode(DB::table('action_audits')->get());
        foreach (['Secret-Password123!', 'password', 'new@example.test', 'source_ip', 'remember_token'] as $secret) {
            $this->assertStringNotContainsString($secret, $raw);
        }
        $this->getJson('/api/admin/action-audits?actor_id='.$admin->id.'&per_page=1')->assertOk()->assertJsonPath('data.per_page', 1);
        $this->getJson('/api/admin/action-audits?per_page=1000')->assertUnprocessable();
        $this->actingAs(User::factory()->create(['role' => 'teacher']))->getJson('/api/admin/action-audits')->assertForbidden();
    }

    public function test_audit_failure_rolls_back_successful_domain_change(): void
    {
        $admin = User::factory()->create(['role' => 'administrator']);
        $this->mock(ActionAuditService::class, function ($mock): void {
            $mock->shouldReceive('record')->andThrow(new \RuntimeException('Audit unavailable'));
        });
        $this->actingAs($admin)->postJson('/api/admin/users', ['name' => 'Uncommitted', 'email' => 'rollback@example.test', 'role' => 'teacher', 'password' => 'Secret-Password123!'])->assertServerError();
        $this->assertDatabaseMissing('users', ['email' => 'rollback@example.test']);
    }

    public function test_audit_is_append_only_in_database(): void
    {
        app(ActionAuditService::class)->record('test', 'test', 1);
        $this->expectException(QueryException::class);
        DB::table('action_audits')->delete();
    }

    public function test_navigation_validates_labels_roles_and_keeps_configuration_reachable_without_grants(): void
    {
        $admin = User::factory()->create(['role' => 'administrator']);
        $item = NavigationItem::query()->where('route_key', 'reports')->firstOrFail();
        $payload = ['label' => 'Informes institucionales', 'sort_order' => 1, 'is_visible' => true, 'roles' => ['teacher', 'administrator']];
        $this->actingAs($admin)->patchJson('/api/admin/navigation/'.$item->id, [...$payload, 'label' => '<script>alert(1)</script>'])->assertUnprocessable();
        $this->patchJson('/api/admin/navigation/'.$item->id, [...$payload, 'label' => 'javascript:alert(1)'])->assertUnprocessable();
        $this->patchJson('/api/admin/navigation/'.$item->id, [...$payload, 'roles' => ['superuser']])->assertUnprocessable();
        $this->patchJson('/api/admin/navigation/'.$item->id, [...$payload, 'route_key' => 'https://evil.test'])->assertUnprocessable();
        $this->patchJson('/api/admin/navigation/'.$item->id, $payload)->assertOk();
        $this->getJson('/api/navigation-menu')->assertJsonPath('data.0.label', 'Informes institucionales')->assertJsonFragment(['route_key' => 'settings']);
        $teacher = User::factory()->create(['role' => 'teacher']);
        $this->actingAs($teacher)->getJson('/api/navigation-menu')->assertJsonMissing(['route_key' => 'reports']);
        $this->getJson('/api/admin/reports')->assertForbidden();
        $this->patchJson('/api/admin/navigation/'.$item->id, $payload)->assertForbidden();
        $this->actingAs($admin)->patchJson('/api/admin/navigation/'.$item->id, [...$payload, 'is_visible' => false])->assertOk();
        $this->getJson('/api/navigation-menu')->assertJsonMissing(['route_key' => 'reports'])->assertJsonFragment(['route_key' => 'settings']);
    }

    public function test_institutional_projection_is_typed_plain_public_and_versioned(): void
    {
        $public = $this->getJson('/api/institutional-settings')->assertOk()->assertJsonPath('data.values.email', '');
        $this->assertStringNotContainsString('APP_KEY', $public->getContent());
        $admin = User::factory()->create(['role' => 'administrator']);
        $this->actingAs($admin)->patchJson('/api/admin/institutional-settings', ['version' => 1, 'values' => ['name' => 'Institución de prueba', 'email' => 'contact@example.test', 'website' => 'https://example.test']])->assertOk()->assertJsonPath('data.version', 2);
        $this->patchJson('/api/admin/institutional-settings', ['version' => 1, 'values' => ['name' => 'Stale']])->assertConflict();
        foreach ([['name' => '<b>Unsafe</b>'], ['website' => 'javascript:alert(1)'], ['website' => 'https://user:credential@example.test'], ['email' => 'invalid'], ['APP_KEY' => 'secret']] as $values) {
            $this->patchJson('/api/admin/institutional-settings', ['version' => 2, 'values' => $values])->assertUnprocessable();
        }
        $this->getJson('/api/institutional-settings')->assertJsonPath('data.values.name', 'Institución de prueba');
        $this->assertDatabaseHas('action_audits', ['target_type' => 'institutional_settings', 'actor_id' => $admin->id]);
        $this->actingAs(User::factory()->create())->patchJson('/api/admin/institutional-settings', ['version' => 2, 'values' => ['name' => 'Denied']])->assertForbidden();
    }
}
