# User guide

## Visitor

Open the portal to search published academic products or news. Combine the product search text with year, product type, research line and subject-area filters. Open a result for public metadata. A download is available only for the current release with verified public authorization. Restricted and legacy-unverified publications show descriptive metadata without a public file action. Withdrawn products are unavailable. Drafts, old releases and editorial notes are not public.

## Teacher and student

Sign in with institution-provided credentials. In **Catálogo académico**, create or update your own draft, add required metadata and credited authors, attach files, choose the primary document, declare dissemination authority and submit for review. Follow the editorial status and notes; revise an observed/rejected record and resubmit. In **Investigación y extensión**, create and maintain your own project/activity records. These module records are private in the current implementation.

Use **Apariencia** to choose institutional light, night, high contrast, local-time automatic mode or the device color preference, and adjust text scale. Preferences are stored in this browser/device. The settings use keyboard-operable native controls and reduced-motion preferences are respected.

## Administrator

Sign in using the provisioned administrator account. Manage teacher/student accounts, news, catalog classifications, extension types and all records. Review submitted academic products, leave a note when observing/rejecting, approve and publish when requirements are met. Reports show aggregate activity and business totals; they do not identify individual visitors.

The navigation menu adapts to role and database configuration. A menu entry does not grant access; the server authorizes every protected operation.

## Session and appearance

Use **Cerrar sesión** when finished on a shared device. Appearance settings are local to the browser; clearing site storage resets them. The automatic theme uses local device time: day 07:00–18:59 and night 19:00–06:59. The device option follows `prefers-color-scheme`.

## Recover access (CU09)

From **¿Olvidó su contraseña?**, submit your institutional email. The acknowledgement is intentionally identical whether an enabled account exists or not. If delivery is configured, open the emailed link within 60 minutes, enter and confirm a strong password, then sign in again. Used or expired links require a new request. Disabled accounts must contact administration. SMTP must be configured by the operator; a successful acknowledgement does not guarantee email delivery.

## Authorize publication (CU10)

Open **Archivos e historial → Publicación y versiones**. After saving metadata and the primary document, the owner reads the provisional all-author declaration, chooses public or restricted document access and explicitly accepts. Only declare authority you actually possess. Metadata for current publications remains publicly visible under the implementation's metadata-public default. Editing metadata or replacing a file requires a new declaration. Previously published, unverified records have no public download until the owner records authorization. Administrators cannot assert an owner's authority on their behalf.

## Publish a new version (CU12)

1. On a published product, select **Crear nueva versión**. The existing public version stays available.
2. Expand the candidate, edit and save its metadata/classifications, and upload its document. The latest candidate upload is selected as its primary document.
3. The owner records authorization for those saved values and document, then selects **Enviar versión a revisión**.
4. An administrator expands the product's version history to observe/reject with notes or approve. Owners reopen observed/rejected candidates, save changes and resubmit.
5. After approval, administration selects **Publicar nueva versión**. The stable public product URL now shows that release. Prior metadata, author names and document references remain in private release history.

An upload's **carga** number is an upload sequence, not a published version number. Old-release downloads require owner/admin access.

## Request correction or withdrawal (CU11, CU14)

Owners expand **Solicitar corrección de metadatos o retiro**, choose a request type, provide the proposed descriptive metadata where relevant and a reason. Another administrator reviews the proposal in that product's request history and records a reasoned approval/rejection. Corrections cannot replace files or change product identity, owner or state. Stale requests must be resubmitted after reloading; accepted corrections retain before/after evidence without replacing the original release snapshot.

Administrators can also use **Retirar publicación**, enter a reason and explicitly confirm. Withdrawal immediately removes public search/detail/download access and blocks further changes while retaining private records and files. There is no restore/delete action in this scope.

## Export a report (CU13)

In **Informes y estadísticas → Exportar productos a CSV**, choose optional year/type/line/status filters and select **Descargar CSV**. Only active administrators can export. The file excludes network/login details and neutralizes spreadsheet formula prefixes. It is streamed in batches rather than loaded entirely by the server.

## Audit actions (CU15)

Administrators open **Bitácora de acciones**, filter by actor ID, exact action, outcome and dates, and page through read-only evidence. Expand an entry for minimal before/after state and correlation ID. There is no edit/delete action. Detailed login IP access remains in **Informes**, separately restricted to administration; action audit does not repeat those IP values.

## Configure navigation and institution details (CU16–CU17)

Open the fixed **Configuración** entry. Update institution/faculty/career, description and verified contact/site/policy text, then save. Fields are plain text, the supplied logo stays unchanged, and the page/provider refreshes after a save. If another administrator changed the version, reload before retrying. Leave unverified contact fields blank.

Under **Navegación por perfil**, edit a fixed route's label, order, visibility and profile selection. Changes refresh the current menu immediately. A profile selection cannot grant administrative API access; unsafe route/profile combinations are hidden by server policy. Configuration remains reachable even if other entries are hidden. Other already-open clients refresh when reloaded.

## Create backups and validate recovery (CU18)

1. Open **Copias y recuperación**, enter the current password and select **Confirmar contraseña**. Confirmation lasts five minutes.
2. Select **Crear copia cifrada**. A ready record indicates completed encrypted snapshot creation; failed operations remain identified rather than reporting success. Download a known ready encrypted archive when needed.
3. If the operator enabled a dedicated recovery destination, type `RECUPERAR <backup-uuid>` into the selected backup's form and select **Validar recuperación aislada**.
4. Read the generated isolated target, verified table counts, document count and private operation history. The active database remains unchanged; restored accounts are disabled.

No screen restores over the active database or uploads arbitrary SQL/archives. A disabled recovery environment requires operator configuration, not another UI permission. Archive/application keys and the trusted backup catalogue need separate custody. Read the [operator runbook](backup-and-recovery.md) before relying on backups; live cutover, total-source-loss bootstrap and retention destruction are separate operational processes.
