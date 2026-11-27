<?php

namespace App\Services;

use App\Models\NavigationItem;
use App\Models\User;

class NavigationMenuService
{
    public const ROUTES = ['portal', 'news-admin', 'catalog', 'research-extension', 'users', 'reports', 'audit', 'backups', 'settings'];

    private const STAFF_ROUTES = ['portal', 'news-admin', 'catalog', 'research-extension', 'users', 'reports', 'audit'];

    public function forRole(?User $user): array
    {
        $role = $user !== null && $user->is_active ? $user->role : 'visitor';

        $staff = $role === User::STAFF_ROLE;
        $profile = $staff ? 'administrator' : $role;
        $items = NavigationItem::query()
            ->where('is_visible', true)
            ->whereIn('route_key', $staff ? self::STAFF_ROUTES : array_diff(self::ROUTES, ['settings']))
            ->orderBy('sort_order')
            ->get()
            ->filter(fn (NavigationItem $item): bool => in_array($profile, $item->roles ?? [], true))
            ->filter(fn (NavigationItem $item): bool => $item->route_key === 'portal' || $profile === 'administrator'
                || (in_array($role, User::MEMBER_ROLES, true) && in_array($item->route_key, ['catalog', 'research-extension'], true)))
            ->filter(fn (NavigationItem $item): bool => preg_match('/^[\pL\pN .,:()–—\-]+$/u', $item->label) === 1)
            ->filter(fn (NavigationItem $item): bool => preg_match('/(?:javascript|vbscript|data)\s*:/i', $item->label) !== 1)
            ->map(fn (NavigationItem $item): array => [
                'route_key' => $item->route_key,
                'label' => $item->label,
                'sort_order' => $item->sort_order,
            ])
            ->values()
            ->all();
        if ($role === 'administrator') {
            $items[] = ['route_key' => 'settings', 'label' => 'Configuración', 'sort_order' => 1000];
        }

        return $items;
    }
}
