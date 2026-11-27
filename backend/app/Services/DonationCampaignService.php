<?php

namespace App\Services;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class DonationCampaignService
{
    public const MINIMUM = 100;

    public const MAXIMUM = 50000;

    public const GOAL_MAXIMUM = 100000000;

    private const ATTEMPT_LIMIT = 250;

    private const CAMPAIGN = 1;

    private const GOAL_ACTION = 'campaign.goal_changed';

    public function __construct(private readonly StripeTestCheckout $stripe, private readonly ActionAuditService $audit) {}

    public function view(bool $administrative = false): ?array
    {
        $campaign = $this->campaign();
        if (! $administrative && $campaign->status === 'draft') {
            return null;
        }

        $data = [
            'status' => $campaign->status, 'purpose' => $campaign->purpose,
            'goal_minor' => $campaign->goal_minor === null ? null : (int) $campaign->goal_minor,
            'currency' => $campaign->currency,
            'confirmed_minor' => (int) $this->donations()->whereNotNull('confirmed_at')->sum('amount_minor'),
            'checkout_available' => $this->canStart($campaign),
            'min_minor' => self::MINIMUM, 'max_minor' => self::MAXIMUM,
        ];

        if ($administrative) {
            $data['version'] = (int) $campaign->version;
            $data['read_only'] = (bool) $campaign->recovery_read_only;
        }

        return $data;
    }

    public function history(): array
    {
        $page = DB::table('action_audits')->leftJoin('users', 'users.id', '=', 'action_audits.actor_id')
            ->where('action', self::GOAL_ACTION)->where('target_type', 'donation_campaigns')
            ->where('target_id', (string) self::CAMPAIGN)->where('outcome', 'success')
            ->orderByDesc('action_audits.id')
            ->simplePaginate(20, ['action_audits.id', 'actor_id', 'before', 'after', 'action_audits.created_at', 'users.name as actor_current_name'])
            ->through(fn (object $entry): array => [
                'id' => (int) $entry->id, 'actor_id' => $entry->actor_id === null ? null : (int) $entry->actor_id,
                'actor_current_name' => $entry->actor_current_name,
                'created_at' => Carbon::parse($entry->created_at)->toISOString(),
                'old_goal_minor' => json_decode($entry->before, true)['goal_minor'] ?? null,
                'new_goal_minor' => json_decode($entry->after, true)['goal_minor'] ?? null,
            ]);

        return ['entries' => $page->items(), 'page' => $page->currentPage(), 'has_more' => $page->hasMorePages()];
    }

    public function update(array $changes, int $actor): array
    {
        return DB::transaction(function () use ($changes, $actor): array {
            $this->lockWrites();
            $campaign = $this->editable($changes['version']);
            if ($campaign->status === 'draft') {
                abort_unless(isset($changes['purpose']), 422, 'Indique el propósito de la campaña.');
            } else {
                abort_if(array_key_exists('purpose', $changes), 422, 'El propósito no se puede cambiar después de publicar.');
            }
            $goal = $changes['goal_minor'];
            $purpose = $changes['purpose'] ?? $campaign->purpose;
            if ((int) $campaign->goal_minor !== $goal || $campaign->purpose !== $purpose) {
                $this->campaignQuery()->update(['goal_minor' => $goal, 'purpose' => $purpose, 'version' => $campaign->version + 1]);
                if ($campaign->status === 'published') {
                    $this->audit->record(self::GOAL_ACTION, 'donation_campaigns', self::CAMPAIGN,
                        before: ['goal_minor' => (int) $campaign->goal_minor], after: ['goal_minor' => $goal], actor: $actor);
                }
            }

            return $this->view(true);
        });
    }

    public function transition(string $action, int $version, int $actor): array
    {
        return DB::transaction(function () use ($action, $version, $actor): array {
            $this->lockWrites();
            $campaign = $this->editable($version);
            if ($action === 'publish') {
                abort_unless($campaign->status === 'draft' && $campaign->purpose !== null && $campaign->goal_minor !== null, 409, 'Guarde el propósito y la meta antes de publicar.');
                $next = 'published';
            } else {
                abort_unless($campaign->status === 'published', 409, 'Solo se puede cerrar una campaña publicada.');
                $next = 'closed';
            }
            $this->campaignQuery()->update(['status' => $next, 'version' => $campaign->version + 1]);
            $this->audit->record('campaign.'.$action, 'donation_campaigns', self::CAMPAIGN,
                before: ['status' => $campaign->status], after: ['status' => $next], actor: $actor);

            return $this->view(true);
        });
    }

