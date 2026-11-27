<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

#[Fillable(['mime_type', 'alt_text', 'sha256'])]
#[Hidden(['news_id', 'mime_type', 'sha256', 'created_at', 'updated_at'])]
class NewsPhoto extends Model
{
    use HasUuids;
}
