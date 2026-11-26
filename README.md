# Academic Repository

Academic repository for research, extension, linkage and academic production. Start the React frontend, Laravel API and PostgreSQL with [Docker Compose](#start-with-docker-compose) or [run them natively](#start-without-docker).

## Start with Docker Compose

Requirements: Docker Desktop or Docker Engine with Compose v2 and port `8081` available. Run from the repository root in PowerShell.

```powershell
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
```

Set `APP_URL` and `FRONTEND_ORIGIN` to `http://localhost:8081` in `backend/.env`. Compose uses `POSTGRES_*` to configure the local database and connects the API to `DB_HOST=db`. Keep an existing database's credentials; choose a private password before initializing a new one.

**Only if `APP_KEY` is blank on a new installation**, build the API image and generate a key:

```powershell
docker compose --env-file backend/.env build api
docker compose --env-file backend/.env run --rm --no-deps -T api php artisan key:generate --show
```

`--show` prints the key without writing the file. Save it privately as `APP_KEY` in `backend/.env` before starting the stack. Preserve the existing key when updating or moving an installation; changing it can make encrypted data unreadable.

```powershell
docker compose --env-file backend/.env up -d --build
docker compose --env-file backend/.env exec -T api php artisan migrate --force
```

Open <http://localhost:8081>. Startup does not run migrations or seed accounts. The migration command applies pending migrations without resetting the database.

## Start without Docker

Install PHP 8.3 or newer, Composer 2, Node.js 22.12 or newer with npm, and PostgreSQL (Compose uses 17). Enable `pdo_pgsql` and PHP's usual Laravel extensions, including `mbstring`, `openssl`, `fileinfo`, DOM/XML and `session`. Enable `zip` and install `pg_dump` and `pg_restore` compatible with your PostgreSQL server if you use PostgreSQL backups. Enable `xmlwriter` for the PHP test suite.

Create a local PostgreSQL database and a dedicated login role with permission to run migrations in its schema. Copy `backend/.env.example` to `backend/.env` if the file is absent. Set `DB_CONNECTION=pgsql` and the `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME` and `DB_PASSWORD` for the native database. `POSTGRES_*` only configures Compose. For the local browser origin, set:

```dotenv
APP_URL=http://127.0.0.1:5173
FRONTEND_ORIGIN=http://127.0.0.1:5173
SANCTUM_STATEFUL_DOMAINS=127.0.0.1:5173
SESSION_SECURE_COOKIE=false
```

In the first terminal, from the repository root:

```powershell
cd backend
composer install
composer check-platform-reqs
php artisan config:clear
# Run key:generate only on a new installation with a blank APP_KEY.
php artisan key:generate
php artisan migrate
php artisan serve --host=127.0.0.1 --port=8000
```

In a second terminal, from the repository root:

```powershell
npm --prefix frontend ci
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open <http://127.0.0.1:5173>. Vite forwards `/api` and `/sanctum` to `http://127.0.0.1:8000`; keep requests on the frontend origin so Sanctum's session cookies work. If the API listens elsewhere, set `API_PROXY_TARGET` in the shell that starts Vite. See [private uploads and server deployment](#private-uploads-and-server-deployment) for disk and request limits.

## Language and timezone

Laravel uses `APP_LOCALE=es` and `APP_FALLBACK_LOCALE=es`. `APP_DISPLAY_TIMEZONE=America/La_Paz` controls calendar rules such as audit date filters and the current production year. The frontend formats dates using `es-BO` and `America/La_Paz` by default, independent of the browser's timezone. Compose maps `FRONTEND_LOCALE` and `APP_DISPLAY_TIMEZONE` to the frontend. For native overrides, set the public `VITE_APP_LOCALE` and `VITE_APP_TIMEZONE` values in `frontend/.env.local` before starting Vite or building the frontend. Keep the frontend timezone aligned with `APP_DISPLAY_TIMEZONE`. Never put secrets in `VITE_*` variables.

Laravel's PHP runtime and its PostgreSQL connections remain in UTC. Existing `timestamp without time zone` values are UTC; changing the persistence clocks would reinterpret old timestamps or change SQL-generated defaults. This configuration applies only to Laravel's connections and does not change an external PostgreSQL server's global timezone or rewrite rows. Research and extension dates represent calendar days and are never shifted between timezones.

## Local demo accounts

After starting the services and running migrations, opt in explicitly:

```powershell
docker compose --env-file backend/.env exec -T -e DEMO_ACCOUNTS_ENABLED=1 api php artisan db:seed --class=LocalDemoAccountsSeeder --force
```

For a native setup, run `php artisan db:seed --class=LocalDemoAccountsSeeder` from `backend/` with `DEMO_ACCOUNTS_ENABLED=1` set in that process's environment. Use a disposable local database.

With `APP_ENV=local`, this creates any missing accounts with password `Demo123`:

| Email | Role |
| --- | --- |
| `adminsuper@test.com` | `administrator` |
| `admin@test.com` | `administrative_staff` |
| `docente@test.com` | `teacher` |
| `estudiante@test.com` | `student` |

The opt-in applies to this command only. The seeder skips non-local environments and does not modify existing accounts, passwords, roles or active status. Consequently, if an email already exists, the listed password and role may not apply. Repeating the seeder is safe for these accounts. Omit the seeder command to skip demo accounts; doing so does not remove accounts created earlier.

**Security:** These public credentials are only for isolated local demos. `APP_ENV=local` alone does not prevent network access or make real data safe. Never use local mode with a real or externally accessible deployment.

## Private uploads and server deployment

Student and other academic uploads use Laravel's `academic_private` local disk. Files live on the server at `backend/storage/app/private/academic/products/<product-id>/`; PostgreSQL stores their metadata and relative paths. Downloads go through Laravel and its access rules, including for documents released to the public catalog.

For native local uploads, set `upload_max_filesize=20M` and `post_max_size=24M` in the PHP CLI configuration (`php --ini`). For a production deployment:

1. **Prepare PostgreSQL and the environment.** Enable `pdo_pgsql` for PHP CLI and the web runtime. On the target PostgreSQL server, create a dedicated login role and a database it owns, or grant the role the database and schema permissions needed for Laravel migrations. Create `backend/.env` from `backend/.env.example`, then replace the deployment placeholders:

   ```dotenv
   APP_NAME=AcademicRepository
   APP_ENV=production
   APP_DEBUG=false
   APP_KEY=
   APP_URL=https://repository.example.org
   FRONTEND_ORIGIN=https://repository.example.org
   SANCTUM_STATEFUL_DOMAINS=repository.example.org
   SESSION_SECURE_COOKIE=true
   DB_CONNECTION=pgsql
   DB_HOST=127.0.0.1
   DB_PORT=5432
   DB_DATABASE=replace-with-database
   DB_USERNAME=replace-with-app-role
   DB_PASSWORD=
   ```

   Use `127.0.0.1` for PostgreSQL on the same host; for a remote database, set `DB_HOST` to its actual DNS name or IP and configure the required TLS settings, including `DB_SSLMODE`. Fill `DB_PASSWORD` in the server's environment file. `POSTGRES_*` is only for local Compose. Keep the existing `APP_KEY` when moving an installation; run `php artisan key:generate` from `backend/` only for a new installation with an empty key.

2. **Serve the app and persist uploads.** Install production PHP dependencies with `composer install --no-dev --optimize-autoloader` in `backend/`. Build the frontend with `npm --prefix frontend ci` and `npm --prefix frontend run build` from the repository root. Serve `frontend/dist` as the SPA and route `/api` and `/sanctum` to Laravel through `backend/public/index.php` on the same HTTPS origin. Use `backend/public` as Laravel's document root. Give the PHP service account write access to `backend/storage` and `backend/bootstrap/cache`. Keep `backend/storage` on persistent disk across releases and back it up alongside PostgreSQL. Never link or alias `storage/app/private` into a public web root. Laravel's `storage:link` only exposes `storage/app/public` and is unnecessary for academic uploads.

3. **Set request limits and migrate.** In the PHP configuration used by the web runtime (for example, PHP-FPM), set `upload_max_filesize=20M` and `post_max_size=24M`. Set any web server or reverse proxy request-body limit to at least 24 MiB (for example, Nginx `client_max_body_size 24m;`) so multipart overhead fits, then reload the applicable services. From `backend/`, rebuild any cached configuration with `php artisan config:cache` before running `php artisan migrate --force` against the configured database.

## Checks

Run backend tests with `pdo_sqlite` enabled, using the default in-memory SQLite configuration. Never pass development database settings to the test suite.

```powershell
Push-Location backend
php vendor/bin/phpunit
Pop-Location
npm --prefix frontend run lint
npm --prefix frontend run build
docker compose --env-file backend/.env config --quiet
```

Account recovery requires configured SMTP and trusted `FRONTEND_ORIGIN`. Dissemination uses a provisional declaration requiring institutional legal/all-author validation. Current restricted publications keep metadata public; their files remain owner/admin-only. Existing published records are backfilled consent-unverified with public downloads blocked.

Backups require an independent archive encryption key; matching application-key custody is required for encrypted audit data. Recovery defaults disabled and only validates into a generated isolated database/file sandbox. It never performs live cutover. The source catalogue and keys must be preserved separately. Audit/backup retention horizons require institution-approved operator procedures; no automatic evidence destruction is implemented.

Local data persists in named `postgres_data` and `laravel_storage` volumes. `docker compose down --volumes` permanently removes those local database and uploaded-file volumes.
