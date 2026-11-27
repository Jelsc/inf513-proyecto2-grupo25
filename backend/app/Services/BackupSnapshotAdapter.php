<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use PDO;
use RuntimeException;
use Symfony\Component\Process\Process;

class BackupSnapshotAdapter
{
    private float $deadline = 0;

    public const TABLES = ['migrations', 'users', 'product_types', 'research_lines', 'subject_areas', 'academic_authors', 'academic_products', 'academic_product_authors', 'academic_product_files', 'academic_product_review_events', 'product_releases', 'publication_authorizations', 'publication_requests', 'release_review_events', 'news', 'research_projects', 'researchers', 'research_project_researchers', 'research_project_products', 'extension_types', 'extension_records', 'extension_participants', 'extension_record_participants', 'extension_record_products', 'academic_product_origins', 'navigation_items', 'institutional_settings', 'repository_metrics', 'repository_metric_events', 'action_audits', 'operation_locks', 'backup_runs', 'backup_events', 'donation_campaigns', 'campaign_donations'];

    public function version(): string
    {
        return hash('sha256', json_encode(DB::table('migrations')->orderBy('migration')->pluck('migration')->all()));
    }

    public function capture(string $directory): array
    {
        $this->deadline = microtime(true) + config('governance.operation_timeout');
        $driver = DB::getDriverName();
        if ($driver === 'pgsql') {
            $connection = DB::connection()->getConfig();
            $this->process(['/usr/bin/pg_dump', '--format=custom', '--schema-only', '--no-owner', '--no-acl', '--file='.$directory.'/schema.dump'], $connection);
            $schema = 'schema.dump';
        } elseif ($driver === 'sqlite') {
            $definitions = DB::select("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END");
            file_put_contents($directory.'/schema.json', json_encode($definitions, JSON_THROW_ON_ERROR));
            $schema = 'schema.json';
        } else {
            throw new RuntimeException('Unsupported snapshot driver.');
        }
        $data = [];
        $total = 0;
        $bytes = 0;
        foreach (self::TABLES as $table) {
            $data[$table] = [];
            foreach (DB::table($table)->cursor() as $record) {
                $this->checkBudget();
                if (++$total > config('governance.max_rows')) {
                    throw new RuntimeException('Snapshot row bound exceeded.');
                }
                $row = (array) $record;
                if ($table === 'users') {
                    unset($row['password'], $row['remember_token']);
                }
                $bytes += strlen(json_encode($row, JSON_THROW_ON_ERROR));
                if ($bytes > 8388608) {
                    throw new RuntimeException('Snapshot data size bound exceeded.');
                }
                $data[$table][] = $row;
            }
        }
        file_put_contents($directory.'/data.json', json_encode($data, JSON_THROW_ON_ERROR));
        chmod($directory.'/data.json', 0600);
        chmod($directory.'/'.$schema, 0600);

        return ['driver' => $driver, 'schema' => $schema, 'schema_version' => $this->version(), 'rows' => array_map('count', $data)];
    }

