# Encrypted backups and isolated recovery

CU18 creates real encrypted snapshots and verifies them in a **new isolated recovery database and private file sandbox**. It never replaces the current database, switches application connections, touches P1 resources, or performs live cutover. Operations are synchronous and bounded, with persistent status/provenance in `backup_runs`, append-only `backup_events`, and the action audit.

## Operator prerequisites

| Requirement | Implementation |
|---|---|
| Source/toolchain | PostgreSQL 17.x, `postgresql17-client`, PDO PostgreSQL, PHP ZipArchive and Sodium. SQLite uses a logical snapshot/recovery adapter in tests. |
| Archive disk | Fixed local `institutional_backups` disk at `storage/app/private/backups`; `serve=false`, directories 0700, archives 0600. No arbitrary paths, URLs, SQL or uploaded-archive endpoint. |
| Archive key | Independently generated 32-byte key, base64 encoded, provided through `BACKUP_ENCRYPTION_KEY`; must differ from `APP_KEY`. `BACKUP_KEY_ID` labels its separate custody. No usable default key. |
| Application key | Keep the matching `APP_KEY` separately. Its private fingerprint validates custody; the actual key is never archived or returned. It is needed to decrypt restored audit IP ciphertext. |
| Recovery server | Exact allowlisted host `p2-recovery-postgres`, port 5432. Provide `RECOVERY_DB_USERNAME` and `RECOVERY_DB_PASSWORD` out-of-band. The recovery role needs database-creation/schema-install privileges on that dedicated server. |
| Opt-in | `RECOVERY_ENABLED=false` by default. Enable only after configuring the isolated server. Public settings cannot change runtime configuration. |
| Consistency | Quiesce external writers, operator scripts, migrations and seeders. Application HTTP mutations and backup capture share the `application-writes` row mutex. PostgreSQL row capture uses repeatable read; document inventory/content is read while holding the mutex. |

Keep encrypted archives, their trusted catalogue (UUID/SHA-256/key label), the archive key, and the matching application key in separately controlled custody. Never place keys in archives, source control, API bodies, command arguments or logs. Key loss makes corresponding data unrecoverable. One active archive key is configured; recovery of an old-key archive requires a controlled staging environment configured with its matching custody material.

The backend Dockerfile adds PostgreSQL 17 clients and ZipArchive. This source change does not rebuild/restart running services. At the current upper bounds, allocate at least 256 MiB for archive processing.

## What is captured

The application captures a custom-format **schema-only** PostgreSQL dump plus allowlisted row JSON and private academic documents. SQLite captures schema definitions and row data through its adapter. Separating schema from rows avoids including credential-bearing data from a raw full database dump.

- Included: business/publication records, author snapshots, institutional/menu settings, metrics and encrypted login IP evidence, action audit, backup metadata, and every referenced academic blob including retained history.
- Excluded: user password/remember credentials, password-reset/API-token records, session/cache/queue/job data, `.env`, keys, runtime logs and unrelated storage. Empty runtime table definitions can remain in the schema.
- The manifest contains format/backup identity, migration-schema fingerprint, entry checksums/sizes, file inventory and private key-custody fingerprints/labels. The ZIP payload is authenticated/encrypted with Sodium secretbox and a random nonce. The source catalogue stores the encrypted archive checksum/size.

Bounds: 5,000 total table rows; 8 MiB row JSON; 500 document references; 20 MiB per document; 32 MiB expanded/archive payload; 120 seconds per external process; 180 seconds per adapter capture/recovery operation. These are conservative capacity limits, not partial-backup modes. Exceeding a bound or encountering a missing/mismatched blob fails the operation rather than silently omitting records. Only local academic storage is supported.

## Administrator workflow

Open **Copias y recuperación**, confirm the current password, then create/download a known backup. Confirmation is session/account-bound for five minutes; sensitive actions are rate-limited. All listing/history/action endpoints require an active administrator. Downloads are encrypted blobs with private/no-store headers.

Select a ready backup and type `RECUPERAR <backup-uuid>` to validate recovery:

1. Check the known source record, encrypted hash/MAC, manifest format, source driver, schema fingerprint and matching application-key fingerprint.
2. Reject ZIP traversal, duplicate/unexpected entries, symlink attributes and expansion/file-size violations. Verify inventory/checksums. No `extractTo` is used; validated entries map to flat private workspace files.
3. Reject arbitrary/current/P1 host aliases. PostgreSQL compares source/recovery server addresses and ports, then creates a new random `p2_recovery_<32-hex>` database on the dedicated server. It does not reuse/drop an existing destination. SQLite creates a new file under a generated private recovery directory; paths/symlinks/existing targets are rejected.
4. Restore PostgreSQL pre-data schema, import rows using bound parameters, restore post-data constraints/triggers and reset sequences. SQLite reconstructs schema/data and checks foreign keys. Compare every business row/count and verify copied document hashes.
5. Return generated target identity and verified table/file counts. No credential, key or recovery filesystem path is returned.

Recovered accounts are disabled and receive newly generated unusable credentials. Recovered backup-run records are marked unavailable (`archive_not_restored`) because archives do not recursively contain prior encrypted archive files. Preserve the original trusted catalogue/archive store separately.

With the [test donation campaign schema](donation-campaign.md#backup-recovery-and-rollback), new archives include campaign and donation rows. A recovered campaign is permanently read-only through the API; no checkout or Stripe confirmation can mutate it. Older archives require their schema-matched application release for isolated recovery; the migration fingerprint and inventory checks remain strict.

Normal failures clean partial archives/workspaces/new databases and record failure, never readiness. A hard host/process crash can leave a `creating` record or quarantined resource requiring operator reconciliation; no daemon automatically modifies live resources. Successful validation targets stay isolated for operator inspection. There is no promotion/cutover/delete API. Audit success for download/export means authorized response preparation, not confirmation that every byte reached the browser.

## CLI boundary

Only an already authorized operator should invoke these in a configured deployment/staging environment. CLI OS/container access is the authentication boundary; recent-password confirmation protects HTTP operations instead.

```text
php artisan repository:backup <active-administrator-id>
php artisan repository:recover <known-backup-uuid> <active-administrator-id> --confirm="RECUPERAR <known-backup-uuid>"
```

Commands accept no shell fragments, executable/database names, SQL, paths or URLs. Symfony Process uses fixed argument arrays; PostgreSQL credentials are supplied only in the child environment. Production errors are generic; process output is not logged. Do not run these on development data as a test technique.

## Retention and cutover boundaries

`BACKUP_RETENTION_DAYS` defaults to 30 and `AUDIT_RETENTION_DAYS` to 365. These are configurable **operator retention horizons**, not automatic deletion schedules or official institutional policy. No evidence edit/delete API exists; database triggers enforce append-only audit/history. The institution must authorize off-host archival, legal holds, access and eventual evidence-preserving destruction procedures.

Live cutover requires separate authorization, matched keys, verified database/document mapping, account reprovisioning and controlled configuration changes. This feature implements isolated validation only. It assumes the trusted source catalogue remains available; total-source-loss catalogue bootstrap/import, automated retention destruction, remote/object-store snapshots and multi-instance coordination are outside this scope. Preserve the catalogue off-host before adopting a wider institutional disaster-recovery program.

See [verification evidence](p2-cu15-18-verification.md) for actual disposable PostgreSQL create → isolated restore → verify tests, SQLite results, failures and commands. No live development or P1 database was used.
