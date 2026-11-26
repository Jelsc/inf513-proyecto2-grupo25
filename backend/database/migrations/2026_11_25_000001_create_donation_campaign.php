<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('donation_campaigns', function (Blueprint $table): void {
            $table->unsignedSmallInteger('id')->primary();
            $table->string('status', 12)->default('draft');
            $table->text('purpose')->nullable();
            $table->unsignedInteger('goal_minor')->nullable();
            $table->char('currency', 3)->default('usd');
            $table->unsignedInteger('version')->default(1);
            $table->boolean('recovery_read_only')->default(false);
        });
        DB::table('donation_campaigns')->insert(['id' => 1]);

        Schema::create('campaign_donations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->unsignedSmallInteger('campaign_id');
            $table->foreign('campaign_id')->references('id')->on('donation_campaigns');
            $table->index(['campaign_id', 'confirmed_at']);
            $table->unsignedInteger('amount_minor');
            $table->char('currency', 3);
            $table->string('stripe_session_id', 128)->nullable()->unique();
            $table->string('stripe_payment_intent_id', 128)->nullable()->unique();
            $table->string('stripe_confirmation_event_id', 128)->nullable()->unique();
            $table->timestamp('confirmed_at')->nullable();
            $table->timestamp('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('campaign_donations');
        Schema::dropIfExists('donation_campaigns');
    }
};
