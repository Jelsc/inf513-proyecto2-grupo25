# P2 CU15–CU18 implementation and verification

Implemented in the same sequential writer thread, preserving CU09–14 and the fail-closed test bootstrap. CU18 is **real encrypted snapshot creation and isolated recovery validation**, not in-place restoration. All checks used disposable fixtures; no development/P1 data operations or Git writes occurred.

## Delivered behavior and boundaries

| CU | Implemented | Explicit boundary |
|---|---|---|
| CU15 | Transactional action audit across significant API mutations; model/endpoint actor attribution; target/time/outcome/correlation; allowlisted redacted before/after states; database append-only triggers; admin filters/pagination/UI; backup/CLI/export evidence | Detailed IP remains in the existing separately authorized encrypted login ledger. No general-purpose request-body logging. Retention horizons require operator policy; no automatic evidence purge. |
| CU16 | Admin list/edit label/order/visibility/profiles for fixed internal routes; script/role/key validation; safe capability intersection; fixed settings entry; current-client menu invalidation | Menu role selections do not grant backend permissions. Other already-open clients reload to refresh. No arbitrary routes or script/external URL configuration. |
| CU17 | Typed versioned institution/contact/site/policy settings; explicit public projection; shared React provider/brand/contact/fallback; optimistic version conflicts; audit timestamps; source attribution | No secrets, environment/runtime changes or logo upload. Email defaults blank. Defaults come from incumbent verified institutional presentation; future edits need institutional validation. |
| CU18 | Private encrypted archives; PostgreSQL schema tools plus credential-redacted business rows; document inventories/checksums; metadata/history; recent-password/throttled admin API/UI; Artisan commands; real isolated restore with row/file verification and account disabling | Default recovery disabled until configured. Fixed separate server/new generated DB/private sandbox only. No live cutover, arbitrary SQL/archive upload, total-source-loss catalogue bootstrap, remote/object-store backup, automatic retention deletion or async queue worker. Operations are bounded/synchronous with persistent status and immutable result history. |

Full content, size/time limits, custody, consistency and recovery restrictions: [Backup and recovery](backup-and-recovery.md).

## Final results

| Check | Result |
|---|---|
| Full guarded SQLite suite | 79 tests: 78 passed, 1 PostgreSQL-only skip; **774 assertions** |
| Full isolated PostgreSQL suite | **79 passed, 780 assertions, zero skips**; explicit PG driver assertion retained |
| Pint | **132 files pass**, after source normalization |
| Frontend lint | 0 errors; 2 inherited `App.tsx` effect-state warnings |
| TypeScript/Vite build | Pass; 40 modules |
| CU15–18 Chromium fixture | Settings/provider update, menu edit/cache invalidation/fixed configuration access, audit filters, password confirmation, backup create/download/typed recovery/history, no page errors, desktop/mobile overflow checks |
| CU09–14 Chromium fixture | Recovery/reset and full candidate create/edit/upload/authorize/submit/admin approve/publish regression pass, including malformed institutional-response fallback |
| Screenshots | Settings and backups at 1440×1000 and 390×844; inspected desktop/mobile, corrected native control styling to existing tokens and inspected resulting captures |
| Impeccable detector | `[]` for changed interface targets; context was reused, not rerun |
| Unsafe no-config test execution | Bootstrap rejects development-like environment/DB/URL before Laravel/database setup |
| Normal PHPUnit with inherited development-like variables | Forced safe values win; HealthEndpointTest passes (1 test, 2 assertions) with `--network none` |

The browser checks use mocked API contracts, **not live-backend E2E**. Backend feature/integration tests execute real SQLite/PostgreSQL persistence and real PostgreSQL client tools. No parallel-load stress, physical-device certification or live environment/SMTP exercise is claimed.

### Backup integration evidence

`BackupsTest::test_real_create_restore_verify_preserves_source_and_excludes_credentials` creates a real private academic file and encrypted login event in a disposable source fixture, creates an encrypted archive, decrypts/inspects its manifest and row data, and verifies password/remember/session/cache/token/queue data and application keys are excluded. It performs a known-ID typed API restore, asserts isolated row/file verification, reads the recovered document checksum, decrypts recovered audit-IP ciphertext with the matching application key, downloads the encrypted archive with private/no-store headers and inspects immutable operation history. Source product metadata and active account remain unchanged; source audit/backup metadata is intentionally appended.

`test_real_adapter_recovers_to_dedicated_target_and_checks_all_rows` independently exercises real schema capture/import/verification. PostgreSQL uses `/usr/bin/pg_dump` and `/usr/bin/pg_restore`, pre-data/post-data restore, bound row inserts, constraint installation and sequence reset on a separate server. SQLite creates a new private recovery database and checks row data/foreign keys.

The client version check returned `pg_dump (PostgreSQL) 17.12`; disposable servers use PostgreSQL 17.6, with the same supported major version.

