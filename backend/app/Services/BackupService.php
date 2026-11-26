<?php

namespace App\Services;

use App\Models\AcademicProductFile;
use App\Models\BackupRun;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

class BackupService
{
    public function __construct(private readonly BackupSnapshotAdapter $adapter, private readonly BackupArchiveService $archives, private readonly ActionAuditService $audit) {}

    public function create(User $actor): BackupRun
    {
        abort_unless($actor->is_active && $actor->isAdministrator(), 403);
        $this->archives->key();
        $id = (string) Str::uuid();
        $run = BackupRun::query()->create(['id' => $id, 'actor_id' => $actor->id, 'status' => 'creating', 'driver' => DB::getDriverName(), 'key_id' => config('governance.backup_key_id'), 'schema_version' => $this->adapter->version()]);
        $workspace = $this->archives->workspace($id);
        try {
            DB::transaction(function () use ($run, $workspace, $actor): void {
                if (DB::getDriverName() === 'pgsql' && DB::transactionLevel() === 1) {
                    DB::statement('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
                }
                DB::table('operation_locks')->where('name', 'application-writes')->lockForUpdate()->firstOrFail();
                $snapshot = $this->adapter->capture($workspace);
                $manifest = ['format' => 1, 'application' => 'academic-repository-p2', 'backup_id' => $run->id, 'created_at' => now()->toIso8601String(), 'key_id' => config('governance.backup_key_id'), 'app_key_fingerprint' => hash('sha256', config('app.key')), ...$snapshot];
                $archive = $this->archives->pack($workspace, $manifest, AcademicProductFile::query()->cursor());
                if (file_put_contents($this->archives->path($run->id), $archive['bytes'], LOCK_EX) === false) {
                    throw new RuntimeException('Archive persistence failed.');
                }
                chmod($this->archives->path($run->id), 0600);
                $run->update(['status' => 'ready', 'sha256' => $archive['sha256'], 'size_bytes' => $archive['size']]);
                $this->event($run, $actor, 'create', 'success');
            });
        } catch (Throwable $exception) {
            if (is_file($this->archives->path($id))) {
                unlink($this->archives->path($id));
            }
            DB::transaction(function () use ($run, $actor): void {
                $run->update(['status' => 'failed', 'failure_code' => 'snapshot_failed']);
                $this->event($run, $actor, 'create', 'failed');
            });
            abort(422, 'No se pudo crear la copia. Verifique los límites, archivos y herramientas del servidor.');
        } finally {
            $this->archives->clean($workspace);
        }

        return $run->refresh();
    }

    public function restore(User $actor, BackupRun $run): array
    {
        abort_unless($actor->is_active && $actor->isAdministrator(), 403);
        abort_unless(config('governance.recovery_enabled'), 409, 'La recuperación aislada está deshabilitada.');
        abort_unless($run->status === 'ready', 409, 'La copia no está disponible.');
        $operation = (string) Str::uuid();
        $workspace = $this->archives->workspace($operation);
        $recovery = $this->archives->workspace($operation, 'recovery');
        $verification = null;
        try {
            $manifest = $this->archives->unpack($this->archives->path($run->id), $workspace, $run->sha256);
            if (($manifest['application'] ?? null) !== 'academic-repository-p2' || $manifest['backup_id'] !== $run->id || $manifest['schema_version'] !== $run->schema_version || $manifest['schema_version'] !== $this->adapter->version() || ! hash_equals($manifest['app_key_fingerprint'], hash('sha256', config('app.key')))) {
                throw new RuntimeException('Schema, identity or application key mismatch.');
            }
            foreach ($manifest['files'] as $file) {
                if (! $this->archives->safeRelative($file['path']) || ! preg_match('/^files\/[a-f0-9]{64}$/', $file['entry'])) {
                    throw new RuntimeException('Unsafe recovery inventory.');
                }
                $source = $workspace.'/'.str_replace('/', '_', $file['entry']);
                if (! is_file($source) || hash_file('sha256', $source) !== $file['sha256'] || filesize($source) !== $file['size']) {
                    throw new RuntimeException('Recovery file integrity failure.');
                }
                $path = $recovery.'/academic/'.$file['path'];
                if (! is_dir(dirname($path))) {
                    mkdir(dirname($path), 0700, true);
                }
                copy($source, $path);
                chmod($path, 0600);
                if (hash_file('sha256', $path) !== $file['sha256']) {
                    throw new RuntimeException('Recovery file verification failure.');
                }
            }
            $verification = $this->adapter->recover($workspace, $manifest, $recovery, str_replace('-', '', $operation));
            $verification['files_verified'] = count($manifest['files']);
            $verification['operation_id'] = $operation;
            DB::transaction(fn () => $this->event($run, $actor, 'restore', 'success', $verification));

            return $verification;
        } catch (Throwable $exception) {
            if ($verification !== null) {
                $this->adapter->discard($verification['target']);
            }
            $this->archives->clean($recovery);
            DB::transaction(fn () => $this->event($run, $actor, 'restore', 'failed'));
            abort(422, 'La recuperación aislada falló. La base de origen no fue reemplazada.');
        } finally {
            $this->archives->clean($workspace);
        }
    }

    public function download(User $actor, BackupRun $run)
    {
        abort_unless($actor->is_active && $actor->isAdministrator(), 403);
        abort_unless($run->status === 'ready', 409, 'La copia no está disponible.');
        $path = $this->archives->path($run->id);
        abort_unless(is_file($path) && ! is_link($path) && hash_equals($run->sha256, hash_file('sha256', $path)), 422, 'La integridad de la copia no es válida.');
        DB::transaction(fn () => $this->event($run, $actor, 'download', 'success'));

        return response()->download($path, $run->id.'.p2backup', ['Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff'])->setPrivate();
    }

    private function event(BackupRun $run, User $actor, string $operation, string $outcome, ?array $verification = null): void
    {
        DB::table('backup_events')->insert(['backup_id' => $run->id, 'actor_id' => $actor->id, 'operation' => $operation, 'outcome' => $outcome, 'verification' => $verification ? json_encode($verification, JSON_THROW_ON_ERROR) : null, 'created_at' => now()]);
        $this->audit->record('backup.'.$operation, 'backup_runs', $run->id, $outcome, actor: $actor->id);
    }
}
