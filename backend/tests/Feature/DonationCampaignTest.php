<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class DonationCampaignTest extends TestCase
{
    use RefreshDatabase;

    private const ADMIN = '/api/admin/donation-campaign';

    private const PUBLIC = '/api/portal/donation-campaign';

    private const WEBHOOK = '/api/webhooks/stripe-donations';

    private const STRIPE = 'https://api.stripe.com/v1/checkout/sessions';

    private const SIGNING = 'whsec_FixtureOnly';

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        config(['donations.test_enabled' => false, 'donations.stripe_test_key' => null, 'donations.stripe_test_signing_secret' => null]);
    }

    public function test_only_master_can_manage_the_campaign_and_review_the_original_goal_evidence(): void
    {
        $this->getJson(self::PUBLIC)->assertOk()->assertExactJson(['data' => null]);
        $this->getJson(self::ADMIN)->assertUnauthorized();
        $this->patchJson(self::ADMIN, $this->draft())->assertUnauthorized();
        $this->getJson(self::ADMIN.'/goal-history')->assertUnauthorized();
        foreach (['teacher', 'student', 'administrative_staff'] as $role) {
            $this->actingAs(User::factory()->create(['role' => $role]))->getJson(self::ADMIN)->assertForbidden();
            $this->patchJson(self::ADMIN, $this->draft())->assertForbidden();
            $this->postJson(self::ADMIN.'/publish', ['version' => 1])->assertForbidden();
            $this->postJson(self::ADMIN.'/close', ['version' => 1])->assertForbidden();
            $this->getJson(self::ADMIN.'/goal-history')->assertForbidden();
            $this->getJson(self::PUBLIC)->assertOk();
        }

        $master = User::factory()->create(['role' => 'administrator']);
        $this->actingAs($master)->postJson(self::ADMIN.'/publish', ['version' => 1])->assertConflict();
        $this->patchJson(self::ADMIN, $this->draft() + ['stripe_test_key' => 'discard'])->assertUnprocessable();
        $this->patchJson(self::ADMIN, $this->draft())->assertOk()->assertJsonPath('data.version', 2);
        $this->getJson(self::PUBLIC)->assertExactJson(['data' => null]);
        $this->postJson(self::ADMIN.'/publish', ['version' => 2])->assertOk()->assertJsonPath('data.status', 'published');
        $this->patchJson(self::ADMIN, ['version' => 2, 'goal_minor' => 40000])->assertConflict();
        $this->patchJson(self::ADMIN, ['version' => 3, 'goal_minor' => 40000, 'purpose' => 'Rewrite'])->assertUnprocessable();
        $this->patchJson(self::ADMIN, ['version' => 3, 'goal_minor' => 40000])->assertOk()->assertJsonPath('data.version', 4);
        $this->patchJson(self::ADMIN, ['version' => 4, 'goal_minor' => 40000])->assertOk()->assertJsonPath('data.version', 4);
        $evidence = DB::table('action_audits')->where('action', 'campaign.goal_changed')->sole();
        $this->assertSame($master->id, $evidence->actor_id);
        $this->assertSame(['goal_minor' => 30000], json_decode($evidence->before, true));
        $this->assertSame(['goal_minor' => 40000], json_decode($evidence->after, true));
        $master->update(['name' => 'Current campaign operator']);
        $this->getJson(self::ADMIN.'/goal-history')->assertOk()->assertJsonCount(1, 'data.entries')
            ->assertJsonPath('data.entries.0.actor_id', $master->id)
            ->assertJsonPath('data.entries.0.actor_current_name', 'Current campaign operator')
            ->assertJsonPath('data.entries.0.old_goal_minor', 30000)
            ->assertJsonPath('data.entries.0.new_goal_minor', 40000)
            ->assertJsonMissingPath('data.entries.0.before');
        $this->getJson(self::PUBLIC)->assertJsonPath('data.goal_minor', 40000)->assertJsonPath('data.confirmed_minor', 0)
            ->assertJsonPath('data.checkout_available', false)->assertJsonMissingPath('data.version');
        $this->postJson(self::ADMIN.'/close', ['version' => 4])->assertOk()->assertJsonPath('data.status', 'closed');
        $this->patchJson(self::ADMIN, ['version' => 5, 'goal_minor' => 60000])->assertConflict();
        $this->postJson(self::ADMIN.'/publish', ['version' => 5])->assertConflict();
        $this->getJson(self::PUBLIC)->assertOk()->assertJsonPath('data.status', 'closed');
    }

    public function test_master_can_edit_and_inactive_master_cannot_manage(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'administrator']))->getJson(self::ADMIN)->assertOk();
        $this->patchJson(self::ADMIN, $this->draft())->assertOk();
        $this->postJson(self::ADMIN.'/publish', ['version' => 2])->assertOk();
        $this->patchJson(self::ADMIN, ['version' => 3, 'goal_minor' => 50000])->assertOk();
        $this->getJson(self::ADMIN.'/goal-history')->assertOk()->assertJsonPath('data.entries.0.new_goal_minor', 50000);
        $this->postJson(self::ADMIN.'/close', ['version' => 4])->assertOk();
        $this->actingAs(User::factory()->create(['role' => 'administrator', 'is_active' => false]))
            ->getJson(self::ADMIN)->assertUnauthorized();
        $this->postJson(self::ADMIN.'/close', ['version' => 5])->assertUnauthorized();
    }

    public function test_checkout_is_public_and_uses_only_server_controlled_test_checkout(): void
    {
        $this->enableStripe();
        $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 1050])->assertConflict();
        $this->publish();
        $this->travel(1)->minutes();
        foreach ([0, 99, 50001, 10.5, '1050'] as $amount) {
            $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => $amount])->assertUnprocessable();
        }
        $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 1050])->assertTooManyRequests();
        $this->travel(1)->minutes();
        $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 1050, 'currency' => 'bob'])->assertUnprocessable();
        $this->assertDatabaseCount('campaign_donations', 0);
        $this->travel(1)->minutes();
        $this->fakeStripe();
        $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 1050])->assertCreated()
            ->assertExactJson(['checkout_url' => 'https://checkout.stripe.com/c/pay/cs_test_Fixture1#fixture']);
        $this->actingAs(User::factory()->create(['role' => 'student']))->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 1050])->assertCreated();
        Http::assertSent(function (Request $request): bool {
            $row = DB::table('campaign_donations')->where('id', $request['client_reference_id'])->first();

            return $row !== null && (int) $row->amount_minor === 1050 && $request->url() === self::STRIPE
                && $request['success_url'] === 'http://localhost:8081/campana?stripe=return'
                && $request['cancel_url'] === 'http://localhost:8081/campana?stripe=cancel'
                && $request['allowed_payment_method_types'] === ['card']
                && ! array_key_exists('payment_method_types', $request->data()) && $request['mode'] === 'payment'
                && $request['ui_mode'] === 'hosted_page' && $request['adaptive_pricing']['enabled'] === 'false'
                && $request['line_items'][0]['price_data']['currency'] === 'usd'
                && (int) $request['line_items'][0]['price_data']['unit_amount'] === 1050
                && ! isset($request['customer_email']) && $request->hasHeader('Idempotency-Key', 'p2-donation-'.$row->id);
        });
        $this->getJson(self::PUBLIC.'?stripe=return')->assertJsonPath('data.confirmed_minor', 0)
            ->assertJsonMissingPath('data.stripe_session_id');
        $this->assertDatabaseCount('campaign_donations', 2);
    }

    public function test_checkout_accepts_the_additional_stripe_hosted_path(): void
    {
        $this->enableStripe();
        $this->publish();
        $url = 'https://checkout.stripe.com/g/pay/cs_test_Fixture1#fixture';
        $this->fakeStripe(['url' => $url]);

        $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 5000])
            ->assertCreated()->assertExactJson(['checkout_url' => $url]);
        $this->assertDatabaseHas('campaign_donations', [
            'amount_minor' => 5000,
            'stripe_session_id' => 'cs_test_Fixture1',
            'confirmed_at' => null,
        ]);
    }

    public function test_checkout_rejects_hosted_urls_outside_the_exact_session_paths(): void
    {
        $this->enableStripe();
        $this->publish();

        foreach ([
            'https://checkout.stripe.com.example.test/g/pay/cs_test_Fixture1',
            'https://checkout.stripe.com/g/pay/cs_test_Fixture2',
            'https://checkout.stripe.com/x/pay/cs_test_Fixture1',
            'https://checkout.stripe.com/g/pay/../pay/cs_test_Fixture1',
            'https://checkout.stripe.com/g/pay/cs_test_Fixture1%2F',
            'http://checkout.stripe.com/g/pay/cs_test_Fixture1',
            'https://user@checkout.stripe.com/g/pay/cs_test_Fixture1',
            'https://checkout.stripe.com:443/g/pay/cs_test_Fixture1',
            'https://checkout.stripe.com/g/pay/cs_test_Fixture1?next=example',
        ] as $url) {
            $this->travel(1)->minutes();
            $this->fakeStripe(['url' => $url]);
            $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 5000])
                ->assertServiceUnavailable()->assertJsonMissingPath('checkout_url');
        }

        $this->assertDatabaseMissing('campaign_donations', ['stripe_session_id' => 'cs_test_Fixture1']);
    }

    public function test_config_and_provider_failures_return_no_link_or_confirmation(): void
    {
        $this->publish();
        $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 100])->assertServiceUnavailable();
        $this->enableStripe();
        config(['donations.stripe_test_key' => 'sk_live_NotARealKey']);
        $this->getJson(self::PUBLIC)->assertJsonPath('data.checkout_available', false);
        $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 100])->assertServiceUnavailable();
        config(['donations.stripe_test_key' => 'sk_test_FixtureOnly', 'publication.frontend_origin' => 'https://example.test/path']);
        $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 100])->assertServiceUnavailable();
        $this->assertDatabaseCount('campaign_donations', 0);
        $this->enableStripe();
        $this->fakeStripe(['livemode' => true]);
        $result = $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 100])->assertServiceUnavailable();
        $result->assertJsonMissingPath('checkout_url');
        $this->assertStringNotContainsString('sk_test_', $result->getContent());
        $this->assertDatabaseHas('campaign_donations', ['amount_minor' => 100, 'stripe_session_id' => null, 'confirmed_at' => null]);
    }

    public function test_signed_payment_checks_associations_and_duplicate_delivery_after_close(): void
    {
        $this->enableStripe();
        $this->publish();
        $this->fakeStripe();
        $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 2545])->assertCreated();
        $first = DB::table('campaign_donations')->where('amount_minor', 2545)->sole();
        $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 100])->assertCreated();
        $second = DB::table('campaign_donations')->where('amount_minor', 100)->sole();
        $event = $this->event($first);
        $this->postJson(self::WEBHOOK, $event)->assertBadRequest();
        $this->signed($event, now()->timestamp - 301)->assertBadRequest();
        $this->signed($event, now()->timestamp + 301)->assertBadRequest();
        $this->signed(array_replace($event, ['livemode' => true]))->assertBadRequest();
        foreach ([
            'amount_total' => 2546, 'currency' => 'bob', 'mode' => 'subscription', 'livemode' => true,
            'payment_method_types' => ['card', 'sepa_debit'], 'payment_status' => 'unpaid',
            'id' => $second->stripe_session_id, 'client_reference_id' => $second->id, 'payment_intent' => 'missing',
        ] as $field => $bad) {
            $this->signed($this->event($first, [$field => $bad]))->assertBadRequest();
        }
        $this->getJson(self::PUBLIC)->assertJsonPath('data.confirmed_minor', 0);
        $this->actingAs(User::factory()->create(['role' => 'administrator']))
            ->postJson(self::ADMIN.'/close', ['version' => 3])->assertOk();
        $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 100])->assertConflict();

        $this->signed($event)->assertNoContent();
        $this->signed($event)->assertNoContent();
        $this->signed(array_replace($event, ['id' => 'evt_RedeliveredAsAnotherEvent']))->assertNoContent();
        $this->signed($this->event($first, ['payment_intent' => 'pi_Different']))->assertConflict();
        $this->signed(array_replace($this->event($second), ['id' => 'evt_Different']))->assertConflict();
        $this->signed($this->event($second, ['payment_intent' => 'pi_Second']))->assertConflict();
        $this->signed(array_replace($event, ['type' => 'charge.refunded']))->assertNoContent();
        $this->getJson(self::PUBLIC)->assertJsonPath('data.status', 'closed')->assertJsonPath('data.confirmed_minor', 2545);
        $this->assertDatabaseHas('campaign_donations', ['id' => $first->id, 'stripe_payment_intent_id' => 'pi_FixtureIntent', 'stripe_confirmation_event_id' => 'evt_FixtureEvent']);
        $this->assertDatabaseHas('campaign_donations', ['id' => $second->id, 'confirmed_at' => null]);
        Http::assertSentCount(2);
    }

    public function test_checkout_in_flight_when_closed_is_not_returned_and_recovered_campaign_is_read_only(): void
    {
        $this->enableStripe();
        $this->publish();
        $this->fakeStripe(beforeResponse: function (): void {
            $this->assertSame(1, DB::transactionLevel(), 'Checkout must not hold an application-write transaction during the HTTP request.');
            DB::table('donation_campaigns')->where('id', 1)->update(['status' => 'closed']);
        });
        $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 100])->assertConflict()->assertJsonMissingPath('checkout_url');
        $first = DB::table('campaign_donations')->sole();
        $this->assertSame('cs_test_Fixture1', $first->stripe_session_id);
        DB::table('donation_campaigns')->where('id', 1)->update(['status' => 'published', 'recovery_read_only' => true]);
        $this->getJson(self::PUBLIC)->assertJsonPath('data.checkout_available', false);
        $this->postJson(self::PUBLIC.'/checkout', ['amount_minor' => 100])->assertConflict();
        $this->signed($this->event($first))->assertConflict();
        $this->actingAs(User::factory()->create(['role' => 'administrator']))
            ->patchJson(self::ADMIN, ['version' => 3, 'goal_minor' => 40000])->assertConflict();
        $this->getJson(self::PUBLIC)->assertJsonPath('data.confirmed_minor', 0);
        Http::assertSentCount(1);
    }

    private function enableStripe(): void
    {
        config([
            'donations.test_enabled' => true, 'donations.stripe_test_key' => 'sk_test_FixtureOnly',
            'donations.stripe_test_signing_secret' => self::SIGNING, 'publication.frontend_origin' => 'http://localhost:8081',
        ]);
    }

    private function publish(): void
    {
        DB::table('donation_campaigns')->where('id', 1)->update(['status' => 'published', 'goal_minor' => 30000, 'purpose' => 'Preservar los trabajos de grado.', 'version' => 3]);
    }

    private function draft(): array
    {
        return ['version' => 1, 'goal_minor' => 30000, 'purpose' => 'Preservar los trabajos de grado.'];
    }

    private function fakeStripe(array $override = [], ?callable $beforeResponse = null): void
    {
        $count = 0;
        Http::fake([self::STRIPE => function (Request $request) use ($override, $beforeResponse, &$count) {
            $beforeResponse && $beforeResponse();
            $id = 'cs_test_Fixture'.++$count;

            return Http::response(array_replace([
                'id' => $id, 'url' => 'https://checkout.stripe.com/c/pay/'.$id.'#fixture',
                'object' => 'checkout.session', 'livemode' => false, 'payment_method_types' => ['card'], 'mode' => 'payment',
                'currency' => 'usd', 'amount_total' => (int) $request['line_items'][0]['price_data']['unit_amount'],
                'client_reference_id' => $request['client_reference_id'], 'metadata' => $request['metadata'],
                'status' => 'open', 'payment_status' => 'unpaid',
            ], $override));
        }]);
    }

    private function event(object $row, array $override = []): array
    {
        return ['id' => 'evt_FixtureEvent', 'object' => 'event', 'livemode' => false, 'type' => 'checkout.session.completed', 'data' => ['object' => array_replace([
            'id' => $row->stripe_session_id, 'object' => 'checkout.session', 'livemode' => false, 'mode' => 'payment',
            'currency' => $row->currency, 'amount_total' => (int) $row->amount_minor, 'payment_method_types' => ['card'],
            'client_reference_id' => $row->id, 'metadata' => ['p2_donation_id' => $row->id],
            'status' => 'complete', 'payment_status' => 'paid', 'payment_intent' => 'pi_FixtureIntent',
        ], $override)]];
    }

    private function signed(array $event, ?int $timestamp = null)
    {
        $body = json_encode($event, JSON_THROW_ON_ERROR);
        $timestamp ??= now()->timestamp;
        $signature = hash_hmac('sha256', $timestamp.'.'.$body, self::SIGNING);

        return $this->call('POST', self::WEBHOOK, [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_STRIPE_SIGNATURE' => 't='.$timestamp.',v1='.str_repeat('0', 64).',v1='.$signature,
        ], $body);
    }
}