    public function recover(string $directory, array $manifest, string $recoveryDirectory, string $suffix): array
    {
        $this->deadline = microtime(true) + config('governance.operation_timeout');
        abort_unless(config('governance.recovery_enabled'), 409, 'La recuperación aislada no está configurada.');
        $root = app(BackupArchiveService::class)->root('recovery');
        abort_unless(realpath($recoveryDirectory) === $recoveryDirectory && str_starts_with($recoveryDirectory, $root.DIRECTORY_SEPARATOR) && preg_match('/^[a-f0-9-]{36}$/', basename($recoveryDirectory)) && ! is_link($recoveryDirectory) && ! file_exists($recoveryDirectory.'/recovery.sqlite'), 409, 'Ubicación de recuperación no permitida.');
        abort_unless($manifest['driver'] === DB::getDriverName(), 422, 'El motor de la copia no coincide.');
        $target = null;
        $connection = null;
        $admin = null;
        $created = false;
        try {
            if ($manifest['driver'] === 'pgsql') {
                $host = config('governance.recovery_host');
                // Exact dedicated host, generated database, no source/P1 aliases, paths or network selection.
                abort_unless($host === 'p2-recovery-postgres' && $host !== config('database.connections.pgsql.host'), 409, 'Destino de recuperación no permitido.');
                $connection = ['host' => $host, 'port' => 5432, 'username' => config('governance.recovery_user'), 'password' => config('governance.recovery_password'), 'database' => 'postgres'];
                abort_unless(is_string($connection['username']) && $connection['username'] !== '' && is_string($connection['password']) && $connection['password'] !== '', 409, 'Configure las credenciales del destino aislado.');
                $admin = $this->pdo($connection);
                $sourceAddress = DB::selectOne('SELECT inet_server_addr()::text AS address, inet_server_port() AS port');
                $targetAddress = $admin->query('SELECT inet_server_addr()::text AS address, inet_server_port() AS port')->fetch(PDO::FETCH_ASSOC);
                abort_if($sourceAddress->address === $targetAddress['address'] && (int) $sourceAddress->port === (int) $targetAddress['port'], 409, 'La recuperación requiere un servidor de base de datos independiente.');
                $target = 'p2_recovery_'.$suffix;
                if (! preg_match('/^p2_recovery_[a-f0-9]{32}$/', $target)) {
                    throw new RuntimeException('Invalid generated target.');
                }
                $admin->exec('CREATE DATABASE "'.$target.'"');
                $created = true;
                $connection['database'] = $target;
                $this->process(['/usr/bin/pg_restore', '--no-owner', '--no-acl', '--exit-on-error', '--section=pre-data', '--dbname='.$target, $directory.'/schema.dump'], $connection);
                $pdo = $this->pdo($connection);
            } else {
                $target = 'recovery.sqlite';
                $pdo = new PDO('sqlite:'.$recoveryDirectory.'/'.$target, options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
                $pdo->exec('PRAGMA foreign_keys=OFF');
                $definitions = json_decode(file_get_contents($directory.'/schema.json'), true, flags: JSON_THROW_ON_ERROR);
                foreach ($definitions as $definition) {
                    if ($definition['type'] === 'table') {
                        $pdo->exec($definition['sql']);
                    }
                }
            }
            $data = json_decode(file_get_contents($directory.'/data.json'), true, flags: JSON_THROW_ON_ERROR);
            if (array_keys($data) !== self::TABLES) {
                throw new RuntimeException('Invalid snapshot table inventory.');
            }
            $counts = array_map('count', $data);
            if ($counts !== $manifest['rows'] || array_sum($counts) > config('governance.max_rows')) {
                throw new RuntimeException('Snapshot row inventory bound or manifest mismatch.');
            }
            $verification = [];
            $disabledPassword = password_hash(bin2hex(random_bytes(32)), PASSWORD_BCRYPT);
            foreach ($data as $table => $rows) {
                foreach ($rows as $row) {
                    $this->checkBudget();
                    if ($table === 'users') {
                        if (array_key_exists('password', $row) || array_key_exists('remember_token', $row)) {
                            throw new RuntimeException('Credential-bearing snapshots are not accepted.');
                        }
                        $row['password'] = $disabledPassword;
                        $row['remember_token'] = null;
                        $row['is_active'] = false;
                    }
                    if ($table === 'backup_runs') {
                        $row['status'] = 'failed';
                        $row['failure_code'] = 'archive_not_restored';
                    }
                    if ($table === 'donation_campaigns') {
                        $row['recovery_read_only'] = true;
                    }
                    $columns = array_keys($row);
                    foreach ($columns as $column) {
                        if (! preg_match('/^[a-z_][a-z0-9_]*$/', $column)) {
                            throw new RuntimeException('Invalid snapshot column.');
                        }
                    }
                    $statement = $pdo->prepare('INSERT INTO "'.$table.'" ('.implode(',', array_map(fn ($column) => '"'.$column.'"', $columns)).') VALUES ('.implode(',', array_fill(0, count($columns), '?')).')');
                    $statement->execute(array_map(fn ($value) => is_bool($value) ? ($manifest['driver'] === 'pgsql' ? ($value ? 'true' : 'false') : (int) $value) : $value, array_values($row)));
                }
                $restored = $pdo->query('SELECT * FROM "'.$table.'"')->fetchAll(PDO::FETCH_ASSOC);
                if (count($restored) !== count($rows)) {
                    throw new RuntimeException('Recovery row count mismatch.');
                }
                if ($table === 'donation_campaigns' && (count($restored) !== 1
                    || (int) $restored[0]['id'] !== 1 || ! $restored[0]['recovery_read_only'])) {
                    throw new RuntimeException('Recovered campaign is not read-only.');
                }
                // Verify every business row, excluding intentionally transformed recovery fields.
                $canonical = function (array $items) use ($table): array {
                    return collect($items)->map(function (array $row) use ($table) {
                        if ($table === 'users') {
                            unset($row['password'], $row['remember_token'], $row['is_active']);
                        }
                        if ($table === 'backup_runs') {
                            unset($row['status'], $row['failure_code']);
                        }
                        if ($table === 'donation_campaigns') {
                            unset($row['recovery_read_only']);
                        }
                        ksort($row);

                        return json_encode(array_map(fn ($value) => $value === null ? null : (is_bool($value) ? (string) (int) $value : (string) $value), $row));
                    })->sort()->values()->all();
                };
                if ($canonical($rows) !== $canonical($restored)) {
                    throw new RuntimeException('Recovery row verification mismatch.');
                }
                $verification[$table] = count($restored);
            }
            if ($manifest['driver'] === 'pgsql') {
                $this->process(['/usr/bin/pg_restore', '--no-owner', '--no-acl', '--exit-on-error', '--section=post-data', '--dbname='.$target, $directory.'/schema.dump'], $connection);
                foreach (self::TABLES as $table) {
                    if (! isset($data[$table][0]['id'])) {
                        continue;
                    }
                    $sequence = $pdo->query("SELECT pg_get_serial_sequence('".$table."', 'id')")->fetchColumn();
                    if ($sequence) {
                        $pdo->exec("SELECT setval('".$sequence."', COALESCE((SELECT MAX(id) FROM \"$table\"), 1), EXISTS(SELECT 1 FROM \"$table\"))");
                    }
                }
            } else {
                foreach ($definitions as $definition) {
                    if ($definition['type'] !== 'table') {
                        $pdo->exec($definition['sql']);
                    }
                }
                if ($pdo->query('PRAGMA foreign_key_check')->fetchAll()) {
                    throw new RuntimeException('Recovery foreign key verification failed.');
                }
                $pdo->exec('PRAGMA foreign_keys=ON');
            }

            return ['target' => $target, 'rows' => $verification, 'accounts_disabled' => true, 'isolated' => true];
        } catch (\Throwable $exception) {
            $pdo = null;
            if ($created && $admin && is_string($target) && preg_match('/^p2_recovery_[a-f0-9]{32}$/', $target)) {
                $admin->exec('DROP DATABASE IF EXISTS "'.$target.'" WITH (FORCE)');
            }
            throw $exception;
        }
    }

    private function pdo(array $connection): PDO
    {
        return new PDO('pgsql:host='.$connection['host'].';port=5432;dbname='.$connection['database'], $connection['username'], $connection['password'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    }

    public function discard(string $target): void
    {
        if (DB::getDriverName() === 'pgsql' && config('governance.recovery_host') === 'p2-recovery-postgres' && preg_match('/^p2_recovery_[a-f0-9]{32}$/', $target)) {
            $pdo = $this->pdo(['host' => 'p2-recovery-postgres', 'database' => 'postgres', 'username' => config('governance.recovery_user'), 'password' => config('governance.recovery_password')]);
            $pdo->exec('DROP DATABASE IF EXISTS "'.$target.'" WITH (FORCE)');
        }
    }

    private function process(array $arguments, array $connection): void
    {
        $process = new Process($arguments, env: ['PGHOST' => $connection['host'], 'PGPORT' => (string) ($connection['port'] ?? 5432), 'PGUSER' => $connection['username'], 'PGPASSWORD' => $connection['password'], 'PGDATABASE' => $connection['database'], 'PGCONNECT_TIMEOUT' => '5']);
        $this->checkBudget();
        $process->setTimeout(min(config('governance.process_timeout'), max(0.1, $this->deadline - microtime(true))));
        if ($process->run() !== 0) {
            $diagnostic = app()->environment('testing') ? str_replace((string) $connection['password'], '[redacted]', substr(strtok($process->getErrorOutput(), "\n") ?: '', 0, 200)) : '';
            throw new RuntimeException('PostgreSQL snapshot tool failed. '.$diagnostic);
        }
    }

    private function checkBudget(): void
    {
        if (microtime(true) > $this->deadline) {
            throw new RuntimeException('Snapshot operation time bound exceeded.');
        }
    }
}
