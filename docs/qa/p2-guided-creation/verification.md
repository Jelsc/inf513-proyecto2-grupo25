# P2 guided creation — implementation and verification

## Outcome and boundaries

Implemented actual creation/edit flows, not only responsive CSS. No Git commands, subagents, reviewer invocation, backend/API/migration changes, environment-file reads, seeding or live mutating submissions were used. The existing QA server on `127.0.0.1:5174` was reused after interruption; no duplicate server was started. No review receipt or frozen identity was found in the existing task artifacts.

All browser saves/uploads below ran against the development-only fixture, whose `window.fetch` interception is installed before rendering the application. Its records, IDs and accounts exist only in memory. This is not authenticated/backend acceptance or a real storage round trip.

## Actual workflows

| Surface | Implemented presentation and stages | Real save boundary |
| --- | --- | --- |
| Products | Separate list/editor. **Metadatos → Autores → Documentos → Revisar y enviar**. Metadata retains title, type, line, area, year, summary and keywords; authors retains ordered names and career/unit. Documents and final review reuse real file/lifecycle components. | Metadata/authors explicitly **save a real draft before attachments**. The returned ID/code are shown and retained. Documents save independently through the existing file endpoint. Review shows saved metadata/files and the existing distinct authorization/send/review/publication operations. |
| Research | Separate list/editor. **Proyecto y clasificación → Equipo y productos → Fechas → Revisar y guardar**. | Only the final explicit draft save calls the existing create/update endpoint. No publication action was invented. |
| Extension | Separate list/editor. **Actividad y contraparte → Participantes y fechas → Descripción → Revisar y guardar**. | Same existing draft create/update endpoints and optional fields. No attachment or publication requirement was added. |
| News | Separate list/editor. **Redactar noticia → Revisar y guardar**. Plain-text title, summary and body are reviewed together. | Save remains a draft save; the separate existing list publish action was not merged into creation. |
| Users | Separate directory/editor. **Identidad y acceso → Revisar y guardar**. | Existing account create/update only. Password values never appear in review; blank optional edit passwords remain omitted from the request. |
| Taxonomies and extension types | Existing compact editors now have semantic field grouping, contextual help and optional native “Revisar datos antes de guardar” disclosure. | They intentionally remain compact inline editors alongside their lists, not artificial multi-step wizards. Their original submit handlers/endpoints remain intact. |

Figma's actual product `Author` composition supplies the explicit four product stages, contextual help and separate list/create presentation. Its research/extension and admin directory screens are placeholders, not detailed wizards. The research/extension grouping is the user's explicitly authorized adaptation to existing P2 fields. News uses a short editor/review rather than claiming a detailed Figma news wizard exists. Figma's simulated “Aprobar y publicar”, demo uploads and illustrative 25 MB limit were not adopted as real behavior.

## State, validation and accessibility

- Fieldsets remain mounted while stages are hidden. Original uncontrolled field values, required/max/list constraints, handlers and FormData serialization are preserved.
- Each advance validates its own stage. Final saves validate all stages and return to the first invalid stage/field. Date pairs are checked in their own group; list-count/item-length constraints retain their existing values.
- Synthetic server field errors reveal the matching stage and focus the field, including nested array field names.
- Stage headings receive programmatic focus. Progress is an ordered list with `aria-current="step"`; hidden fieldsets are absent from keyboard/accessibility navigation.
- Previous/next and return-to-list/resume preserve unsaved data in the current module. Failed requests do not reset fields. Successful non-product saves reset both values and stage state, avoiding stale review data on the next record.
- Product draft IDs are preserved when returning to the list or revisiting metadata. Cancel/return never deletes an already-created draft. Going back to editable metadata is disabled once the product leaves editable draft/observed states.
- Selected document files remain mounted across document/review navigation until explicitly uploaded. Continuing does not pretend to upload a selected file. Uploaded documents remain server-managed.
- Unsaved state is **not persisted across page reloads or leaving the module**; the UI states this. No local/session storage of form data or passwords was introduced.
- Existing mobile/tablet Appearance-in-flow behavior remains; measured creation buttons are at least 44px, and field text is at least 16px at 90% scale.

## API compatibility

Browser fixture assertions checked actual intercepted create and edit requests:

