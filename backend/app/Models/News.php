<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['title', 'slug', 'summary', 'body', 'status', 'published_at'])]
class News extends Model
{
    public function photos(): HasMany
    {
        return $this->hasMany(NewsPhoto::class)->orderBy('created_at')->orderBy('id');
    }

    protected function casts(): array
    {
        return [
            'published_at' => 'datetime',
        ];
    }
}
