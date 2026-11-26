# Technical guide

## Architecture

The system separates three responsibilities:

1. **Presentation:** React + TypeScript provides public and authenticated interfaces. Laravel routes/controllers form the HTTP presentation boundary and serialize JSON.
2. **Business/application:** Laravel services own use-case orchestration, authorization and business invariants. Client-side visibility is never authorization.
3. **Data:** Eloquent models/repositories persist to PostgreSQL. Private uploaded files use Laravel's private storage disk.

```mermaid
flowchart LR
  Browser[React + TypeScript] -->|JSON / Sanctum session| API[Laravel routes and controllers]
  API --> Services[Application services and policies]
  Services --> Repositories[Repositories and Eloquent models]
  Repositories --> DB[(PostgreSQL)]
  Services --> Files[(Private file storage)]
```

## Main relationships

```mermaid
erDiagram
  USERS ||--o{ ACADEMIC_PRODUCTS : owns
  PRODUCT_TYPES ||--o{ ACADEMIC_PRODUCTS : classifies
  RESEARCH_LINES ||--o{ ACADEMIC_PRODUCTS : categorizes
  SUBJECT_AREAS ||--o{ ACADEMIC_PRODUCTS : categorizes
  ACADEMIC_PRODUCTS ||--o{ ACADEMIC_AUTHORS : credits
  ACADEMIC_PRODUCTS ||--o{ ACADEMIC_PRODUCT_FILES : attaches
  ACADEMIC_PRODUCTS ||--o{ ACADEMIC_PRODUCT_REVIEW_EVENTS : tracks
  RESEARCH_LINES ||--o{ RESEARCH_PROJECTS : classifies
  RESEARCH_PROJECTS ||--o{ RESEARCHERS : credits
  EXTENSION_TYPES ||--o{ EXTENSION_RECORDS : classifies
  USERS ||--o{ RESEARCH_PROJECTS : owns
  USERS ||--o{ EXTENSION_RECORDS : owns
```

Author names and researcher/participant names are ordered record-level credited entities, not necessarily user accounts. News currently has no persisted author relation. `navigation_items.roles` is a JSON role allowlist; route keys are a finite server/client allowlist. Menu records change visible label/order/visibility only; API policies remain authoritative.

## Bootstrap and provisioning

1. Install Docker Desktop/Engine with Compose v2; verify ports `8081` and internal PostgreSQL `5432` are available.
2. Run `scripts/bootstrap.ps1` from PowerShell. It creates `.env` from `.env.example` only when missing, generates `APP_KEY` only when absent, builds/starts services and migrates.
3. Provision the first administrator by setting `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD` in untracked `.env`, then run `docker compose exec api php artisan db:seed`. Use a unique password (12+ characters) and remove the provisioning password afterward.
4. Open <http://localhost:8081>. Subsequent teacher/student account management is administrator-only.

Never use example database credentials in a shared deployment. Configure production secrets outside source control, disable debug mode, terminate TLS at the deployment edge, and align the frontend origin with Sanctum stateful domains.

## API map

All paths are prefixed `/api`. Authentication uses first-party Sanctum session cookies and CSRF protection.

| Endpoint group | Main endpoints | Access |
|---|---|---|
| Health and navigation | `GET /health`, `GET /navigation-menu` | Public; menu filtered by current role/visitor |
| Authentication | `POST /login`, `POST /logout`, `GET /user` | Login public; logout/identity authenticated |
| Portal/news | `GET /portal/home`, `GET /portal/news/{slug}` | Public published content |
| Public product discovery | `GET /portal/products`, `/portal/product-filters`, `/portal/products/{code}`, `/portal/products/{code}/file` | Published content only |
| Catalog/files/workflow | `/catalog/products`, product files/history/submit/revise | Active authenticated owner or administrator |
| Editorial | `/admin/catalog/review-queue`, product observe/reject/approve/publish | Administrator |
| Research/extension | `/research/projects`, `/extension/records`, `/extension/types` | Active authenticated owner/admin; type administration restricted |
| News/user administration | `/admin/news`, `/admin/users` | Administrator permissions |
| Reports/metrics | `GET /admin/reports`, `/metrics/page-visits` | Reports administrator-only; allowlisted counter public/rate-limited |

Exact request/response validation is defined in Laravel routes, controllers and feature tests. Validation and API errors are returned in Spanish where user-facing.

