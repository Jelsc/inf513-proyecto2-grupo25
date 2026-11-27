<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('extension_record_products', function (Blueprint $table) {
            $table->foreignId('extension_record_id')->constrained()->cascadeOnDelete();
            $table->foreignId('academic_product_id')->constrained()->restrictOnDelete();
            $table->primary(['extension_record_id', 'academic_product_id']);
        });

        Schema::create('academic_product_origins', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignId('academic_product_id')->unique()->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('research_project_id')->nullable();
            $table->unsignedBigInteger('extension_record_id')->nullable();
            $table->foreign(['research_project_id', 'academic_product_id'], 'origin_research_link_fk')
                ->references(['research_project_id', 'academic_product_id'])->on('research_project_products')->cascadeOnDelete();
            $table->foreign(['extension_record_id', 'academic_product_id'], 'origin_extension_link_fk')
                ->references(['extension_record_id', 'academic_product_id'])->on('extension_record_products')->cascadeOnDelete();
            $table->string('name', 255);
            $table->string('summary', 500);
            $table->string('status', 20);
            $table->foreignId('submitted_by')->constrained('users')->restrictOnDelete();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->index(['status', 'created_at']);
            $table->index('research_project_id');
            $table->index('extension_record_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('academic_product_origins');
        Schema::dropIfExists('extension_record_products');
    }
};
