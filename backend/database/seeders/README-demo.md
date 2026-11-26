# P2 local demonstration data

Use the demo dataset only in the P2 local environment. All demo accounts, records, contributors, organizations, publication evidence, and PDF content are fictitious.

## Seed or browse

In PowerShell, set a transient password and run the guarded seeder:

```powershell
$env:DEMO_DATA_ENABLED = '1'
$env:DEMO_SEED_PASSWORD = Read-Host 'Temporary local demo password'
docker compose exec -e DEMO_DATA_ENABLED -e DEMO_SEED_PASSWORD api php artisan db:seed --class=P2DemoSeeder
Remove-Item Env:DEMO_DATA_ENABLED, Env:DEMO_SEED_PASSWORD
```

The seeder also refuses to run unless `APP_ENV=local`. Do not put the password in source control, `.env`, logs, or this document. Existing demo users keep their original password on reruns; demo content is inserted only when its reserved key is absent.

The coordinator is split into users, taxonomies, portal, catalog/documents, and research/extension seeders. No reset or delete operation is provided. To browse, open the P2 frontend and use the demo account email supplied for the local preview.

Open `http://localhost:8081` to browse the site. Sign in at `/login` with `demo.admin@example.test` for administration or `demo.teacher@example.test` / `demo.student@example.test` for their respective views, using the temporary password created for this local preview.

The published sample has a locally generated text-only PDF stored on the configured private academic disk. Its release authorization row is explicitly marked as fictitious local test evidence and has no legal effect. The dataset creates no metric/event rows.