| Flow | Create | Update | Unchanged payload fields |
| --- | --- | --- | --- |
| Product | `POST /api/catalog/products` | `PUT /api/catalog/products/{id}` | `product_type_id`, `research_line_id`, `subject_area_id`, `title`, `authors`, `career_unit`, `production_year`, `summary`, `keywords` |
| Research | `POST /api/research/projects` | `PUT /api/research/projects/{id}` | `research_line_id`, `title`, `researchers`, `product_ids`, `start_date`, `end_date`, `summary` |
| Extension | `POST /api/extension/records` | `PUT /api/extension/records/{id}` | `extension_type_id`, `title`, `organization_name`, `participants`, `start_date`, `end_date`, `summary` |
| News | `POST /api/admin/news` | `PUT /api/admin/news/{id}` | `title`, `summary`, `body` |
| User | `POST /api/admin/users` | `PUT /api/admin/users/{id}` | `name`, `email`, `role`, and password only when supplied |

Product normalization still sends ordered author/keyword arrays and numeric IDs/year. Existing document FormData still uses `file` and `is_primary=1/0` at `/api/catalog/products/{saved-id}/files`. No API call occurs merely from next/back/review navigation.

Publication payloads, declaration/document/metadata consent, candidate-version preservation, optimistic locks, owner/admin checks and backend transitions were not changed. The lifecycle component only gained an optional busy notification to disable outer navigation while its real operations run. Authorization, submission, editorial decision and publication remain separate; no simulated atomic commit or combined approval/publication was added.

## Automated checks

LF, trailing-whitespace and final-newline normalizers ran on the 20 changed text files before final check-only commands.

| Check | Final result |
| --- | --- |
| Focused Node suite | 9 passed, 0 failed |
| `npm run lint` | Exit 0; only the two pre-existing App identity/account `set-state-in-effect` warnings |
| `npm run build` | TypeScript and Vite passed |
| Impeccable detector | `[]` |
| Existing night-rule SHA-256 before/after | Both `82d7d602c0394d9f860927accfe7144ac6aaae5d7dcb8b0c9970853a9a13d4a4` |
| Added guided stylesheet | No night selectors or palette overrides |

The hash uses the same existing CSS-file set and serialized selector/body rules before/after. The newly added stylesheet is excluded from that file-set identity and separately checked to contain no night rules.

Focused Node suite:

```powershell
node --experimental-strip-types --test qa/document-upload.test.mjs qa/request-form-context.test.mjs qa/guided-flow.test.mjs
```

Nine tests cover existing upload boundaries, scoped request context, bounded stage transitions, nested-error stage mapping, password redaction, mounted-state preservation guards and product payload/persist-first guards. Source guards supplement, not replace, the runtime checks below.

`qa/guided-browser-tests.js` runs against `qa/guided-fixture.html`:

- Required-field blocking and first-error focus.
- Stage-heading focus, previous/next preservation and list/resume preservation.
- Existing item-count/date-order validation and correct error-stage focus.
- Complete draft preservation after synthetic API failure.
- Explicit-only create requests and original payload field sets/normalization.
- Fresh first-stage state after successful save.
- Correct PUT endpoint/ID for editing all five flows; omitted blank edit password.
- Product persist-first ID, selected-file preservation, real document endpoint/boolean serialization, distinct final send action, and saved-draft resume without deletion/recreation.

Final representative run: **134 assertions passed**: product for teacher/student/administrator (22 each), research/student (18), extension/teacher (18), news/administrator (16), users/administrator (16). These are synthetic role fixtures, not authenticated RBAC tests.

## Responsive matrix

Final measurements use a same-origin iframe harness with a **real, asserted child viewport width**, not a squeezed CSS container. This replaced preliminary Edge emulation captures whose asynchronous viewport restoration sometimes returned a stale width. Preliminary mismatched measurements are not acceptance evidence.

For each case below: editor plus final review × **320/390/768/1440 CSS px × 90/115% text scale** = **112 passing measurements**.

| Fixture | Editor measured | Review measured |
| --- | --- | --- |
| Product / teacher | Documents stage | Metadata/files/lifecycle review |
| Product / student | Documents stage | Metadata/files/lifecycle review |
| Product / administrator | Documents stage | Metadata/files/lifecycle review |
| Research / student | Project/classification stage | Final review |
| Extension / teacher | Activity/organization stage | Final review |
| News / administrator | Text editor | Final review |
| Users / administrator | Identity/access stage | Password-redacted review |

