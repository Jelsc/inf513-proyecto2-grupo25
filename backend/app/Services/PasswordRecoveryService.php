<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class PasswordRecoveryService
{
    public function request(string $email): void
    {
        try {
            Password::sendResetLink(['email' => $email, 'is_active' => true]);
        } catch (\Throwable $exception) {
            report($exception);
            // Transport failures must not turn the acknowledgement into an account oracle.
        }
    }

    public function reset(array $credentials): bool
    {
        $status = DB::transaction(function () use ($credentials) {
            DB::table(config('auth.passwords.users.table'))->where('email', $credentials['email'])->lockForUpdate()->first();

            return Password::reset([...$credentials, 'is_active' => true], function (User $user, string $password): void {
                DB::transaction(function () use ($user, $password): void {
                    $user->forceFill(['password' => $password, 'remember_token' => Str::random(60)])->save();
                    // The application uses database sessions; remember cookies are also revoked.
                    DB::table('sessions')->where('user_id', $user->id)->delete();
                    if (Schema::hasTable('personal_access_tokens')) {
                        DB::table('personal_access_tokens')->where('tokenable_type', User::class)->where('tokenable_id', $user->id)->delete();
                    }
                });
                event(new PasswordReset($user));
            });
        });

        return $status === Password::PasswordReset;
    }
}
