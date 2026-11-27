<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('news_photos', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignId('news_id')->constrained('news');
            $table->string('mime_type', 16);
            $table->string('alt_text', 200)->nullable();
            $table->char('sha256', 64);
            $table->timestamps();
            $table->unique(['news_id', 'sha256']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('news_photos');
    }
};