All measurements asserted actual child `innerWidth`, no document horizontal overflow, >=16px visible field text, and >=44px visible creation buttons. With Chromium scrollbars, client/scroll widths were respectively 305/305, 375/375, 753/753 and 1425/1425. Visible fields were 16px at 90%, 18.4px at 115%; review-only screens without fields appropriately report no field font.

Taxonomy and extension-type optional reviews were separately exercised at 320px in administrator fixtures, with correct names/groups, no overflow and **zero write requests**.

No physical-device/iOS keyboard/safe-area acceptance, real authenticated role matrix, backend authorization test, live document upload or concurrency/optimistic-lock round trip is claimed. Unrelated admin dashboard/reports/audit/backups/governance screens were not swept in this creation batch.

## Screenshots

27 PNGs are retained here:

- `product-teacher-{editor,review}-{320,390,768,1440}-115.png`
- `research-student-{editor,review}-{320,390,768,1440}-115.png`
- `extension-teacher-{editor,review}-{320,390,768,1440}-115.png`
- `news-administrator-editor-320-115.png`
- `news-administrator-review-focused-390-115.png`
- `users-administrator-review-focused-390-115.png`

They show synthetic fixtures; the iframe's external blank harness area was cropped without scaling the content. The first three sets show the top viewport and context/progress; focused admin review captures show actual review values/actions. Intermediate product metadata/authors and research/extension steps were exercised by automation but do not have a complete screenshot matrix.

Some capture attempts failed to obtain a fresh Chromium frame. Successful captures were retained; this is why screenshots do not claim every role/state in the measured matrix. The final numeric matrix and runtime assertions completed independently of capture failures.

## Changed paths

Production frontend:

- `frontend/src/GuidedForm.tsx`
- `frontend/src/guided-form-model.ts`
- `frontend/src/creation-review.ts`
- `frontend/src/guided-creation.css`
- `frontend/src/CompactReviewForm.tsx`
- `frontend/src/ProductCreationStages.tsx`
- `frontend/src/ProductCatalog.tsx`
- `frontend/src/ResearchExtensionModules.tsx`
- `frontend/src/NewsAdministration.tsx`
- `frontend/src/App.tsx`
- `frontend/src/ProductEditorial.tsx`
- `frontend/src/PublicationLifecycle.tsx`
- `frontend/src/form-validation.ts`

QA-only:

- `frontend/qa/guided-flow.test.mjs`
- `frontend/qa/guided-browser-tests.js`
- `frontend/qa/guided-fixture.html`
- `frontend/qa/guided-fixture.tsx`
- `frontend/qa/viewport-fixture.html`
- This report and the 27 PNGs.

`frontend/.dockerignore` additionally excludes `qa` from the deployed frontend image. No production entry imports the QA fixture files. Normal builds continue to use `frontend/index.html`; fixtures are explicitly separate host-only developer URLs.

## Remaining limitations and next checks

Deployment completed with `docker compose up -d --build --no-deps frontend`. The frontend container is Up on port 8081, HTTP GET `/` returns 200, and `/app/qa` is absent from the image. No dependent-service rebuild was requested.

- Images remain **not implemented**. Future approved JPEG/PNG/WebP, maximum five images of 5 MB each for all four entities, still requires real endpoints/storage/security/publication work in a separate batch.
- Persistent authentication is unchanged. “Mantener mi sesión” does not gain a backend remember-session contract.
- Complete live-role, private ownership, concurrent mutation and backend/storage integration checks require an authorized isolated environment. Physical-phone checks remain necessary.
- Compact taxonomy/type editors intentionally remain inline; they do not gain a forced staged creation flow or separate full-screen route.
- No independent review lifecycle was invoked. Parent review should examine the shared field-group adapter, persist-first/cancel semantics and real lifecycle boundaries.

## Skill resolution and rollback boundary

The exact requested interface-design, Impeccable and project mobile-native skills were read, with polish/craft-floor references, existing handoff and actual Figma source. The browser skill was loaded when the in-app browser became available. Existing institutional tokens/typography were reused; no new palette was selected.

Rollback is the guided-creation unit only: reverse the listed production changes and remove its new helper files/imports plus QA artifacts, preserving the previous responsive/upload batch and unrelated user work. Do not reset whole pre-existing files.