    public function start(int $amount): string
    {
        $donation = DB::transaction(function () use ($amount): object {
            $this->lockWrites();
            $campaign = $this->campaign();
            abort_unless($campaign->status === 'published' && ! $campaign->recovery_read_only, 409, 'La campaña no acepta donaciones.');
            abort_unless($this->canStart($campaign), 503, 'Las donaciones de prueba no están disponibles.');
            $row = [
                'id' => (string) Str::uuid(), 'campaign_id' => self::CAMPAIGN, 'amount_minor' => $amount,
                'currency' => $campaign->currency, 'created_at' => now(),
            ];
            $this->donations()->insert($row);

            return (object) $row;
        });

        // Never hold the repository-wide write mutex during a remote call.
        $session = $this->stripe->create($donation);
        $mayRedirect = DB::transaction(function () use ($session, $donation): bool {
            $this->lockWrites();
            $campaign = $this->campaign();
            abort_if($campaign->recovery_read_only, 409, 'La campaña no acepta donaciones.');
            abort_if($this->donations()->where('stripe_session_id', $session['id'])->exists(), 503, 'No se pudo abrir Stripe.');
            $this->donations()->where('id', $donation->id)->update(['stripe_session_id' => $session['id']]);

            return $campaign->status === 'published' && $this->stripe->canCreate();
        });
        abort_unless($mayRedirect, 409, 'La campaña ya no acepta donaciones.');

        return $session['checkout_url'];
    }

    public function confirm(string $body, string $signature): void
    {
        $event = $this->stripe->verifiedEvent($body, $signature);
        if (($event['type'] ?? null) !== 'checkout.session.completed') {
            return;
        }
        $session = $event['data']['object'] ?? null;
        abort_unless(is_array($session), 400);
        $id = $session['metadata']['p2_donation_id'] ?? null;
        if (! is_string($id) || ! Str::isUuid($id)) {
            return;
        }
        $intent = $session['payment_intent'] ?? null;
        abort_unless(($session['status'] ?? null) === 'complete' && ($session['payment_status'] ?? null) === 'paid'
            && $this->stripe->validIntent($intent), 400);

        DB::transaction(function () use ($id, $intent, $session, $event): void {
            $this->lockWrites();
            abort_if($this->campaign()->recovery_read_only, 409);
            $donation = $this->donations()->where('id', $id)->first();
            if (! $donation) {
                return;
            }
            abort_unless($this->stripe->matches($session, $donation), 400);
            // If linking is still in flight, Stripe can retry this signed delivery.
            abort_if($donation->stripe_session_id === null, 503);
            abort_unless($donation->stripe_session_id === $session['id'], 400);

            if ($donation->confirmed_at !== null) {
                abort_unless($donation->stripe_payment_intent_id === $intent, 409);

                return;
            }
            abort_if($this->donations()->where(fn (Builder $query) => $query
                ->where('stripe_payment_intent_id', $intent)->orWhere('stripe_confirmation_event_id', $event['id']))->exists(), 409);
            $this->donations()->where('id', $id)->update([
                'stripe_payment_intent_id' => $intent, 'stripe_confirmation_event_id' => $event['id'], 'confirmed_at' => now(),
            ]);
        });
    }

    private function canStart(object $campaign): bool
    {
        return $campaign->status === 'published' && ! $campaign->recovery_read_only
            && $this->stripe->canCreate() && $this->donations()->count() < self::ATTEMPT_LIMIT;
    }

    private function editable(int $version): object
    {
        $campaign = $this->campaign();
        abort_if($campaign->recovery_read_only || $campaign->status === 'closed', 409, 'La campaña es de solo lectura.');
        abort_unless((int) $campaign->version === $version, 409, 'La campaña cambió. Actualice la página antes de continuar.');

        return $campaign;
    }

    private function campaign(): object
    {
        return $this->campaignQuery()->firstOrFail();
    }

    private function campaignQuery(): Builder
    {
        return DB::table('donation_campaigns')->where('id', self::CAMPAIGN);
    }

    private function donations(): Builder
    {
        return DB::table('campaign_donations')->where('campaign_id', self::CAMPAIGN);
    }

    private function lockWrites(): void
    {
        DB::table('operation_locks')->where('name', 'application-writes')->lockForUpdate()->firstOrFail();
    }
}
