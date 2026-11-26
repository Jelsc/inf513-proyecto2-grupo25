<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class InstitutionalSetting extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['values' => 'array'];
    }
}
