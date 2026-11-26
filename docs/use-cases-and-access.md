# Use cases and access

This guide covers CU1–CU18 for P2. Product and editorial details marked **Implementation assumption** are current defaults, not confirmed institutional policy. Confirm pending items in [Open decisions](#open-decisions) with the instructor or institution.

## Access matrix

| Capability | Visitor | Student | Teacher | Administrative staff | Superadministrator |
|---|---|---|---|---|---|
| Browse public content and download explicitly public documents | Yes | Yes | Yes | Yes | Yes |
| Sign in and recover an active account by email | Recovery entry point | Yes | Yes | Yes | Yes |
| Create/edit catalog drafts, manage files, submit/revise candidates | No | Own products | Own products | No | All products |
| Create/edit research and extension records | No | Own records | Own records | No | All records |
| Create, edit profile and enable/disable teacher/student accounts | No | No | No | Yes; no existing credential changes | Yes |
| Create and manage administrative staff accounts | No | No | No | No | Yes |
| Review pending products/candidates; observe, reject or approve | No | No | No | Yes; scoped submission evidence | Yes |
| Publish academic releases; decide corrections and withdrawals | No | No | No | No | Yes; no self-review of requests |
| Declare all-author authority or request correction/withdrawal | No | Own products | Own products | No | Own products only |
| Administer news, classifications and extension types | No | No | No | No | Yes |
| View aggregate reports | No | No | No | Yes | Yes |
| Export CSV, view detailed login events and IP addresses | No | No | No | No | Yes |
| View read-only action audit | No | No | No | Scoped, redacted view | Yes |
| Read public-safe institution settings | Yes | Yes | Yes | Yes | Yes |
| Configure navigation and institution settings | No | No | No | No | Yes |
| List backups/history, create/download backups and validate recovery | No | No | No | No | Yes; sensitive operations also require recent password |

`administrator` remains the stored and API role for **Superadministrador**. `administrative_staff` is shown as **Personal administrativo**. Navigation affects presentation, never API authorization. Staff reuse the existing administrator visibility setting only for portal, users, reports and action audit; editorial review is a fixed workspace entry. No schema changes, reseeding or existing account conversion are required.

## CU1 — Authentication and account administration

- **Actors:** Visitor, superadministrator, administrative staff, teacher and student.
- **Preconditions:** A superadministrator account is provisioned out-of-band; an active account is required to sign in.
- **Main flow:** The superadministrator creates separate staff accounts. Staff can list, create, edit profiles and enable/disable teacher and student accounts; only the superadministrator can change an existing account's email or password.
- **Alternatives / exceptions:** Invalid credentials and inactive accounts are rejected with Spanish feedback; throttling limits repeated login attempts. The management API cannot convert an existing account to or from staff, create a superadministrator, or mutate a superadministrator's or the actor's own account.
- **Postconditions:** Successful login creates an authenticated session and aggregate accepted-login event; failures create an aggregate rejected-login event without personal identifiers in the metric.
- **Acceptance checks:** Login/logout/current identity work; role and inactive-account authorization is enforced server-side; administrator APIs do not permit administrator self-provisioning or permanent deletion.

## CU2 — Portal and news administration

- **Actors:** Visitor, administrator.
- **Preconditions:** Portal is available; admin is active for editorial operations.
- **Main flow:** Visitor reads published portal news; administrator creates/edits a draft and publishes it.
- **Alternatives / exceptions:** Draft/unpublished news is not returned publicly; unknown or unpublished slug returns not found; invalid form data returns Spanish errors.
- **Postconditions:** Published content is publicly searchable/readable; draft remains private.
- **Acceptance checks:** Anonymous home/news endpoints expose published news only; admin endpoints reject other roles.

## CU3 — Catalog and classify academic products

- **Actors:** Teacher, student, administrator.
- **Preconditions:** Signed-in active account; required active product type, research line and subject area exist.
- **Main flow:** A member creates/updates a draft with ordered credited authors and metadata; administrator manages shared classifications; server assigns an immutable unique code.
- **Alternatives / exceptions:** Member cannot access another owner's draft; invalid/inactive taxonomy or missing required data is rejected; public APIs never expose drafts.
- **Postconditions:** Draft is persisted and associated to its owner and classifications.
- **Acceptance checks:** Required product metadata validates; generated code is unique and immutable; classifications can be disabled without deleting referenced records.

## CU4 — Research, extension and linkage modules

- **Actors:** Teacher, student, administrator.
- **Preconditions:** Signed-in active account; research line and (for extension) active extension type are available.
- **Main flow:** Member records a research project or extension/linkage activity, ordered participant names, optional related products and date range; administrator manages extension types and all records.
- **Alternatives / exceptions:** Non-owner cannot edit another member's record; invalid dates, references or required summary fail validation.
- **Postconditions:** Record is stored as a private member record; it is not publicly published by CU4.
- **Acceptance checks:** Ownership and administrator access are enforced; record-level credited names need not have user accounts; anonymous APIs do not reveal these records.

## CU5 — Attach files and manage editorial publication

- **Actors:** Teacher, student (record owner), administrative staff and superadministrator (reviewers).
- **Preconditions:** Product draft exists and caller owns it, or caller is administrator.
- **Main flow:** The owner uploads private files, chooses a primary document and submits. Staff and superadministrators can observe, reject or approve. Staff can only inspect the pending submission's metadata, primary file and authorization state; only superadministrators can publish. The owner can revise and resubmit.
- **Alternatives / exceptions:** Editing is locked during review, approved or published states; approval/publication requires an active primary file. Publication additionally requires recorded authorization matching the metadata and primary file. Only the current release's explicitly public document is downloadable anonymously.
- **Postconditions:** Workflow history records actor, decision, note and timestamp; public product/document access follows publication state.
- **Acceptance checks:** Enforce `draft → in_review → observed | rejected → draft → in_review → approved → published`; storage paths remain private and server-generated; archived versions cannot be downloaded as public primary files.

## CU6 — Search and advanced filters

- **Actors:** Visitor and all authenticated roles.
- **Preconditions:** Public portal is available; published products may or may not exist.
- **Main flow:** Search by title, code, summary, author or keyword and combine year/type/research-line/subject-area filters.
- **Alternatives / exceptions:** Empty matches produce an empty result state; invalid filters are rejected; pagination is bounded.
- **Postconditions:** Only published products are represented in anonymous search results.
- **Acceptance checks:** Text fields match case-insensitively; text alternatives combine with OR while selected filters combine with AND; page size is capped at 50.

## CU7 — View product details and download documents

- **Actors:** Visitor and all authenticated roles.
- **Preconditions:** Product is published and has an active primary file for document download.
- **Main flow:** Reader opens the public detail by product code and requests its primary document.
- **Alternatives / exceptions:** Unknown/unpublished product returns the same not-found response; missing/inactive file is not served.
- **Postconditions:** Successful detail and download events increment aggregate product counters.
- **Acceptance checks:** Public metadata excludes ownership, editorial history, reviewer notes and storage paths; download streams from private storage without exposing a storage URL.

## CU8 — Reports and statistics

- **Actors:** Administrative staff and superadministrator.
- **Preconditions:** Active authorized session.
- **Main flow:** Both roles see business totals and aggregate access. Only superadministrators see individual login events, IP addresses, per-product rankings and CSV export.
- **Alternatives / exceptions:** Unauthenticated and unauthorized requests are denied; zero-data periods render empty/zero values.
- **Postconditions:** Report output contains aggregates, not user identity or network identifiers.
- **Acceptance checks:** Counters accept only allowlisted page keys; product counters include published records only; no sample metrics are seeded.

## CU09 — Recover account access

The login page links to `/forgot-password`; `/reset-password` accepts the broker token and a confirmed password (12+ characters, mixed case, numbers, symbols). Requests return the same Spanish acknowledgement for missing, inactive, throttled-broker and active accounts. Both endpoints have IP request throttles. Laravel stores hashed, 60-minute, single-use tokens. Inactive accounts cannot request or redeem links. Reset rotates the remember token and deletes database sessions and personal access tokens when supported. Reset links use configured `FRONTEND_ORIGIN`, never an incoming Host header. SMTP delivery is an operational dependency; tests fake notifications and use the array mailer.

## CU10 — Authorize dissemination and document access

Only the product owner can affirm authority on behalf of all right holders and select `public` or `restricted`. Evidence records actor, declaration text/version, metadata hash, file, optional candidate release, mode and timestamp; database triggers reject evidence updates/deletes. Uploading is not consent. Editing metadata or replacing a document invalidates a previous matching declaration. Each release fixes its mode when published.

**Implementation assumption:** descriptive metadata remains publicly discoverable for current restricted publications. Restricted documents and old-release files are owner/admin-only through authenticated routes. Central `PublicationRepository::publicFile` controls presenters and downloads. Existing publications are backfilled as `legacy_unverified`; no evidence is fabricated, and downloads remain blocked until their owner declares authority. The institution must validate provisional declaration wording and all-author scope before institutional adoption.

## CU11 — Withdraw publications

An administrator confirms withdrawal with a mandatory reason, or decides an owner's withdrawal request with a recorded reason. Rejected requests preserve visibility. Approved withdrawal sets the product and current release to `withdrawn`, retains all rows/files/history, blocks anonymous search/detail/download (including previously valid URLs), and blocks candidates/corrections. Superseded history remains private. A different administrator must decide an administrator-owner's own request. No restore or destructive removal is provided.

## CU12 — Publish a new release

An owner/admin creates one candidate per product, edits metadata and author names, uploads a candidate document, obtains owner authorization, submits, and follows draft/review/observation/rejection/approval/publication. The current release remains publicly available throughout. An administrator publishes an approved candidate in a product-row-locked transaction, replacing current metadata and current-release pointer; prior release content, author names and file reference remain immutable in authorized history. Stable product IDs/codes preserve research/extension associations. `AcademicProductFile.version` remains upload sequence, never publication version. A candidate's latest upload is its selected primary document. Rejected candidates reopen through `revise`.

## CU13 — Export filtered products

Active administrators export `/api/admin/reports/products.csv` using validated year, type, line and status filters. The export streams keyset batches of 200 with a captured maximum ID; it contains code/title/year/type/line/status only. Spreadsheet formula prefixes and leading control characters are apostrophe-escaped. UI downloads a blob separately from the JSON client. No audit IP, password, token or storage path is exported. This is a bounded-memory export, not a point-in-time database snapshot.

## CU14 — Correct published metadata through requests

The owner proposes title, summary, ordered author names, keywords, career/unit or production year, with a required reason and current release/revision. File, code, owner, classifications and product state cannot be changed by this workflow. Another administrator approves/rejects with a reason. Product/request row locks plus revision checks reject stale, replayed, non-current and withdrawn targets. Approval updates the public projection and revision, retaining before/after metadata and the original release snapshot. Requests and decisions are visible only to the owner/admin.

## CU15 — Append-only action audit

Significant HTTP mutations across accounts, classification/products, news, research/extension, publication authorization/withdrawal/releases/corrections, menu/settings and backup operations produce actor/action/target/time/outcome/correlation evidence. Safe state/version fields are allowlisted for minimal before/after metadata; credentials, request bodies, personal names/emails and IP values are not copied into this ledger. Domain mutation and successful evidence commit together; audit failure prevents a successful mutation response. Denied/failed operations reaching the audit middleware produce redacted failure evidence. CSV authorization/preparation is audited; backup service/CLI operations have explicit audit/history events.

The filtered audit screen is read-only. Staff see editorial decisions and their own account management actions; other actors' IDs, correlation IDs and before/after values are omitted from their projection. Superadministrators retain full redacted action history and separate access to the encrypted-IP login ledger. Database triggers reject evidence modification/deletion. Retention requires an institutional policy; there is no automatic purge.

## CU16 — Administer navigation

Administration edits existing fixed-route entries' plain labels, ordering, visibility and profile-role selections. Unsupported route keys, role values and script/URL injection are rejected; configured role selections are intersected with actual safe route capabilities. A fixed **Configuración** entry is always reachable by active administrators even when configurable entries are hidden. Saving invalidates the current client's menu cache; menu configuration never changes API authorization.

## CU17 — Administer institutional presentation

Administration updates typed, versioned plain-text name/faculty/career/description/contact/site/public-policy fields. Public output is an explicit safe projection. React's shared provider/brand/contact components refresh after saves and provide loading/error/fallback behavior. Secrets, runtime/environment settings and logo uploads are not configurable. The supplied logo file is preserved. Existing verified presentation defaults are retained; the unverified contact email remains blank. Website schemes and credential-bearing URLs are rejected. Changes carry version/timestamp/actor audit evidence and stale version checks.

## CU18 — Back up and validate isolated recovery

Active administrators confirm their current password before creating/downloading encrypted server-managed snapshots or restoring a known backup to a generated isolated destination. Checksummed schema/row/document inventories, credential exclusion, archive encryption, destination/traversal/symlink/size guards, tool timeouts, row/file verification and immutable operation evidence apply. PostgreSQL uses real compatible `pg_dump`/`pg_restore` tools; SQLite uses its adapter. Recovery defaults disabled until explicitly configured. Successful disposable integration proves enabled recovery separately from that default.

**Boundary:** staged isolated recovery validation, never in-place restoration or live cutover. Restored accounts are disabled with regenerated unusable credentials. Key custody, consistency/maintenance, retention horizons, source-catalogue dependency and capacity limits are defined in [Backup and recovery](backup-and-recovery.md).

## Open decisions

| Topic | Current behavior | Status to validate |
|---|---|---|
| News editorial workflow | Admin saves drafts and publishes directly; no separate approval stage | Implementation assumption; instructor confirmation required |
| Product review permissions and public visibility | Staff can review pending submissions; only superadministrators publish; approval is not publication | Confirm institutional publication policy |
| Upload file type and size | PDF/DOC/DOCX, 20 MB default; configurable | Initial technical default, not a PDF mandate; confirm policy |
| Metrics definitions | Successful detail response = view; successful primary-file response = download; once-per-tab page key = page visit | Implementation definitions; confirm analytics meaning/retention expectations |
| First administrator | Environment-only initial seed; no default account/password | Deployment assumption; confirm operational provisioning procedure |
| Career contact email | Not displayed | Do not publish `c_administracion@uagm.edu.com` until verified by the institution |
| Appearance requirements | Institutional light, night, high contrast, text scale and local-time automatic mode | Repository-appropriate interpretation of accessible themes; validate with instructor; no age-based themes |
| Declaration and all-author rights | `provisional-v1` owner affirmation tied to metadata/file | Institution must validate legal wording and acceptable proof; this is not official legal policy |
| Restricted discovery | Metadata public, document owner/admin-only | Confirm metadata-public policy and any future embargo/access-request mechanism |
| Withdrawal | Product-wide public suppression; current release withdrawn; prior history private | Confirm authority, retention, appeals and restoration requirements |
| Published corrections | Allowlisted descriptive metadata; independent reviewer; stale requests require resubmission | Confirm fields, author identity evidence and treatment of pending candidates after corrections |
| Account recovery | 60-minute broker expiry, trusted frontend origin, SMTP delivery | Configure institutional sender/SMTP; database sessions supported; other session drivers need an explicit revocation design |
| Action evidence retention | Append-only ledger; configurable 365-day operator horizon, no automatic deletion | Institution approves legal holds, off-host archival and destruction procedure |
| Backup retention/recovery | Configurable 30-day operator horizon; encrypted local snapshots; isolated validation only | Approve separate keys/catalogue custody, capacity, recovery server privileges and live-cutover runbook |
| Public institution/contact policy | Typed plain-text public projection; inherited verified defaults; blank email | Validate future contact/policy updates and ensure administrator authority |

Electronic payments are **not applicable**: no real payment business requirement has been established.
