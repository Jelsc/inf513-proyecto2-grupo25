# P2 CU09–CU14 implementation and verification

Implemented as one sequential writer, with backend feature coverage for every new CU and UI for the complete candidate-publication flow. Existing CU1–CU8 tests remain in the full suites. No development database, Compose service, volume or `.env` was used for verification.

## Delivered behavior

| CU | Delivered | Operational/policy boundary |
|---|---|---|
| CU09 | Broker request/reset, uniform Spanish acknowledgement, endpoint/broker throttles, hashed expiring single-use tokens, strong confirmed password, inactive-account rejection, trusted-origin link, database-session/remember-token revocation, forgot/reset screens | SMTP and institutional sender must be configured; no real mail sent; non-database persistent session drivers require a revocation extension |
| CU10 | Owner all-author declaration, append-only actor/text/version/time/file/metadata evidence, public/restricted modes, centralized public-file gate, legacy-unverified backfill | Provisional legal wording/all-author evidence and metadata-public default require institutional confirmation |
| CU11 | Confirmed reasoned administrator withdrawal, owner request and independent approve/reject, retained files/history, public URL/search revocation | Restoration/appeals/retention periods not implemented |
| CU12 | Stable product code/ID; immutable metadata/author/file release snapshots; independent editable/uploadable/reviewable candidate; atomic current-release switch; complete owner/admin UI; authorized old-release history | No automatic public old-release downloads; one candidate at a time; latest candidate upload selects its primary file |
| CU13 | Admin-only validated year/type/line/status filters; keyset-streamed CSV; formula escaping; separate browser blob download | Export is bounded-memory but not a point-in-time transaction snapshot |
| CU14 | Owner allowlisted metadata proposal/reason/current-release/revision; independent admin decision; row locks, optimistic conflicts and before/after history; UI | Stale/non-current/withdrawn requests require resubmission; file/code/owner/status/classification changes are outside correction scope |

## Final checks

| Check | Result |
|---|---|
| Full SQLite suite | 63 tests: 62 passed, 1 PostgreSQL-only skip; 656 assertions |
| Full isolated PostgreSQL suite | 63 passed, 661 assertions, no skips; actual PostgreSQL driver asserted |
| Pint | Full source: 116 files pass after source normalization |
| Frontend lint | 0 errors; 2 existing `react(set-state-in-effect)` warnings in `App.tsx` identity/account loading |
| Frontend TypeScript/Vite build | Pass; 34 modules; JS 327.11 kB (91.30 kB gzip) |
| Chromium UI fixture | Recovery/reset; candidate create/edit/upload/authorization/submit; admin approve/publish; previous metadata unchanged; no page errors; no overflow at 1440×1000 and 390×844 |
| Screenshots | Recovery and candidate desktop/mobile captured in disposable browser container; inspected recovery desktop and candidate desktop/mobile; corrected lifecycle grid span and inspected final desktop |
| Impeccable detector | `[]` for changed UI targets at the implementation check; context loaded once |
| Unsafe no-config PHPUnit entrypoint | Rejected in bootstrap with nonzero exit before Laravel/database setup |
| Inherited development-like DB variables with normal PHPUnit XML | Forced isolated values win; HealthEndpointTest passes, 1 test/2 assertions, `--network none` |

Browser checks use a mocked API contract, not a live backend. Real API/database behavior is covered separately by both backend suites. Stale concurrency tests exercise revision conflicts and replay/non-current decisions; no parallel-load stress test was performed. No real device accessibility certification or live SMTP delivery test was performed.

### Exact verification commands

Executed from the project root (PowerShell). The PostgreSQL password below is a disposable fixture, not a development credential.

```powershell
docker build --quiet -f backend/Dockerfile.test -t p2-cu09-14-test:local backend
docker run --rm --network none p2-cu09-14-test:local php vendor/bin/phpunit
docker run --rm --network none p2-cu09-14-test:local php vendor/bin/pint --test

docker network create --internal p2-cu09-14-isolated
docker run --detach --name p2-test-postgres --network p2-cu09-14-isolated --tmpfs /var/lib/postgresql/data -e POSTGRES_DB=p2_throwaway_test -e POSTGRES_USER=p2_test -e POSTGRES_PASSWORD=p2_disposable_only postgres:17.6-alpine
docker run --rm --network p2-cu09-14-isolated -e P2_DISPOSABLE_PG=1 -e DB_USERNAME=p2_test -e DB_PASSWORD=p2_disposable_only p2-cu09-14-test:local php vendor/bin/phpunit -c phpunit.pgsql.xml

npm --prefix frontend run lint
npm --prefix frontend run build
docker build --quiet -f frontend/Dockerfile.verify -t p2-cu09-14-browser:local frontend
docker run --name p2-cu09-14-browser-final --network none p2-cu09-14-browser:local

docker run --rm --network none -e APP_ENV=local -e DB_CONNECTION=pgsql -e DB_DATABASE=development -e DB_URL=pgsql://invalid p2-cu09-14-test:local php vendor/bin/phpunit --no-configuration --bootstrap tests/bootstrap.php tests/Unit
docker run --rm --network none -e APP_ENV=local -e DB_CONNECTION=pgsql -e DB_DATABASE=development -e DB_URL=pgsql://invalid p2-cu09-14-test:local php vendor/bin/phpunit --filter HealthEndpointTest

docker rm -f p2-test-postgres p2-cu09-14-browser p2-cu09-14-browser-final
docker network rm p2-cu09-14-isolated
```

