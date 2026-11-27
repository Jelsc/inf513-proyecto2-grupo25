<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('news', function (Blueprint $table) {
            $table->json('composition')->nullable();
            $table->uuid('cover_photo_id')->nullable();
            $table->uuid('edit_token')->nullable();
        });

        Schema::table('news_photos', function (Blueprint $table) {
            $table->unsignedBigInteger('pending_owner_id')->nullable();
        });
    }

    public function down(): void
    {
        if (DB::table('news_photos')->whereNotNull('pending_owner_id')->exists()) {
            throw new RuntimeException('Remove pending news uploads before rolling back the composition migration.');
        }

        Schema::table('news_photos', fn (Blueprint $table) => $table->dropColumn('pending_owner_id'));
        Schema::table('news', fn (Blueprint $table) => $table->dropColumn(['composition', 'cover_photo_id', 'edit_token']));
    }
};