Negative coverage includes anonymous/non-admin denial, recent-password expiry/wrong password/throttle, unknown UUID, typed confirmation, rejected external parameters, disabled recovery, missing archive key/document, wrong archive/application key, encrypted-archive tampering, current source host rejection, archive traversal/symlink entries, and database-enforced immutable evidence. Audit tests also prove credential redaction, actor attribution, authorization and domain rollback when auditing fails. Publication/reset/export regressions remain in the full suites.

## Exact executed commands

PowerShell from the project root. Passwords below are disposable fixture values, not development credentials.

```powershell
docker build --quiet -f backend/Dockerfile.test -t p2-cu15-18-test:local backend
docker run --rm --network none p2-cu15-18-test:local php vendor/bin/phpunit
docker run --rm --network none p2-cu15-18-test:local php vendor/bin/pint --test
docker run --rm --network none p2-cu15-18-test:local /usr/bin/pg_dump --version

docker network create --internal p2-cu15-18-isolated
docker run --detach --name p2-test-postgres --network p2-cu15-18-isolated --tmpfs /var/lib/postgresql/data -e POSTGRES_DB=p2_throwaway_test -e POSTGRES_USER=p2_test -e POSTGRES_PASSWORD=p2_disposable_only postgres:17.6-alpine
docker run --detach --name p2-recovery-postgres --network p2-cu15-18-isolated --tmpfs /var/lib/postgresql/data -e POSTGRES_USER=p2_recover -e POSTGRES_PASSWORD=p2_recovery_fixture postgres:17.6-alpine
docker run --rm --network p2-cu15-18-isolated -e P2_DISPOSABLE_PG=1 -e DB_USERNAME=p2_test -e DB_PASSWORD=p2_disposable_only p2-cu15-18-test:local php vendor/bin/phpunit -c phpunit.pgsql.xml

npm --prefix frontend run lint
npm --prefix frontend run build
docker build --quiet -f frontend/Dockerfile.verify -t p2-cu15-18-browser:local frontend
docker run --name p2-cu15-18-browser-checked --network none p2-cu15-18-browser:local node tests/governance-browser.mjs
docker run --rm --network none p2-cu15-18-browser:local node tests/publication-browser.mjs

docker run --rm --network none -e APP_ENV=local -e DB_CONNECTION=pgsql -e DB_DATABASE=development -e DB_URL=pgsql://invalid p2-cu15-18-test:local php vendor/bin/phpunit --no-configuration --bootstrap tests/bootstrap.php tests/Unit
docker run --rm --network none -e APP_ENV=local -e DB_CONNECTION=pgsql -e DB_DATABASE=development -e DB_URL=pgsql://invalid p2-cu15-18-test:local php vendor/bin/phpunit --filter HealthEndpointTest
```

The no-config command intentionally fails closed; it is not a passing suite. Source normalizers used the isolated image's Pint, with writable binds limited to source/test/config/migration files/directories (never `.env`, cache, storage or databases), before final image/check execution. The last source-normalizer invocations were:

```powershell
docker run --rm --network none --mount "type=bind,source=$($PWD.Path)/backend/app,target=/app/app" p2-cu15-18-test:local php vendor/bin/pint app
docker run --rm --network none --mount "type=bind,source=$($PWD.Path)/backend/bootstrap/app.php,target=/app/bootstrap/app.php" --mount "type=bind,source=$($PWD.Path)/backend/tests,target=/app/tests" p2-cu15-18-test:local php vendor/bin/pint bootstrap/app.php tests
```

### Isolation and unchanged development/P1 evidence

- Existing `tests/bootstrap.php`, `DatabaseSafety.php`, `TestCase.php`, `phpunit.xml` and `phpunit.pgsql.xml` guards were preserved. The source test driver still requires forced memory SQLite or explicit `P2_DISPOSABLE_PG=1` with exact throwaway host/database. Recovery uses its own additionally guarded adapter, not a weakened default test connection.
- Test image context remains source-allowlisted; no `.env`, live SQLite files, cached runtime config, academic storage or development dependencies are copied into it. Runtime containers have no development mounts. Browser/SQLite checks use `--network none`.
- Both PostgreSQL containers were created by this thread on the newly created internal network. `docker inspect` showed no host/named mounts, `HostConfig.Tmpfs={"/var/lib/postgresql/data":""}`, no published ports and only `p2-cu15-18-isolated` membership. Source and recovery have distinct server addresses.
- No Compose commands, running-development service operations, live migrations/seeders, Git writes, P1 operations, `.env` edits, logo writes or protected-path edits were performed. This is execution-scope evidence; no live database was queried to assert a before/after hash.
- Successful/failed recovery databases lived only on the temporary recovery server's tmpfs; source files/archives lived only in disposable test clients. Removing these test containers/network removes those fixtures. Test images remain reusable locally. Screenshots were copied only to the approved external temporary directory.

## Exact changed manifest for this continuation

