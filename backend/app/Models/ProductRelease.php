<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ProductRelease extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['metadata' => 'array', 'published_at' => 'datetime'];
    }
}
