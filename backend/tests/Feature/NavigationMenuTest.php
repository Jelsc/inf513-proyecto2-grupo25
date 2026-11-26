<?php

namespace Tests\Feature;

use App\Models\NavigationItem;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class NavigationMenuTest extends TestCase
{
    use RefreshDatabase;

    public function test_navigation_menu_is_database_backed_and_filtered_for_each_role(): void
    {
        $this->getJson('/api/navigation-menu')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.route_key', 'portal');

        foreach (['teacher', 'student'] as $role) {
            $this->actingAs(User::factory()->create(['role' => $role]))
                ->getJson('/api/navigation-menu')->assertOk()->assertJsonCount(3, 'data')
                ->assertJsonFragment(['route_key' => 'catalog'])->assertJsonFragment(['route_key' => 'research-extension']);
        }

        $this->actingAs(User::factory()->create(['role' => 'administrator']))
            ->getJson('/api/navigation-menu')->assertOk()->assertJsonCount(9, 'data')
            ->assertJsonFragment(['route_key' => 'users'])->assertJsonFragment(['route_key' => 'reports']);
    }

    public function test_menu_ignores_invalid_route_keys_even_if_present_in_database(): void
    {
        NavigationItem::query()->create([
            'route_key' => 'https://attacker.example',
            'label' => '<script>alert(1)</script>',
            'roles' => ['visitor', 'administrator'],
            'sort_order' => 0,
            'is_visible' => true,
        ]);

        $this->getJson('/api/navigation-menu')->assertOk()->assertJsonCount(1, 'data')->assertJsonMissing(['route_key' => 'https://attacker.example']);
        $this->actingAs(User::factory()->create(['role' => 'administrator']))
            ->getJson('/api/navigation-menu')->assertOk()->assertJsonCount(9, 'data')->assertJsonMissing(['label' => '<script>alert(1)</script>']);
    }

    public function test_menu_configuration_does_not_grant_api_access(): void
    {
        $teacher = User::factory()->create(['role' => 'teacher']);

        $this->actingAs($teacher)->getJson('/api/navigation-menu')->assertOk();
        $this->actingAs($teacher)->getJson('/api/admin/reports')->assertForbidden();
    }

    public function test_inactive_authenticated_account_receives_only_visitor_navigation(): void
    {
        $inactiveAdmin = User::factory()->create(['role' => 'administrator', 'is_active' => false]);

        $this->actingAs($inactiveAdmin)->getJson('/api/navigation-menu')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.route_key', 'portal');
    }
}
