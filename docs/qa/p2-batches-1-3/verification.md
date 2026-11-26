# P2 bounded responsive and upload corrections

## Status

Implemented, with explicit verification gaps. This is not completion of the requested guided-creation redesign or an all-role acceptance sign-off.

No Git operations, subagents, P1 changes, backend/contract changes, environment-file reads, database writes/seeding, credential changes, or API/database restarts were performed. Figma source was read only. No image support or authentication-persistence contract was added.

## Implemented

- Compact login below 1000px, fluid tablet columns, no automatic keyboard focus, no login footer, at least 16px field text even at 90% text scale.
- Dynamic viewport and safe-area support; mobile/tablet Appearance control placed in document flow so it cannot cover actions.
- Native mobile modal navigation, close control/backdrop/Escape, background scroll locking, focus restoration, explicit first/last keyboard wrapping, desktop-breakpoint cleanup.
- Private research/extension detail routes reuse the signed-in shell without changing their API, routes or permission checks. Detail navigation returns to the existing workspace root.
- Workspace-width container queries account for the desktop sidebar before collapsing forms/lists, date pairs, publication forms and administration grids. Long text wraps; tables retain their own horizontal scrolling. No global clipping was added.
- Regular upload sends `is_primary=1/0`, never checkbox `on`. Regular and candidate inputs share PDF/DOC/DOCX and 20 MiB default advisory limits; candidate hint explains preservation of the current document.
- Server field errors bind only to the originating submitting form. Feedback IDs are unique across repeated forms. Requests outside synchronous submission dispatch retain their existing general error handling rather than attaching errors to an unrelated form.

## Checks

Whitespace/LF/final-newline normalizers ran on changed files before check-only verification.

| Check | Result |
| --- | --- |
| `node --experimental-strip-types --test qa/document-upload.test.mjs qa/request-form-context.test.mjs` | 4 passed |
| `npm run lint` | Exit 0; two existing `set-state-in-effect` warnings in App identity/account loading |
| `npm run build` | TypeScript and Vite passed |
| Impeccable detector on changed UI targets | `[]`; one scan, before the final keyboard-wrap/Appearance refinements |
| Existing night-rule SHA-256 before/after | Both `9c4a8e8412289fe9c6e86b9d315d5c3b923e08ea2a279015c7da50dcdc6193b1` |
| New responsive stylesheet | No night selectors or palette overrides |
| Deployment | Frontend only: `docker compose up -d --build --no-deps frontend` |

The night hash covers every existing CSS file and every rule whose selector contains `night`, with the same file ordering and JSON serialization before/after. The added stylesheet contains none of these selectors.

## Browser matrix

Edge browser emulation, not physical-device testing. Each completed screen below was measured at **320, 390, 768, 1440 CSS viewport widths × 90%, 100%, 115% root text scale**. The document's client widths were 305, 375, 753 and 1425px with the browser scrollbar; final measured scroll width equalled client width in every completed case. Inputs were 16px at 90/100%, 18.4px at 115%.

| Role/surface | Rendered evidence | Coverage |
| --- | --- | --- |
| Anonymous login | Real application, anonymous loopback-host session | All 12 width/scale cases; no autofocus/footer; blank-field errors checked without an API submission |
| Student summary | Existing real authenticated student session | All 12 cases; empty real account data |
| Student catalog creation/list | Existing real authenticated student session | All 12 cases; real taxonomy options and empty list; no save |
| Student research creation/list | Existing real authenticated student session | All 12 cases; real lookups, dates and empty list; no save |
| Student extension creation/list | Existing real authenticated student session | All 12 cases; real lookups and empty list; no save |
| Teacher | Same shared workspace implementation inspected | No real teacher session available; not browser accepted |
| Administrator dashboard/editorial/users/news/taxonomies/reports/audit/backups/governance | Shared layout cascade and relevant source inspected | No authenticated administrator session available; not browser accepted |
| Private research/extension detail | Shell composition and unchanged API authorization inspected | No existing owned detail record exercised |
| Regular/candidate upload and long filename | Isolated in-memory component fixture; all mutation fetches intercepted | See below; not a server upload or real authenticated-role test |

The existing student session became unauthenticated during final reload. No passwords were read, guessed, reset or stored. This blocked the final keyboard-wrap re-test and further authenticated coverage.

### Drawer

Before the final keyboard-wrap refinement, browser checks passed: opening focuses “Cerrar menú”, body scrolling locks, navigation selection closes, Escape restores the menu-trigger focus and scroll state, backdrop closes, and explicit close closes. Native Shift+Tab could move focus to the browser/body boundary; explicit first/last wrapping was then added and passed TypeScript/build, but could not be rechecked after session loss. Parent review must recheck forward/backward wrapping and desktop resize while open.

### Isolated uploads

An owned anonymous tab mounted the actual `ProductEditorialPanel` and candidate lifecycle components with synthetic data and intercepted all mutation fetches. Nothing was uploaded to server storage.