The repository was already untracked before CU09–14, so a Git diff cannot distinguish this writer's changes. Paths below are this CU15–18 continuation's authored/modified scope; earlier work is preserved.

### Backend

- `backend/config/governance.php`
- `backend/config/filesystems.php`
- `backend/database/migrations/2026_11_17_000001_create_governance_tables.php`
- `backend/app/Models/BackupRun.php`
- `backend/app/Models/InstitutionalSetting.php`
- `backend/app/Services/ActionAuditService.php`
- `backend/app/Services/InstitutionalSettingsService.php`
- `backend/app/Services/NavigationMenuService.php`
- `backend/app/Services/RepositoryMetricsService.php` — separate allowlisted page keys for the new admin screens
- `backend/app/Services/BackupArchiveService.php`
- `backend/app/Services/BackupSnapshotAdapter.php`
- `backend/app/Services/BackupService.php`
- `backend/app/Http/Middleware/AuditMutation.php`
- `backend/app/Http/Middleware/RequireRecentPassword.php`
- `backend/app/Http/Controllers/Api/GovernanceController.php`
- `backend/app/Http/Controllers/Api/BackupController.php`
- `backend/app/Providers/AppServiceProvider.php`
- `backend/bootstrap/app.php`
- `backend/routes/api.php`
- `backend/routes/console.php`
- `backend/lang/es/validation.php`
- `backend/Dockerfile`
- `backend/Dockerfile.test`
- `backend/tests/Feature/GovernanceTest.php`
- `backend/tests/Feature/BackupsTest.php`
- `backend/tests/Feature/NavigationMenuTest.php` — expected admin menu includes fixed/new entries
- `backend/tests/Unit/BackupArchiveSafetyTest.php`

### Frontend

- `frontend/src/InstitutionalContext.tsx`
- `frontend/src/institutional-store.ts`
- `frontend/src/GovernanceSettings.tsx`
- `frontend/src/ActionAudit.tsx`
- `frontend/src/BackupAdministration.tsx`
- `frontend/src/governance.css`
- `frontend/src/App.tsx`
- `frontend/src/main.tsx`
- `frontend/src/RepositoryFooter.tsx`
- `frontend/src/LoginForm.tsx`
- `frontend/src/PublicPortal.tsx`
- `frontend/src/PublicProductDetail.tsx`
- `frontend/src/PasswordRecovery.tsx`
- `frontend/tests/governance-browser.mjs`
- `frontend/tests/publication-browser.mjs` — diagnostic reporting for fixture page errors

### Documentation

- `README.md`
- `docs/use-cases-and-access.md`
- `docs/technical-guide.md`
- `docs/user-guide.md`
- `docs/backup-and-recovery.md`
- `docs/p2-cu15-18-verification.md`

The frontend build regenerates ignored `frontend/dist/` assets. Supplied logo/PDF, `inf513-proyecto1/`, `.agents/`, `.atl/`, `skills-lock.json` and `.env` are not in this change manifest.

## Findings resolved during execution

- Symfony streamed responses need `headers->set`, not Laravel-only `header`; backup BinaryFileResponse needs explicit `setPrivate`.
- PostgreSQL recovery retains the new database's default public schema; the generated pre-data snapshot expects it.
- Malformed settings data `[]` has an inherited `.values()` function. The provider now checks plain object/string fields and copies values rather than treating an array method as a React state updater. Existing browser regression exercises fallback.
- New admin screens get their own page keys rather than being incorrectly counted as report visits.
- Rate-limit responses and unknown model-bound records use neutral Spanish API feedback without exposing model internals; the unknown-backup response is feature-tested.
- One transient Docker extraction-cache error cleared on an ordinary build retry. No Docker prune, global repair, restart or live-resource manipulation was used.

## Skill resolution and remaining operator decisions

Reused all five already-read exact skill paths from this thread: `work-unit-commits`, `cognitive-doc-design`, `interface-design`, `impeccable`, `emil-design-eng`. No redundant context initialization. Craft-floor was read immediately before UI batches; existing institutional red/navy controls/tokens were retained, screenshots inspected, documentation kept in English and UI/errors in professional Spanish. No SDD, agents, staging, commits or lifecycle/review orchestration.

Institutional approval remains necessary for retention/legal holds, off-host evidence/archive/catalogue and key custody, recovery-server operations, source-loss bootstrap and live cutover. Runtime backup/recovery credentials/keys were not configured in the user's environment. New functionality is implemented and verified in disposable fixtures; these operational boundaries are not implied production readiness.

## Test-resource cleanup

Only containers/network created by this continuation were removed:

```powershell
docker rm -f p2-test-postgres p2-recovery-postgres p2-cu15-18-browser p2-cu15-18-browser-final p2-cu15-18-browser-verified p2-cu15-18-browser-checked
docker network rm p2-cu15-18-isolated
```

No development resource names or volumes were targeted. Test images remain locally available; fixture databases and archive/recovery files were ephemeral.
