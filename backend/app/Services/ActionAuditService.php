<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ActionAuditService
{
    public bool $capturing = false;

    public ?string $correlation = null;

    public function record(string $action, string $type, string|int|null $id, string $outcome = 'success', array $before = [], array $after = [], ?int $actor = null): void
    {
        // Strict scalar allowlist: request bodies, names, passwords, tokens and IP never enter this ledger.
        $safe = fn (array $values) => array_intersect_key($values, array_flip(['status', 'is_active', 'role', 'version', 'sort_order', 'is_visible', 'access_mode', 'current_release_id', 'metadata_revision', 'http_status']));
        $goal = fn (array $values) => $type === 'donation_campaigns' && $action === 'campaign.goal_changed' && is_int($values['goal_minor'] ?? null)
            ? ['goal_minor' => $values['goal_minor']] : [];
        DB::table('action_audits')->insert([
            'actor_id' => $actor ?? auth()->id(), 'action' => mb_substr($action, 0, 160), 'target_type' => $type,
            'target_id' => $id === null ? null : (string) $id, 'outcome' => $outcome,
            'correlation_id' => $this->correlation ?? (string) Str::uuid(),
            'before' => json_encode($safe($before) + $goal($before)), 'after' => json_encode($safe($after) + $goal($after)), 'created_at' => now(),
        ]);
    }
}
