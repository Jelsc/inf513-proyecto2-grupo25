<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

#[Fillable(['name', 'email', 'password', 'role', 'is_active'])]
#[Hidden(['password', 'remember_token'])]
class User extends Authenticatable
{
    public const MEMBER_ROLES = ['teacher', 'student'];

    public const STAFF_ROLE = 'administrative_staff';

    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_active' => 'boolean',
        ];
    }

    public function isAdministrator(): bool
    {
        return $this->role === 'administrator';
    }

    public function isAdministrativeStaff(): bool
    {
        return $this->role === self::STAFF_ROLE;
    }

    public function canReviewSubmissions(): bool
    {
        return $this->is_active && ($this->isAdministrator() || $this->isAdministrativeStaff());
    }

    public function canPublishCatalogProducts(): bool
    {
        return $this->is_active && ($this->isAdministrator() || $this->isAdministrativeStaff());
    }

    public function canUseAuthorWorkspace(): bool
    {
        return $this->is_active && ($this->isAdministrator() || in_array($this->role, self::MEMBER_ROLES, true));
    }
}