## Persistence, backup and deployment assumptions

- Compose persists PostgreSQL data in `postgres_data` and uploaded files in `laravel_storage`.
- `docker compose down` preserves volumes. `docker compose down --volumes` deletes local data and is destructive.
- Back up both PostgreSQL and private uploaded files together; restore both to a consistent point. No automated off-host backup or object-storage replication is currently configured.
- Local private file storage is a single-host deployment assumption. For multi-instance deployment, select shared private object storage and configure `ACADEMIC_FILES_DISK` before scaling.
- Tests must use the disposable image below. Never invoke tests, migrations or seeders on a running development Compose API/database. No `.env`, development network or volume is passed to the test image.

## Verification commands

```powershell
docker build -f backend/Dockerfile.test -t p2-cu09-14-test:local backend
docker run --rm --network none p2-cu09-14-test:local php vendor/bin/phpunit
docker run --rm --network none p2-cu09-14-test:local php vendor/bin/pint --test app routes tests database/migrations config/publication.php lang/es/validation.php
npm --prefix frontend run lint
npm --prefix frontend run build
```

### Fail-closed test isolation

`phpunit.xml` forces `APP_ENV=testing`, SQLite `:memory:`, empty `DB_URL`, trusted test origins and array mail. `tests/bootstrap.php` rejects unsafe environment values and cached config before Laravel boots. `Tests\TestCase::createApplication` checks resolved configuration before `RefreshDatabase` setup. A no-config PHPUnit invocation is rejected unless explicitly configured safely. `DatabaseSafetyTest` checks rejection behavior.

For PostgreSQL, use only `phpunit.pgsql.xml` with `P2_DISPOSABLE_PG=1`. The guard requires the exact database `p2_throwaway_test` and host `p2-test-postgres`. Create a separate internal Docker network and a fresh PostgreSQL container using tmpfs storage, no host ports and no volumes; connect only its test client. Remove that container/network after integration. See [verification receipt](p2-cu09-14-verification.md) for exact executed commands. The existing metrics trigger's driver guard remains intact.

### Publication persistence and API

The additive migration `2026_11_16_000001_create_publication_lifecycle.php` creates `product_releases`, `publication_authorizations`, `publication_requests`, and `release_review_events`, adds product current-release/revision and candidate-file references, and batch-backfills existing published products. It does not reinterpret upload numbers or fabricate consent. Database triggers enforce append-only evidence and immutable released metadata/file/product/number references on SQLite and PostgreSQL. State/mode fields remain lifecycle-controlled; legacy mode can be verified once by the owner.

`PublicationService` enforces owner/admin rules and product-first locking. `PublicationRepository` captures/applies metadata and centralizes public-file eligibility. Current product metadata is the public/search projection. Candidate metadata is separate JSON until publication. Accepted corrections update that projection with before/after request snapshots and a revision increment; they never rewrite released snapshot content. Historical author names are plain snapshot strings independent of replaced author rows.

Authenticated product-relative endpoints: `GET publication`, `POST authorization`, `POST releases`, `PATCH releases/{id}`, `POST releases/{id}/file`, `POST releases/{id}/{submit|revise|observe|reject|approve|publish}`, `POST publication-requests`, `POST publication-requests/{id}/decision`, `POST withdraw`. Route action allowlists, request validation, account middleware and service authorization are all required. Requests are owner-only; decisions/admin withdrawal are admin-only and request self-review is forbidden. Existing CU1–CU8 routes remain available.

`ProductExportRepository` streams bounded keyset pages; `ProductExportService` escapes spreadsheet formulas. The CSV endpoint is admin-only and throttled. Private file download remains owner/admin-only, including restricted and historical documents. Anonymous download resolves only the current release's authorized public file; neither presenters nor routes expose old/restricted download URLs.

### Recovery deployment dependency

Configure a trusted `FRONTEND_ORIGIN` (for example the deployed web origin), SMTP transport/sender, TLS and Sanctum origins through deployment configuration. No `.env` was modified by this implementation. Password recovery uses Laravel's standard broker and hash/expiry/single-use validation, serializes redemption on the token row, uses a uniform acknowledgement even on delivery failure, rotates remember credentials and deletes database sessions. Database sessions are the supported persistent driver; other drivers need a revocation extension. No real mail is sent during verification. Transport failure is operationally logged; acknowledgement is not a delivery guarantee.

