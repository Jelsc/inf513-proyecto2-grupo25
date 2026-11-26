<?php

namespace App\Services;

use Illuminate\Support\Facades\Storage;
use RuntimeException;
use ZipArchive;

class BackupArchiveService
{
    public function root(string $kind = 'backups'): string
    {
        if (! in_array($kind, ['backups', 'recovery'], true)) {
            throw new RuntimeException('Invalid private storage kind.');
        }
        $root = storage_path('app/private/'.$kind);
        if ($kind === 'backups' && (config('filesystems.disks.institutional_backups.driver') !== 'local' || config('filesystems.disks.institutional_backups.root') !== $root || config('filesystems.disks.institutional_backups.serve'))) {
            throw new RuntimeException('Unapproved archive disk configuration.');
        }
        foreach ([storage_path('app'), storage_path('app/private'), $root] as $path) {
            if (is_link($path)) {
                throw new RuntimeException('Private storage cannot be a symlink.');
            }
            if (! is_dir($path) && ! mkdir($path, 0700, true)) {
                throw new RuntimeException('Private storage unavailable.');
            }
            chmod($path, 0700);
        }

        return $root;
    }

    public function workspace(string $id, string $kind = 'backups'): string
    {
        if (! preg_match('/^[a-f0-9-]{36}$/', $id)) {
            throw new RuntimeException('Invalid backup identifier.');
        }
        $path = $this->root($kind).'/'.$id;
        if (file_exists($path) || is_link($path)) {
            throw new RuntimeException('Workspace already exists.');
        }
        mkdir($path, 0700);

        return $path;
    }

    public function path(string $id): string
    {
        if (! preg_match('/^[a-f0-9-]{36}$/', $id)) {
            throw new RuntimeException('Invalid backup identifier.');
        }

        return $this->root().'/'.$id.'.p2backup';
    }

    public function pack(string $workspace, array $manifest, iterable $files): array
    {
        $zip = new ZipArchive;
        $zip->open($workspace.'/archive.zip', ZipArchive::CREATE | ZipArchive::EXCL);
        $entries = [];
        $total = 0;
        $add = function (string $name, string $path) use ($zip, &$entries, &$total): void {
            $size = filesize($path);
            $total += $size;
            if ($total > config('governance.max_archive_bytes')) {
                throw new RuntimeException('Snapshot size bound exceeded.');
            }
            $entries[$name] = ['size' => $size, 'sha256' => hash_file('sha256', $path)];
            $zip->addFile($path, $name);
        };
        try {
            $add($manifest['schema'], $workspace.'/'.$manifest['schema']);
            $add('data.json', $workspace.'/data.json');
            $manifest['files'] = [];
            foreach ($files as $file) {
                if (count($manifest['files']) >= 500) {
                    throw new RuntimeException('Snapshot file bound exceeded.');
                }
                if ($file->disk !== config('academic.files.disk') || ! $this->safeRelative($file->path)) {
                    throw new RuntimeException('Unapproved academic document location.');
                }
                $disk = Storage::disk($file->disk);
                $path = $disk->path($file->path);
                $root = realpath($disk->path(''));
                if (! $root || ! realpath($path) || ! str_starts_with(realpath($path), $root.DIRECTORY_SEPARATOR) || is_link($path)) {
                    throw new RuntimeException('Unsafe academic document.');
                }
                $segments = explode('/', $file->path);
                $ancestor = $root;
                foreach ($segments as $segment) {
                    $ancestor .= DIRECTORY_SEPARATOR.$segment;
                    if (is_link($ancestor)) {
                        throw new RuntimeException('Symlinked documents are not supported.');
                    }
                }
                if (filesize($path) > config('governance.max_file_bytes') || hash_file('sha256', $path) !== $file->sha256) {
                    throw new RuntimeException('Document size or checksum mismatch.');
                }
                $entry = 'files/'.$file->sha256;
                if (! isset($entries[$entry])) {
                    $add($entry, $path);
                }
                $manifest['files'][] = ['path' => $file->path, 'entry' => $entry, 'sha256' => $file->sha256, 'size' => filesize($path)];
            }
            $manifest['entries'] = $entries;
            $zip->addFromString('manifest.json', json_encode($manifest, JSON_THROW_ON_ERROR));
        } finally {
            $zip->close();
        }
        $plain = file_get_contents($workspace.'/archive.zip');
        if (strlen($plain) > config('governance.max_archive_bytes')) {
            throw new RuntimeException('Archive size bound exceeded.');
        }
        $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
        $encrypted = 'P2BK1'.$nonce.sodium_crypto_secretbox($plain, $nonce, $this->key());

        return ['bytes' => $encrypted, 'sha256' => hash('sha256', $encrypted), 'size' => strlen($encrypted)];
    }

