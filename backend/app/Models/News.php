<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['title', 'slug', 'summary', 'body', 'status', 'published_at', 'composition', 'cover_photo_id', 'edit_token'])]
#[Hidden(['edit_token'])]
class News extends Model
{
    public function photos(): HasMany
    {
        return $this->allPhotos()->whereNull('pending_owner_id');
    }

    public function allPhotos(): HasMany
    {
        return $this->hasMany(NewsPhoto::class)->orderBy('created_at')->orderBy('id');
    }

    protected function casts(): array
    {
        return [
            'published_at' => 'datetime',
            'composition' => 'array',
        ];
    }
}
