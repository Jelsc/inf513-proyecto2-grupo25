<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PublicationRequest extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['proposed' => 'array', 'before' => 'array', 'after' => 'array'];
    }
}