    public function unpack(string $path, string $workspace, string $expectedHash): array
    {
        if (is_link($path) || ! is_file($path) || filesize($path) > config('governance.max_archive_bytes') + 128 || ! hash_equals($expectedHash, hash_file('sha256', $path))) {
            throw new RuntimeException('Archive integrity check failed.');
        }
        $encrypted = file_get_contents($path);
        if (! str_starts_with($encrypted, 'P2BK1')) {
            throw new RuntimeException('Unsupported archive.');
        }
        $plain = sodium_crypto_secretbox_open(substr($encrypted, 29), substr($encrypted, 5, 24), $this->key());
        if ($plain === false) {
            throw new RuntimeException('Archive decryption failed.');
        }
        file_put_contents($workspace.'/archive.zip', $plain);
        chmod($workspace.'/archive.zip', 0600);
        $zip = new ZipArchive;
        if ($zip->open($workspace.'/archive.zip') !== true) {
            throw new RuntimeException('Invalid archive.');
        }
        $total = 0;
        $names = [];
        try {
            if ($zip->numFiles > 503) {
                throw new RuntimeException('Archive entry bound exceeded.');
            }
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $stat = $zip->statIndex($i);
                $name = $stat['name'];
                $zip->getExternalAttributesIndex($i, $system, $attributes);
                if (isset($names[$name]) || ! preg_match('/^(manifest\.json|data\.json|schema\.(json|dump)|files\/[a-f0-9]{64})$/', $name) || (($attributes >> 16) & 0170000) === 0120000) {
                    throw new RuntimeException('Unsafe archive entry.');
                }
                $names[$name] = true;
                $total += $stat['size'];
                if ($total > config('governance.max_archive_bytes')) {
                    throw new RuntimeException('Archive expansion bound exceeded.');
                }
                if (str_starts_with($name, 'files/') && $stat['size'] > config('governance.max_file_bytes')) {
                    throw new RuntimeException('Document expansion bound exceeded.');
                }
                if ($name === 'data.json' && $stat['size'] > 8388608) {
                    throw new RuntimeException('Data expansion bound exceeded.');
                }
            }
            $rawManifest = $zip->getFromName('manifest.json');
            if ($rawManifest === false || strlen($rawManifest) > 1048576) {
                throw new RuntimeException('Invalid manifest.');
            }
            $manifest = json_decode($rawManifest, true, flags: JSON_THROW_ON_ERROR);
            if (($manifest['format'] ?? null) !== 1 || ! in_array($manifest['schema'] ?? null, ['schema.json', 'schema.dump'], true)) {
                throw new RuntimeException('Unsupported manifest.');
            }
            if (! isset($manifest['files']) || ! is_array($manifest['files']) || count($manifest['files']) > 500) {
                throw new RuntimeException('Invalid file inventory.');
            }
            if (count($names) !== count($manifest['entries']) + 1) {
                throw new RuntimeException('Unexpected archive inventory.');
            }
            foreach ($manifest['entries'] as $name => $entry) {
                if (! isset($names[$name]) || $name === 'manifest.json') {
                    throw new RuntimeException('Manifest inventory mismatch.');
                }
                $content = $zip->getFromName($name);
                if ($content === false || strlen($content) !== $entry['size'] || ! hash_equals($entry['sha256'], hash('sha256', $content))) {
                    throw new RuntimeException('Entry checksum mismatch.');
                }
                // Never extract paths; map validated content names to flat workspace files.
                file_put_contents($workspace.'/'.str_replace('/', '_', $name), $content);
                chmod($workspace.'/'.str_replace('/', '_', $name), 0600);
            }

            return $manifest;
        } finally {
            $zip->close();
        }
    }

    public function safeRelative(string $path): bool
    {
        return preg_match('#^products/[1-9][0-9]*/[a-zA-Z0-9._-]+$#D', $path) === 1 && ! str_contains($path, '..');
    }

    public function key(): string
    {
        $key = config('governance.backup_key');
        $decoded = is_string($key) ? base64_decode(str_starts_with($key, 'base64:') ? substr($key, 7) : $key, true) : false;
        abort_unless(is_string($decoded) && strlen($decoded) === 32, 409, 'Configure una clave independiente para las copias de seguridad.');
        $applicationKey = (string) config('app.key');
        abort_if($key === $applicationKey || (str_starts_with($applicationKey, 'base64:') && $decoded === base64_decode(substr($applicationKey, 7), true)), 409, 'La clave de copias debe ser independiente de la clave de aplicación.');

        return $decoded;
    }

    public function clean(string $workspace): void
    {
        if (is_dir($workspace)) {
            foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($workspace, \FilesystemIterator::SKIP_DOTS), \RecursiveIteratorIterator::CHILD_FIRST) as $file) {
                if ($file->isDir() && ! $file->isLink()) {
                    rmdir($file->getPathname());
                } else {
                    unlink($file->getPathname());
                }
            }
            rmdir($workspace);
        }
    }
}
