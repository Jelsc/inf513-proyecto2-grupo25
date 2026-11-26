<?php

return [
    'audit_retention_days' => (int) env('AUDIT_RETENTION_DAYS', 365),
    'backup_retention_days' => (int) env('BACKUP_RETENTION_DAYS', 30),
    'backup_key' => env('BACKUP_ENCRYPTION_KEY'),
    'backup_key_id' => env('BACKUP_KEY_ID', 'operator-managed-v1'),
    'max_archive_bytes' => 33554432,
    'max_file_bytes' => 20971520,
    'max_rows' => 5000,
    'process_timeout' => 120,
    'operation_timeout' => 180,
    'recovery_enabled' => (bool) env('RECOVERY_ENABLED', false),
    'recovery_host' => env('RECOVERY_DB_HOST', 'p2-recovery-postgres'),
    'recovery_user' => env('RECOVERY_DB_USERNAME'),
    'recovery_password' => env('RECOVERY_DB_PASSWORD'),
];
