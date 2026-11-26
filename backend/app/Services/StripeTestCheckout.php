<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

class StripeTestCheckout
{
    private const API_VERSION = '2026-10-28.endive';

    private const SESSION_URL = 'https://api.stripe.com/v1/checkout/sessions';

    public function canCreate(): bool
    {
        return $this->canVerify() && $this->returnBase() !== null
            && $this->identifier(config('donations.stripe_test_key'), '(?:sk|rk)_test_', 255);
    }

    public function canVerify(): bool
    {
        return config('donations.test_enabled') === true
            && $this->identifier(config('donations.stripe_test_signing_secret'), 'whsec_', 255);
    }

    public function create(object $donation): array
    {
        abort_unless($this->canCreate(), 503, 'Las donaciones de prueba no están disponibles.');
        $return = $this->returnBase();
        try {
            $response = Http::asForm()->acceptJson()->withoutRedirecting()
                ->connectTimeout(2)->timeout(5)
                ->withBasicAuth(config('donations.stripe_test_key'), '')
                ->withHeaders(['Stripe-Version' => self::API_VERSION, 'Idempotency-Key' => 'p2-donation-'.$donation->id])
                ->post(self::SESSION_URL, [
                    'ui_mode' => 'hosted_page',
                    'mode' => 'payment',
                    'allowed_payment_method_types' => ['card'],
                    'adaptive_pricing' => ['enabled' => 'false'],
                    'locale' => 'es',
                    'submit_type' => 'donate',
                    'expires_at' => now()->addMinutes(35)->timestamp,
                    'line_items' => [[
                        'quantity' => 1,
                        'price_data' => [
                            'currency' => $donation->currency,
                            'unit_amount' => (int) $donation->amount_minor,
                            'product_data' => ['name' => 'Donación de prueba · Repositorio Digital'],
                        ],
                    ]],
                    'client_reference_id' => $donation->id,
                    'metadata' => ['p2_donation_id' => $donation->id],
                    'success_url' => $return.'?stripe=return',
                    'cancel_url' => $return.'?stripe=cancel',
                ]);
        } catch (ConnectionException) {
            abort(503, 'No se pudo abrir Stripe. Intente de nuevo más tarde.');
        }

        $session = $response->json();
        $id = $session['id'] ?? null;
        $url = $session['url'] ?? null;
        abort_unless($response->successful() && is_array($session) && $this->matches($session, $donation)
            && ($session['status'] ?? null) === 'open' && ($session['payment_status'] ?? null) === 'unpaid'
            && $this->hostedUrl($url, $id),
            503, 'No se pudo abrir Stripe. Intente de nuevo más tarde.');

        return ['id' => $id, 'checkout_url' => $url];
    }

    private function hostedUrl(mixed $url, string $id): bool
    {
        return is_string($url) && filter_var($url, FILTER_VALIDATE_URL)
            && in_array(explode('#', $url, 2)[0], [
                'https://checkout.stripe.com/c/pay/'.$id,
                'https://checkout.stripe.com/g/pay/'.$id,
            ], true);
    }

    public function verifiedEvent(string $body, string $header): array
    {
        abort_unless($this->canVerify(), 503, 'La confirmación de prueba no está disponible.');
        abort_if(strlen($body) > 262144 || strlen($header) > 4096, 400);
        $timestamp = null;
        $signatures = [];
        foreach (explode(',', $header) as $item) {
            [$field, $value] = array_pad(explode('=', trim($item), 2), 2, '');
            if ($field === 't') {
                abort_if($timestamp !== null || ! preg_match('/\A[0-9]{1,12}\z/', $value), 400);
                $timestamp = $value;
            } elseif ($field === 'v1' && preg_match('/\A[0-9a-f]{64}\z/', $value)) {
                $signatures[] = $value;
            }
        }
        abort_if($timestamp === null || abs(now()->timestamp - (int) $timestamp) > 300, 400);
        $expected = hash_hmac('sha256', $timestamp.'.'.$body, config('donations.stripe_test_signing_secret'));
        abort_unless(in_array(true, array_map(fn ($signature) => hash_equals($expected, $signature), $signatures), true), 400);

        $event = json_decode($body, true);
        abort_unless(is_array($event) && ($event['object'] ?? null) === 'event'
            && ($event['livemode'] ?? null) === false && ! isset($event['account']) && ! isset($event['context'])
            && $this->identifier($event['id'] ?? null, 'evt_'), 400);

        return $event;
    }

    public function matches(array $session, object $donation): bool
    {
        return ($session['object'] ?? null) === 'checkout.session'
            && ($session['livemode'] ?? null) === false && ($session['mode'] ?? null) === 'payment'
            && ($session['payment_method_types'] ?? null) === ['card']
            && ($session['amount_total'] ?? null) === (int) $donation->amount_minor
            && ($session['currency'] ?? null) === $donation->currency
            && ($session['client_reference_id'] ?? null) === $donation->id
            && ($session['metadata']['p2_donation_id'] ?? null) === $donation->id
            && $this->identifier($session['id'] ?? null, 'cs_test_');
    }

    public function validIntent(mixed $id): bool
    {
        return $this->identifier($id, 'pi_');
    }

    private function returnBase(): ?string
    {
        $origin = rtrim((string) config('publication.frontend_origin'), '/');
        if (! filter_var($origin, FILTER_VALIDATE_URL)) {
            return null;
        }
        $parts = parse_url($origin);
        if (array_diff(array_keys($parts), ['scheme', 'host', 'port']) || ! isset($parts['host'])
            || ($parts['scheme'] !== 'https' && ($parts['scheme'] !== 'http'
                || ! in_array($parts['host'], ['localhost', '127.0.0.1'], true)))) {
            return null;
        }

        return $origin.'/campana';
    }

    private function identifier(mixed $value, string $prefix, int $maximum = 128): bool
    {
        return is_string($value) && strlen($value) <= $maximum
            && preg_match('/\A'.$prefix.'[A-Za-z0-9]+\z/', $value) === 1;
    }
}