- Captured regular request values: checked `1`, unchecked `0`.
- Synthetic 422 for regular upload marked only the regular file field, not the candidate.
- Synthetic candidate 422 marked its own field; feedback IDs differed and existing hint IDs remained in `aria-describedby`.
- Both inputs exposed `20971520` max bytes.
- A 20 MiB + 1 byte PDF and a PNG were blocked before fetch; intercepted request count remained unchanged.
- Unit checks cover accepted extensions/case, exact maximum boundary, disguised extension rejection and long filenames.
- Stress screenshots at all four viewport sizes and 115% scale contain very long filenames, candidate metadata, errors and consent controls. The standalone fixture did not include a real sidebar: at desktop sizes its first grid child occupied the sidebar-width track. Treat these as extra narrow-container stress evidence, **not desktop-layout acceptance**. Measured visible buttons were at least 44px and the document did not overflow.

The first fixture setup used mismatched unversioned Vite React imports and failed with an invalid-hook-call error. It was discarded; the successful fixture used the exact versioned imports from the running entry module. This was test-harness-only, not an application failure.

## Screenshots

PNG files in this directory:

- `login-{320,390,768,1440}-115.png`
- `login-field-errors-390.png`
- `student-{summary,catalog,research,extension}-{320,390,768,1440}-115.png`
- `student-drawer-320-115.png`
- `isolated-uploads-{320,390,768,1440}-115.png`

Screenshots were copied from the browser's permitted private temporary output directory; no credentials are present.

## Product clarification: next batch, not implemented here

The user clarified that creation itself is too simplistic: responsive CSS is not enough. They want didactic, Figma-guided creation. Parent scope is required before substantive new flows.

Evidence from the read-only Figma `src/App.tsx`:

- `Author` explicitly separates the product list from creation and provides **Metadatos → Autores → Documentos → Revisar y enviar**, visible state and contextual help.
- Research/extension show list/empty-state entry points, but **do not implement a detailed wizard**.
- Admin `Directory` is a placeholder entry point, not a specified user/news/taxonomy wizard.
- Settings use tabs and preview/save, not a forced wizard.
- Backup already models a deliberate three-stage recovery procedure. Its live safety behavior must remain separate from ordinary content creation.
- Figma's illustrative 25 MB upload copy is not the live contract; P2's existing backend default is 20 MiB.

Current P2 product, research, extension and news screens still render simultaneous creation/edit form plus listing. Users/taxonomies similarly combine a compact editor with a directory/list. This batch has not separated these tasks or added simulated stages.

Concrete next-batch recommendations using only existing fields/APIs:

| Flow | Proposed structure for parent approval |
| --- | --- |
| Products | Dedicated creation view: metadata/classification; authors and unit; existing private document management after real draft creation; review metadata/document/authorization/status, then the existing send-to-review action. Publication/version creation remains the existing separate authorized lifecycle, never a fake final wizard submit. |
| Research | Dedicated focused creation: identity/research line and description; researchers and linked owned products; optional dates; review; existing draft save. These stages are a recommendation, not Figma-specified behavior. |
| Extension | Dedicated focused creation: activity/type/organization; participants and dates; description and review; existing draft save. Do not invent publication or attachment fields. |
| News | Focused title/summary/content editor with preview/review and real draft save; preserve the separate authorized publish action. A preview may be better than a full wizard. |
| Users | Short focused account form plus review of identity/profile; never expose password contents in review. Keep compact rather than force four stages. |
| Taxonomies/extension types | Small dedicated inline/sheet editor with existing validation and impact help, not an unnecessary wizard. |
| Institution/navigation | Existing tabs, contextual preview and review of changes; retain version and API role enforcement. |

Every guided flow should preserve unfinished data while moving between stages, show the current stage/status, validate before advancing, restore errors to the correct stage, provide contextual help, and confirm the actual API outcome before success. Draft persistence across reloads is a separate explicit design choice; no new persistence mechanism was added here.

## Remaining risks and review

- No image support; needs a separate product/security/storage/publication decision.
- “Mantener mi sesión” remains UI-only: the login payload still sends email/password only. No persistent authentication promise is implemented.
- Client file checks mirror the existing 20 MiB default. Runtime backend configuration may override it; no frontend configuration endpoint was invented, and the backend remains authoritative for MIME/content/size.
- Real guarded upload round trips were not run because no isolated database/storage environment was established.
- Actual Safari/iOS keyboard, safe areas, hover/touch feel and device zoom require physical hardware.
- Complete administrator/teacher authentication coverage, populated tables, private detail ownership cases and final keyboard-wrap acceptance remain for parent review.
- No independent review transaction was run in this child.

## Change boundaries

Responsive unit: `frontend/src/responsive-workspace.css`, its App import, the shell/detail composition in `App.tsx`, login autofocus removal and viewport metadata. Upload/validation unit: `document-upload.ts`, `request-form-context.ts`, upload/candidate attributes and normalization, `api.ts` origin capture and `form-validation.ts` scoped feedback, with their focused tests. Reverse only the specific changes of the relevant unit if needed; never reset whole existing files or unrelated user work.

## Skill resolution

Read the exact requested `interface-design`, `impeccable`, and project `mobile-native` files before implementation, plus Impeccable polish/craft-floor references and the cached registry. Context launcher ran successfully; no PRODUCT.md/DESIGN.md exists, so this bounded refinement used incumbent source and supplied Figma authority rather than creating a new visual direction. No subagents were used; the work-unit skill was loaded only to keep verification and rollback boundaries coherent, not to create Git commits.
