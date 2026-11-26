<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('action_audits', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('actor_id')->nullable()->index();
            $table->string('action', 160)->index();
            $table->string('target_type', 80);
            $table->string('target_id', 80)->nullable();
            $table->string('outcome', 20)->index();
            $table->uuid('correlation_id')->index();
            $table->json('before')->nullable();
            $table->json('after')->nullable();
            $table->timestamp('created_at')->index();
        });
        Schema::create('institutional_settings', function (Blueprint $table): void {
            $table->id();
            $table->json('values');
            $table->unsignedInteger('version')->default(1);
            $table->unsignedBigInteger('updated_by')->nullable();
            $table->timestamps();
        });
        DB::table('institutional_settings')->insert(['id' => 1, 'values' => json_encode([
            'name' => 'Universidad Autónoma Gabriel René Moreno', 'faculty' => 'Facultad de Ciencias Económicas y Empresariales',
            'career' => 'Carrera de Administración de Empresas', 'description' => 'Repositorio académico de la carrera.',
            'address' => 'Ciudad Universitaria, Av. Busch entre 2.º y 3.er anillo, Módulo 255, 1.er piso',
            'phone' => '(591) 3-3577783', 'email' => '', 'website' => 'https://www.uagrm.edu.bo', 'public_policy' => '',
        ]), 'version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        Schema::create('operation_locks', function (Blueprint $table): void {
            $table->string('name')->primary();
        });
        DB::table('operation_locks')->insert(['name' => 'application-writes']);
        Schema::create('backup_runs', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->unsignedBigInteger('actor_id');
            $table->string('status', 20);
            $table->char('sha256', 64)->nullable();
            $table->unsignedBigInteger('size_bytes')->nullable();
            $table->string('driver', 20);
            $table->string('key_id', 80);
            $table->char('schema_version', 64);
            $table->string('failure_code', 80)->nullable();
            $table->timestamps();
        });
        Schema::create('backup_events', function (Blueprint $table): void {
            $table->id();
            $table->uuid('backup_id')->index();
            $table->unsignedBigInteger('actor_id');
            $table->string('operation', 20);
            $table->string('outcome', 20);
            $table->json('verification')->nullable();
            $table->timestamp('created_at');
        });
        foreach (['audit' => 'Bitácora de acciones', 'backups' => 'Copias y recuperación'] as $key => $label) {
            DB::table('navigation_items')->insert(['route_key' => $key, 'label' => $label, 'roles' => json_encode(['administrator']), 'sort_order' => 70, 'is_visible' => true, 'created_at' => now(), 'updated_at' => now()]);
        }
        foreach (['action_audits', 'backup_events'] as $table) {
            if (DB::getDriverName() === 'pgsql') {
                DB::unprepared("CREATE OR REPLACE FUNCTION reject_evidence_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Evidence is append-only'; END; $$");
                DB::unprepared("CREATE TRIGGER {$table}_append_only BEFORE UPDATE OR DELETE ON $table FOR EACH ROW EXECUTE FUNCTION reject_evidence_mutation()");
            } else {
                foreach (['UPDATE', 'DELETE'] as $operation) {
                    DB::unprepared("CREATE TRIGGER {$table}_".strtolower($operation)." BEFORE $operation ON $table BEGIN SELECT RAISE(ABORT, 'Evidence is append-only'); END");
                }
            }
        }
    }

    public function down(): void
    {
        foreach (['backup_events', 'backup_runs', 'operation_locks', 'institutional_settings', 'action_audits'] as $table) {
            Schema::dropIfExists($table);
        }
        DB::table('navigation_items')->whereIn('route_key', ['audit', 'backups'])->delete();
        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared('DROP FUNCTION IF EXISTS reject_evidence_mutation()');
        }
    }
};