The no-config invocation is an expected rejection, not a passing suite. Test-image contexts explicitly allow source/manifests only: no `.env`, SQLite files, cached config, stored documents or development dependency directories. SQLite/browser runtime containers have no network. PostgreSQL uses only a newly created internal network, tmpfs storage, no published ports and no volume mounts. Test containers/network are removed after verification; locally built test images remain available.

Source normalizers ran before final checks. Pint used only disposable image dependencies; writable mounts were limited to backend source/test directories or individual source files, never storage/database/env files. Full-source normalization additionally sorted existing seeder imports; no seeder was executed on live data.

### Issues discovered and fixed during verification

- Sanctum test origin configuration and default view fixture were missing from the initial isolated image. Both are now explicit.
- Docker's inherited `$_SERVER` values can outrank PHPUnit-forced `getenv` values in Laravel. Bootstrap synchronizes both environment representations and checks resolved configuration before `RefreshDatabase`; explicit PG mode cannot silently fall back to SQLite.
- PostgreSQL `migrate:fresh` leaves trigger functions behind after dropping tables. New trigger functions use `CREATE OR REPLACE FUNCTION`; repeated suite migration is supported.
- SQLite migration rollback inside a fixture transaction can cascade through table rebuilding. The legacy test now invokes the actual migration backfill method on a pre-release-style record, without reversing the schema inside that test.
- Full-source Pint detected existing seeder import ordering; normalization changed imports only.

## Exact authored/modified files

All paths below are project-relative. The repository was already entirely untracked at session start, so Git diff cannot distinguish this task from the user's existing untracked project. This manifest records this writer's scope.

### Backend isolation and configuration

- `backend/Dockerfile.test`
- `backend/Dockerfile.test.dockerignore`
- `backend/phpunit.xml`
- `backend/phpunit.pgsql.xml`
- `backend/tests/bootstrap.php`
- `backend/tests/DatabaseSafety.php`
- `backend/tests/TestCase.php`
- `backend/config/publication.php`
- `backend/app/Providers/AppServiceProvider.php`
- `backend/routes/api.php`
- `backend/lang/es/validation.php`

### Backend features and migration

- `backend/app/Http/Controllers/Api/PasswordRecoveryController.php`
- `backend/app/Http/Controllers/Api/PublicationController.php`
- `backend/app/Http/Controllers/Api/ProductExportController.php`
- `backend/app/Models/ProductRelease.php`
- `backend/app/Models/PublicationRequest.php`
- `backend/app/Repositories/PublicationRepository.php`
- `backend/app/Repositories/ProductExportRepository.php`
- `backend/app/Repositories/AcademicProductRepository.php`
- `backend/app/Repositories/AcademicProductFileRepository.php`
- `backend/app/Repositories/AcademicProductWorkflowRepository.php`
- `backend/app/Services/PasswordRecoveryService.php`
- `backend/app/Services/PublicationService.php`
- `backend/app/Services/ProductExportService.php`
- `backend/app/Services/AcademicProductFileService.php`
- `backend/database/migrations/2026_11_16_000001_create_publication_lifecycle.php`
- `backend/database/seeders/DemoDataSeeder.php` — import-order normalization only

### Tests

- `backend/tests/Feature/PasswordRecoveryTest.php`
- `backend/tests/Feature/PublicationLifecycleTest.php`
- `backend/tests/Feature/AcademicProductEditorialWorkflowTest.php` — existing publish fixture explicitly declares authorization
- `backend/tests/Feature/PostgresMetricTriggerTest.php` — explicit integration entrypoint asserts actual driver; existing skip guard retained
- `backend/tests/Unit/DatabaseSafetyTest.php`
- `backend/tests/Unit/ProductCsvEscapeTest.php`
- `frontend/tests/publication-browser.mjs`
- `frontend/Dockerfile.verify`
- `frontend/Dockerfile.verify.dockerignore`

### Frontend and documentation

- `frontend/src/PasswordRecovery.tsx`
- `frontend/src/PublicationLifecycle.tsx`
- `frontend/src/ProductCsvExport.tsx`
- `frontend/src/publication.css`
- `frontend/src/App.tsx`
- `frontend/src/LoginForm.tsx`
- `frontend/src/catalog-types.ts`
- `frontend/src/ProductCatalog.tsx`
- `frontend/src/ProductEditorial.tsx`
- `frontend/src/PublicProductDetail.tsx`
- `frontend/src/RepositoryReports.tsx`
- `README.md`
- `docs/use-cases-and-access.md`
- `docs/technical-guide.md`
- `docs/user-guide.md`
- `docs/p2-cu09-14-verification.md`

Frontend build also regenerates ignored `frontend/dist/` output. Screenshots were copied only to the pre-approved external temporary directory, not project assets.

## Skill resolution

Read all five exact requested skill paths before code: `work-unit-commits`, `cognitive-doc-design`, `interface-design`, `impeccable`, `emil-design-eng`. Applied behavior-based work units without creating commits, progressive documentation, existing institutional red/navy Operate patterns, native labeled controls, inline errors/statuses and responsive checks. Impeccable context ran once; craft-floor was read immediately before UI-edit batches. Existing app implementation was visual authority; no product/design reinitialization or global tool updates were performed. No SDD, delegation, staging or commits.

## Remaining decisions

Confirm legal declaration wording and all-author authority proof; metadata-public policy for restricted documents; withdrawal retention/restoration/appeals; SMTP sender/origin configuration; allowed correction fields and how pending version candidates should account for subsequently approved metadata corrections. These are documented implementation defaults, not official institutional policy.
