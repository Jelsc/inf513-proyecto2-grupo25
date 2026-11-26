<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class UserAccountService
{
    public const CREATABLE_ROLES = [...User::MEMBER_ROLES, User::STAFF_ROLE];

    public function list(User $actor): Collection
    {
        abort_unless($actor->canReviewSubmissions(), 403);

        return User::query()->when(! $actor->isAdministrator(), fn ($query) => $query->whereIn('role', User::MEMBER_ROLES))
            ->orderBy('name')->get(['id', 'name', 'email', 'role', 'is_active', 'created_at']);
    }

    public function create(User $actor, array $attributes): User
    {
        return DB::transaction(function () use ($actor, $attributes): User {
            $currentActor = User::query()->lockForUpdate()->findOrFail($actor->id);
            $this->assertRole($currentActor, $attributes['role']);

            $attributes['password'] = Hash::make($attributes['password']);

            return User::create($attributes)->refresh();
        });
    }

    public function update(User $actor, User $user, array $attributes): User
    {
        return DB::transaction(function () use ($actor, $user, $attributes): User {
            $locked = User::query()->whereKey([$actor->id, $user->id])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $currentActor = $locked->get($actor->id);
            $target = $locked->get($user->id);
            abort_unless($currentActor && $target, 404);
            $this->assertTarget($currentActor, $target, $attributes['role'] ?? null);
            $this->assertCredentialChange($currentActor, $attributes);

            if (isset($attributes['password'])) {
                $attributes['password'] = Hash::make($attributes['password']);
            }
            $target->update($attributes);

            return $target->refresh();
        });
    }

    public function assertRole(User $actor, string $role): void
    {
        $roles = $actor->isAdministrator() ? self::CREATABLE_ROLES : User::MEMBER_ROLES;
        abort_unless($actor->canReviewSubmissions() && in_array($role, $roles, true), 403, 'No tenés permiso para administrar ese perfil.');
    }

    public function assertTarget(User $actor, User $target, ?string $requestedRole = null): void
    {
        abort_if($actor->id === $target->id || $target->isAdministrator(), 403, 'Esta cuenta no se puede modificar desde el directorio.');
        $this->assertRole($actor, $target->role);
        if ($requestedRole !== null) {
            $this->assertRole($actor, $requestedRole);
            abort_if($target->isAdministrativeStaff() !== ($requestedRole === User::STAFF_ROLE), 403, 'Las cuentas de personal administrativo se crean por separado.');
        }
    }

    public function assertCredentialChange(User $actor, array $attributes): void
    {
        $requested = array_key_exists('email', $attributes) || array_key_exists('password', $attributes);
        abort_if($requested && ! $actor->isAdministrator(), 403, 'Solo un superadministrador puede cambiar las credenciales de una cuenta existente.');
    }
}
