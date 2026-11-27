<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ActionAuditService
{
    public bool $capturing = false;

    public ?string $correlation = null;

    public function record(string $action, string $type, string|int|null $id, string $outcome = 'success', array $before = [], array $after = [], User|int|null $actor = null): void
    {
        $identity = $actor instanceof User ? $actor : auth()->user();
        $actorId = is_int($actor) ? $actor : $identity?->id;
        // An ID alone cannot prove the role that authorized an operation.
        $role = $identity instanceof User && $identity->id === $actorId ? $identity->role : null;
        // Strict scalar allowlist: request bodies, names, passwords, tokens and IP never enter this ledger.
        $safe = fn (array $values) => array_filter(
            array_intersect_key($values, array_flip(['status', 'is_active', 'role', 'version', 'sort_order', 'is_visible', 'access_mode', 'current_release_id', 'metadata_revision', 'http_status'])),
            fn (mixed $value): bool => $value === null || is_scalar($value),
        );
        $goal = fn (array $values) => $type === 'donation_campaigns' && $action === 'campaign.goal_changed' && is_int($values['goal_minor'] ?? null)
            ? ['goal_minor' => $values['goal_minor']] : [];
        $entry = [
            'actor_id' => $actorId, 'actor_role' => $role === 'administrator' ? $role : null,
            'action' => mb_substr($action, 0, 160), 'target_type' => $type,
            'target_id' => $id === null ? null : (string) $id, 'outcome' => $outcome,
            'correlation_id' => $this->correlation ?? (string) Str::uuid(),
            'before' => json_encode($safe($before) + $goal($before)), 'after' => json_encode($safe($after) + $goal($after)), 'created_at' => now(),
        ];

        if (! in_array($role, [...User::MEMBER_ROLES, User::STAFF_ROLE], true)) {
            DB::table('action_audits')->insert($entry);

            return;
        }

        DB::transaction(function () use ($entry, $actorId, $role): void {
            // A stale authenticated identity cannot prove a currently privileged actor was non-privileged.
            $current = DB::table('users')->where('id', $actorId)->sharedLock()->first(['role']);
            $entry['actor_role'] = $current?->role === $role ? $role : null;
            DB::table('action_audits')->insert($entry);
        });
    }
}
