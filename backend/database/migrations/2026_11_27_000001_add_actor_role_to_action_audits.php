<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('action_audits', function (Blueprint $table): void {
            // Existing append-only entries have no trustworthy actor role.
            $table->string('actor_role', 32)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('action_audits', function (Blueprint $table): void {
            $table->dropColumn('actor_role');
        });
    }
};
