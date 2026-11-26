<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Tests\TestCase;

class PasswordRecoveryTest extends TestCase
{
    use RefreshDatabase;

    public function test_request_is_uniform_for_missing_inactive_and_throttled_accounts(): void
    {
        Notification::fake();
        $active = User::factory()->create();
        $inactive = User::factory()->create(['is_active' => false]);
        $expected = $this->postJson('/api/forgot-password', ['email' => $active->email])->assertOk()->json();
        foreach ([$inactive->email, 'absent@example.test', $active->email] as $email) {
            $this->assertSame($expected, $this->postJson('/api/forgot-password', ['email' => $email])->assertOk()->json());
        }
        Notification::assertSentToTimes($active, ResetPassword::class, 1);
        Notification::assertNotSentTo($inactive, ResetPassword::class);
    }

    public function test_reset_is_strong_single_use_and_revokes_database_sessions_and_remember_token(): void
    {
        Notification::fake();
        $user = User::factory()->create(['remember_token' => 'old-remember']);
        $token = Password::createToken($user);
        $this->assertNotSame($token, DB::table('password_reset_tokens')->value('token'));
        DB::table('sessions')->insert(['id' => 'old-session', 'user_id' => $user->id, 'payload' => '', 'last_activity' => time()]);
        $payload = ['email' => $user->email, 'token' => $token, 'password' => 'Strong-Password123!', 'password_confirmation' => 'Strong-Password123!'];
        $this->postJson('/api/reset-password', [...$payload, 'password_confirmation' => 'different'])->assertUnprocessable();
        $this->postJson('/api/reset-password', [...$payload, 'password' => 'weak', 'password_confirmation' => 'weak'])->assertUnprocessable();
        $this->postJson('/api/reset-password', $payload)->assertOk();
        $this->assertTrue(Hash::check($payload['password'], $user->refresh()->password));
        $this->assertNotSame('old-remember', $user->remember_token);
        $this->assertDatabaseMissing('sessions', ['id' => 'old-session']);
        $this->postJson('/api/reset-password', $payload)->assertUnprocessable();
    }

    public function test_expired_token_and_inactive_user_cannot_reset(): void
    {
        Notification::fake();
        $user = User::factory()->create();
        $payload = ['email' => $user->email, 'token' => Password::createToken($user), 'password' => 'Strong-Password123!', 'password_confirmation' => 'Strong-Password123!'];
        $this->travel(61)->minutes();
        $this->postJson('/api/reset-password', $payload)->assertUnprocessable();
        $this->travelBack();
        $payload['token'] = Password::createToken($user);
        $user->update(['is_active' => false]);
        $this->postJson('/api/reset-password', $payload)->assertUnprocessable();
    }

    public function test_reset_url_uses_configured_origin_and_requests_are_rate_limited(): void
    {
        config(['publication.frontend_origin' => 'https://trusted.example.test']);
        $user = User::factory()->create();
        $mail = (new ResetPassword('sample-token'))->toMail($user);
        $this->assertStringStartsWith('https://trusted.example.test/reset-password?', $mail->actionUrl);
        Notification::fake();
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/forgot-password', ['email' => 'absent@example.test'])->assertOk();
        }
        $this->postJson('/api/forgot-password', ['email' => 'absent@example.test'])->assertTooManyRequests();
    }
}
