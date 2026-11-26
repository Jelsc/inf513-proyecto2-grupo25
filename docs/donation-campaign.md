# Run the digitization campaign in Stripe test mode

The P2 campaign is optional and independent of reading, downloading, or publishing academic works. It accepts **no real money**. The repository does not collect donor identity or card data; Stripe hosts the test form. This integration does not establish merchant, settlement, or fundraising availability in Bolivia.

## Campaign workflow

1. Active administrative staff and master administrators can open **Campaña de digitalización**, save a purpose and USD goal, and publish the campaign.
2. Anyone can open it from **Acerca del repositorio**, including visitors and members who have not signed in. Drafts are not public. A published campaign shows its purpose, goal, and gross confirmed test progress.
3. A published goal can change. The original append-only action audit stores the previous and new amounts and the actor's institutional account number. The campaign view shows this narrow evidence to both administrator roles without exposing unrelated audit or payment data. The published purpose cannot be edited.
4. Closing is permanent. Previously issued Stripe sessions can still finish before they expire; signed confirmations for them still count. The closed campaign remains publicly readable with no new checkout action.

## API and default limits

All paths are relative to `/api`. Amounts crossing the API or persisted in the database are integer USD cents.

| Method and path | Contract |
|---|---|
| `GET /portal/donation-campaign` | Public; `data: null` for a draft; never exposes donor/session/event details. |
| `POST /portal/donation-campaign/checkout` | Public; `{ "amount_minor": 100 }` returns `201` and only `checkout_url` when available. Same-origin browser calls use the existing anonymous Sanctum CSRF cookie, not a login. |
| `GET /admin/donation-campaign` | Active staff or master; campaign with optimistic `version` and recovered read-only indicator. |
| `PATCH /admin/donation-campaign` | Same roles; `{ version, goal_minor, purpose }` in draft, `{ version, goal_minor }` after publication. |
| `POST /admin/donation-campaign/{publish\|close}` | Same roles; `{ version }`. Stale or unavailable lifecycle action returns `409`. |
| `GET /admin/donation-campaign/goal-history?page=1` | Same roles; 20 newest-first narrow audit rows per page. |
| `POST /webhooks/stripe-donations` | Signed Stripe account snapshot events only. Accepted and deliberately ignored events return `204`. Invalid signature or payment mismatch returns `400`; temporarily unlinked known sessions return `503` for retry. |

There is one campaign. A test donation is USD 1–500; a goal is USD 1–1,000,000. Checkout requests are limited to five per minute per visitor IP or authenticated account. The demo admits at most 250 attempts total (including pending, abandoned, and failed attempts) to bound the anonymous ledger; there is no API to reset the limit or erase ledger evidence. Stripe sessions are requested with a 35-minute expiry, and a checkout URL is not issued until its provider ID is stored. A last availability check prevents issuing a new link when close wins while creation is in flight.

### What confirms an amount

Only a Stripe test-mode `checkout.session.completed` snapshot with `status=complete` and `payment_status=paid` can confirm a ledger row. The endpoint authenticates the exact raw payload's timestamped `v1` HMAC (five-minute tolerance), then verifies mode, explicit card method, currency, exact total, both local references, linked test Session ID, and a unique Payment Intent. The same session/intent can confirm at most once; database uniqueness constraints and the existing backup/write mutex protect concurrent writes. The repository does not store raw events, provider response bodies, checkout URLs, card details or email.

Only the synchronous `card` payment method is offered, with Adaptive Pricing disabled to keep amounts in USD. Delayed methods, refunds, disputes, tax receipts, and net settlement are out of scope; there is no refund command or API, and `charge.refunded` deliberately does not change the displayed **gross simulated** progress. The return and cancel URLs carry no donation identifiers and do not change payment state. Checkout and webhook outputs contain no keys or raw provider errors.

## Operator-only configuration

| Setting | Meaning |
|---|---|
| `DONATIONS_TEST_ENABLED` | Defaults to `false`. Explicitly enable only after independent review in an approved sandbox. |
| `DONATIONS_STRIPE_TEST_KEY` | A test-only secret or restricted test key; live keys are rejected before any outbound request. |
| `DONATIONS_STRIPE_TEST_SIGNING_SECRET` | Signing secret for the same sandbox's account-level snapshot webhook. Do not reuse it across endpoints or environments. |
| `FRONTEND_ORIGIN` | Trusted origin with no path, credentials, query or fragment. Use HTTPS outside localhost. |

Configure these values through the existing operator environment, never through a staff form, API request, or source control. The pinned Checkout REST API version is `2026-10-28.endive`; select that version for a matching Stripe account snapshot endpoint and subscribe only to `checkout.session.completed`. Test keys and test endpoint secrets are provisioned separately by an authorized operator, if an eligible sandbox already exists. No Stripe account, endpoint, or external Checkout Session is created by the verification procedure; test fixtures intercept requests and sign local payloads.

## Backup, recovery, and rollback

The migration adds `donation_campaigns` and `campaign_donations`. Both enter the existing encrypted archive inventory and exact-row checks. Recovery explicitly marks the restored campaign read-only, keeps its historical progress/evidence, and rejects new checkouts, campaign writes and webhook confirmations even if test settings are present. A snapshot is **not** Stripe reconciliation, and no provider configuration, credentials, or URLs are backed up.

Older archives retain their stricter original schema contract and are rejected by the new source build. Keep the pre-migration source release and matching archive catalogue/keys available for isolated validation of older archives; do not weaken the fingerprint check or restore over the source. Keep encrypted archives for each schema version. An application-only rollback to an older backup adapter on the new database would omit the donation rows, so it is not safe. Turn off test checkout first, retain the tables and audit evidence, and use a reviewed forward fix or full application/schema rollback only after separately preserving and verifying the ledger. A migration down destroys those donation tables and is not an operational rollback plan.

Before any deployment, obtain independent native review of payment and authorization changes against an approved Git baseline, verify a matching pre-migration backup, plan the additive migration and new archive, and keep test checkout off until explicitly approved. No production database migration, account operation, real transaction, or live service change is part of this source work.