### Work-unit rollback boundaries

Recovery is isolated to its service/controller/config-provider hooks and screens. CSV is isolated to its repository/service/controller/route and reports component. Publication CU10–12–14 share one state/schema boundary: revert together with their presenters/file-service/workflow integration, UI and tests; dropping its schema would discard release/evidence/request history, so production rollback requires preserving/exporting those tables. Never use migration rollback or test reset on development data as a verification technique.

## Governance, configuration and controlled recovery (CU15–CU18)

The additive `2026_11_17_000001_create_governance_tables.php` migration creates append-only action/backup evidence, versioned institutional settings, operation locks and backup-run metadata. `AuditMutation` encloses significant HTTP mutations and successful audit insertion in one transaction. `AppServiceProvider` attributes saved core models; endpoint events cover raw-query publication operations and exports. Only allowlisted scalar state/version metadata is copied; password/token/body/IP values are excluded. Existing login-IP protection is unchanged.

`NavigationMenuService` restricts configured routes to a finite capability-safe map and appends an immutable administrator settings entry. Governance APIs validate labels, profiles, ordering and typed public institution fields; settings use optimistic version checks. React provider/components reuse the existing logo asset and replace repeated name/contact literals. Saving dispatches explicit menu/provider refresh events.

### New API groups

| Path (under `/api`) | Boundary |
|---|---|
| `GET institutional-settings` | Public safe projection only |
| `GET admin/action-audits` | Active admin; validated actor/action/outcome/date/page filters, max 50 rows |
| `GET admin/navigation`, `PATCH admin/navigation/{item}` | Admin; route identifiers are immutable; roles do not grant API access |
| `GET/PATCH admin/institutional-settings` | Admin; typed allowlist and version conflict protection |
| `POST admin/reauthenticate` | Admin session/current password, five-minute sensitive-operation window, throttle |
| `GET admin/backups`, `GET admin/backups/{uuid}/history` | Admin bounded lists/history |
| `POST admin/backups`, `GET admin/backups/{uuid}/download`, `POST admin/backups/{uuid}/restore` | Admin, recent password, throttle; known UUID and typed recovery confirmation |

The fixed `institutional_backups` disk is private/local/non-serving. PostgreSQL tool credentials exist only in child-process environment, never command arguments. Backup/recovery methods do not accept user SQL, executable names, destinations or file uploads. PostgreSQL recovery creates a generated database on an independent allowlisted server; source/target address comparison and generated private file sandbox prevent current/P1 replacement. See [backup runbook](backup-and-recovery.md) for exact content, schema/import validation, key custody, limits, maintenance and honest recovery boundaries.

### Source attribution and policy

Institutional defaults carry forward the already verified incumbent presentation in `LoginForm.tsx`, `PublicPortal.tsx` and `RepositoryFooter.tsx`: career/faculty, campus address and phone. University name/site use the existing UAGRM institutional identity and <https://www.uagrm.edu.bo>; the existing logo comment cites <https://www.uagrm.edu.bo/img/logo-88x707.png>. No asset was replaced or new contact claim invented. This implementation did not independently re-verify current contact availability; future administrative edits require institutional validation. `c_administracion@uagm.edu.com` is not seeded or published. Public policy defaults blank rather than inventing an official legal statement.

`AUDIT_RETENTION_DAYS` and `BACKUP_RETENTION_DAYS` set operator policy horizons, not automatic deletion. Append-only evidence cannot be edited/deleted through the API. Legal holds, archival/destruction, separate archive/application-key custody and live cutover remain separately authorized operator procedures.

CU15–18 verification uses `p2-cu15-18-test:local`, the same fail-closed PHPUnit bootstrap/XML, and two fresh PostgreSQL containers on `p2-cu15-18-isolated`: source `p2-test-postgres` and destination `p2-recovery-postgres`, both tmpfs-only with no host ports or development mounts. Exact commands/results/file scope are in [the CU15–18 receipt](p2-cu15-18-verification.md). Normalizers precede final checks. Production Dockerfile tool additions were source-only; no running development image/service was rebuilt or restarted.

## Digitization campaign

See the [test-only donation campaign contract and runbook](donation-campaign.md) for campaign roles, API and limits, Stripe verification, archive compatibility, and deployment gates.
