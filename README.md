# Academic Repository

Dockerized academic repository for research, extension, linkage and academic production. P2 includes CU1–CU18: repository workflows, recovery/publication controls, CSV/corrections, append-only action audit, role-aware navigation administration, typed institutional presentation and encrypted backups with controlled isolated recovery.

## Quick start

Requirements: Docker Desktop or Docker Engine with Compose v2; ports `8081` and PostgreSQL's internal `5432` available.

```powershell
.\scripts\bootstrap.ps1
```

Open <http://localhost:8081>. The bootstrap creates `.env` when absent, generates a Laravel key when needed, starts Compose and runs database migrations. It does not create an administrator; provision one as described in the [technical guide](docs/technical-guide.md#bootstrap-and-provisioning).

## Guides

- [Use cases and access matrix (CU1–CU18)](docs/use-cases-and-access.md) — roles, flows, acceptance checks and decisions requiring confirmation.
- [Technical guide](docs/technical-guide.md) — three-layer architecture, data relationships, Docker bootstrap, API map, backups and deployment assumptions.
- [User guide](docs/user-guide.md) — visitor, teacher, student and administrator workflows; appearance preferences.
- [Backup and recovery](docs/backup-and-recovery.md) — real encrypted snapshots, separate keys, private inventories, dedicated recovery targets, retention/consistency and operator-controlled cutover boundary.
- [CU15–CU18 verification](docs/p2-cu15-18-verification.md) — exact changed manifest, driver-specific tests and real isolated PostgreSQL backup/recovery evidence.

## Checks

Backend tests run in a disposable image with an allowlisted source context, forced SQLite memory database and early fail-closed guards. Never run tests on a running development Compose service or pass development `.env`, networks or volumes.

```powershell
docker build -f backend/Dockerfile.test -t p2-cu15-18-test:local backend
docker run --rm --network none p2-cu15-18-test:local php vendor/bin/phpunit
npm --prefix frontend run lint
npm --prefix frontend run build
```

For formatting, migration and Compose configuration checks, see the [technical guide](docs/technical-guide.md#verification-commands).

Recovery requires configured SMTP and trusted `FRONTEND_ORIGIN`. Dissemination uses a provisional declaration requiring institutional legal/all-author validation. Current restricted publications keep metadata public; their files remain owner/admin-only. Existing published records are backfilled consent-unverified with public downloads blocked. See the [CU09–CU14 verification receipt](docs/p2-cu09-14-verification.md) for results, scope and remaining policies.

Backups require an independent archive encryption key; matching application-key custody is required for encrypted audit data. Recovery defaults disabled and only validates into a generated isolated database/file sandbox. It never performs live cutover. The source catalogue and keys must be preserved separately. Audit/backup retention horizons require institution-approved operator procedures; no automatic evidence destruction is implemented.

Local data persists in named `postgres_data` and `laravel_storage` volumes. `docker compose down --volumes` permanently removes those local database and uploaded-file volumes.
