<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('product_releases', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('academic_product_id')->constrained()->restrictOnDelete();
            $table->unsignedInteger('number');
            $table->string('status', 20)->default('draft')->index();
            $table->json('metadata');
            $table->foreignId('primary_file_id')->nullable()->constrained('academic_product_files')->restrictOnDelete();
            $table->string('access_mode', 20)->default('restricted');
            $table->foreignId('created_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('published_at')->nullable();
            $table->timestamps();
            $table->unique(['academic_product_id', 'number']);
        });
        Schema::table('academic_products', function (Blueprint $table): void {
            $table->foreignId('current_release_id')->nullable()->constrained('product_releases')->restrictOnDelete();
            $table->unsignedInteger('metadata_revision')->default(0);
        });
        Schema::table('academic_product_files', function (Blueprint $table): void {
            $table->foreignId('candidate_release_id')->nullable()->constrained('product_releases')->restrictOnDelete();
        });
        Schema::create('publication_authorizations', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('academic_product_id')->constrained()->restrictOnDelete();
            $table->foreignId('release_id')->nullable()->constrained('product_releases')->restrictOnDelete();
            $table->foreignId('file_id')->constrained('academic_product_files')->restrictOnDelete();
            $table->foreignId('actor_id')->constrained('users')->restrictOnDelete();
            $table->string('declaration_version', 80);
            $table->text('declaration');
            $table->char('metadata_hash', 64);
            $table->string('access_mode', 20);
            $table->timestamp('created_at');
        });
        Schema::create('publication_requests', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('academic_product_id')->constrained()->restrictOnDelete();
            $table->foreignId('release_id')->constrained('product_releases')->restrictOnDelete();
            $table->unsignedInteger('revision');
            $table->string('kind', 20);
            $table->string('status', 20)->default('pending');
            $table->foreignId('actor_id')->constrained('users')->restrictOnDelete();
            $table->text('reason');
            $table->json('proposed')->nullable();
            $table->json('before')->nullable();
            $table->json('after')->nullable();
            $table->foreignId('decided_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->text('decision_reason')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->timestamps();
        });
        Schema::create('release_review_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('release_id')->constrained('product_releases')->restrictOnDelete();
            $table->foreignId('actor_id')->constrained('users')->restrictOnDelete();
            $table->string('from_status', 20);
            $table->string('to_status', 20);
            $table->text('note')->nullable();
            $table->timestamp('created_at');
        });

        $this->backfill();
        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared("CREATE OR REPLACE FUNCTION protect_publication_authorization() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Publication authorization evidence is append-only'; END; $$");
            DB::unprepared('CREATE TRIGGER publication_authorizations_append_only BEFORE UPDATE OR DELETE ON publication_authorizations FOR EACH ROW EXECUTE FUNCTION protect_publication_authorization()');
            DB::unprepared("CREATE OR REPLACE FUNCTION protect_release_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.status IN ('published','superseded','withdrawn') AND (OLD.metadata::text IS DISTINCT FROM NEW.metadata::text OR OLD.primary_file_id IS DISTINCT FROM NEW.primary_file_id OR OLD.number IS DISTINCT FROM NEW.number OR OLD.academic_product_id IS DISTINCT FROM NEW.academic_product_id) THEN RAISE EXCEPTION 'Published release content is immutable'; END IF; RETURN NEW; END; $$");
            DB::unprepared('CREATE TRIGGER product_releases_immutable BEFORE UPDATE ON product_releases FOR EACH ROW EXECUTE FUNCTION protect_release_snapshot()');
        } elseif (DB::getDriverName() === 'sqlite') {
            foreach (['UPDATE', 'DELETE'] as $operation) {
                DB::unprepared('CREATE TRIGGER publication_authorizations_'.strtolower($operation)." BEFORE $operation ON publication_authorizations BEGIN SELECT RAISE(ABORT, 'Publication authorization evidence is append-only'); END");
            }
            DB::unprepared("CREATE TRIGGER product_releases_immutable BEFORE UPDATE ON product_releases WHEN OLD.status IN ('published','superseded','withdrawn') AND (OLD.metadata IS NOT NEW.metadata OR OLD.primary_file_id IS NOT NEW.primary_file_id OR OLD.number IS NOT NEW.number OR OLD.academic_product_id IS NOT NEW.academic_product_id) BEGIN SELECT RAISE(ABORT, 'Published release content is immutable'); END");
        }
    }

    public function backfill(): void
    {
        // Preserve existing publication identity, never invent legal authorization.
        DB::table('academic_products')->where('status', 'published')->whereNull('current_release_id')->orderBy('id')->chunkById(100, function ($products): void {
            foreach ($products as $product) {
                $metadata = (array) $product;
                $metadata['keywords'] = json_decode($product->keywords, true);
                $metadata['authors'] = DB::table('academic_product_authors')->join('academic_authors', 'academic_author_id', '=', 'academic_authors.id')
                    ->where('academic_product_id', $product->id)->orderBy('position')->pluck('name')->all();
                $metadata = array_intersect_key($metadata, array_flip(['title', 'summary', 'keywords', 'authors', 'career_unit', 'production_year', 'product_type_id', 'research_line_id', 'subject_area_id']));
                $id = DB::table('product_releases')->insertGetId([
                    'academic_product_id' => $product->id, 'number' => 1, 'status' => 'published',
                    'metadata' => json_encode($metadata), 'access_mode' => 'legacy_unverified',
                    'primary_file_id' => DB::table('academic_product_files')->where('academic_product_id', $product->id)->where('is_active', true)->where('is_primary', true)->value('id'),
                    'published_at' => $product->published_at, 'created_at' => now(), 'updated_at' => now(),
                ]);
                DB::table('academic_products')->where('id', $product->id)->update(['current_release_id' => $id]);
            }
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('release_review_events');
        Schema::dropIfExists('publication_requests');
        Schema::dropIfExists('publication_authorizations');
        Schema::table('academic_product_files', fn (Blueprint $table) => $table->dropConstrainedForeignId('candidate_release_id'));
        Schema::table('academic_products', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('current_release_id');
            $table->dropColumn('metadata_revision');
        });
        Schema::dropIfExists('product_releases');
        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared('DROP FUNCTION IF EXISTS protect_publication_authorization()');
            DB::unprepared('DROP FUNCTION IF EXISTS protect_release_snapshot()');
        }
    }
};
