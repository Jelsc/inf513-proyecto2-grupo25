import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './api'
import { documentAccept, documentMaxBytes } from './document-upload'
import type { CatalogIdentity, CatalogProduct } from './catalog-types'
import { currentRepositoryYear, formatTimestamp } from './repository-dates'
import { useApiData } from './useApiData'

type Option = { id: number; name: string }
type Metadata = { title: string; summary: string; career_unit: string; production_year: number; authors: string[]; keywords: string[]; product_type_id: number; research_line_id: number; subject_area_id: number }
type Release = { id: number; number: number; status: string; metadata: Metadata; primary_file_id: number | null; access_mode: string; updated_at: string }
type ChangeRequest = { id: number; kind: string; reason: string; actor_id: number; created_at: string; status: string; proposed: Partial<Metadata> | null; before: Metadata | null; after: Metadata | null; decided_by: number | null; decided_at: string | null; decision_reason: string | null }
type ReleaseEvent = { id: number; release_id: number; actor_id: number; created_at: string; from_status: string; to_status: string; note: string | null }
type Lifecycle = { releases: Release[]; requests: ChangeRequest[]; authorizations: { id: number; actor_id: number; access_mode: string; declaration_version: string; created_at: string }[]; events: ReleaseEvent[]; declaration: string; declaration_version: string; metadata: Metadata; current_release_id: number | null; revision: number; taxonomies: { product_type_id: Option[]; research_line_id: Option[]; subject_area_id: Option[] } }
const labels: Record<string, string> = { draft: 'Borrador', observed: 'Con observaciones', rejected: 'Rechazado', in_review: 'En revisión', approved: 'Aprobado', published: 'Publicado', superseded: 'Anterior', withdrawn: 'Retirado', pending: 'Pendiente', public: 'Público', restricted: 'Restringido', legacy_unverified: 'Autorización no verificada' }
const metadataLabels: Record<keyof Metadata, string> = {
  title: 'Título', summary: 'Resumen', authors: 'Autoría', keywords: 'Palabras clave',
  career_unit: 'Carrera o unidad', production_year: 'Año de producción',
  product_type_id: 'Tipo de producto', research_line_id: 'Línea de investigación', subject_area_id: 'Área temática',
}
const metadataFields = Object.keys(metadataLabels) as (keyof Metadata)[]

function displayMetadata(taxonomies: Lifecycle['taxonomies'], field: keyof Metadata, value: Metadata[keyof Metadata] | undefined) {
  if (value == null) return '—'
  if (Array.isArray(value)) return value.join(' · ') || '—'
  if (field in taxonomies) {
    const option = taxonomies[field as keyof typeof taxonomies].find((item) => item.id === value)
    if (option) return option.name
  }
  return String(value)
}

function CorrectionComparison({ before, after, taxonomies }: { before: Metadata; after: Metadata; taxonomies: Lifecycle['taxonomies'] }) {
  const changed = metadataFields.filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]))
  return <details><summary>Antes y después</summary>
    {changed.length === 0 ? <p>No hubo cambios en los metadatos.</p> : <dl>
      {changed.map((field) => <div key={field}>
        <dt>{metadataLabels[field]}</dt>
        <dd>Antes: {displayMetadata(taxonomies, field, before[field])}</dd>
        <dd>Después: {displayMetadata(taxonomies, field, after[field])}</dd>
      </div>)}
    </dl>}
  </details>
}

function PublicationTime({ value }: { value: string }) {
  // Release review events are raw query rows; unzoned database timestamps are UTC.
  const timestamp = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value) ? `${value.replace(' ', 'T')}Z` : value
  return <time dateTime={timestamp}>{formatTimestamp(timestamp)}</time>
}

function MetadataFields({ value, prefix }: { value: Metadata; prefix: string }) {
  return <>
    <label htmlFor={`${prefix}-title`}>Título<input id={`${prefix}-title`} name="title" required maxLength={255} defaultValue={value.title} /></label>
    <label htmlFor={`${prefix}-authors`}>Autoría (una persona por línea)<textarea id={`${prefix}-authors`} name="authors" required rows={3} defaultValue={value.authors.join('\n')} /></label>
    <label htmlFor={`${prefix}-unit`}>Carrera o unidad<input id={`${prefix}-unit`} name="career_unit" required maxLength={200} defaultValue={value.career_unit} /></label>
    <label htmlFor={`${prefix}-year`}>Año de producción<input id={`${prefix}-year`} name="production_year" type="number" min={1900} max={currentRepositoryYear()} required defaultValue={value.production_year} /></label>
    <label htmlFor={`${prefix}-summary`}>Resumen<textarea id={`${prefix}-summary`} name="summary" required maxLength={5000} rows={4} defaultValue={value.summary} /></label>
    <label htmlFor={`${prefix}-keywords`}>Palabras clave (separadas por comas)<input id={`${prefix}-keywords`} name="keywords" required defaultValue={value.keywords.join(', ')} /></label>
  </>
}

function metadata(form: FormData) {
  return { title: String(form.get('title')), summary: String(form.get('summary')), career_unit: String(form.get('career_unit')), production_year: Number(form.get('production_year')), authors: String(form.get('authors')).split(/\r?\n/).map((v) => v.trim()).filter(Boolean), keywords: String(form.get('keywords')).split(',').map((v) => v.trim()).filter(Boolean) }
}

export function PublicationLifecycle({ product, identity, onChanged, onBusyChange }: { product: CatalogProduct; identity: CatalogIdentity; onChanged: () => void; onBusyChange?: (busy: boolean) => void }) {
  const base = `/api/catalog/products/${product.id}`
  const { state, reload } = useApiData<Lifecycle>(`${base}/publication`, 'No se pudo cargar la publicación.', `${product.status}:${product.updated_at}`)
  const data = state.status === 'ready' ? state.data : null
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { onBusyChange?.(busy) }, [busy, onBusyChange])
  const [notes, setNotes] = useState<Record<number, string>>({})
  const admin = identity.role === 'administrator'
  const owner = product.owner_id === identity.id
  const versionNumbers = new Map(data?.releases.map((release) => [release.id, release.number]))

  async function action(path: string, body?: unknown, method = 'POST') {
    if (busy || !data) return
    setBusy(true); setError(''); setNotice('')
    try {
      await api(`${base}/${path}`, { method, ...(body instanceof FormData ? { body } : body ? { body: JSON.stringify(body) } : {}) })
      reload(); onChanged(); setNotice('La operación quedó registrada.')
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar la operación.') }
    finally { setBusy(false) }
  }
  function authorize(event: FormEvent<HTMLFormElement>, releaseId?: number) {
    event.preventDefault(); const form = new FormData(event.currentTarget)
    void action('authorization', { release_id: releaseId, declaration_version: data?.declaration_version, access_mode: form.get('access_mode'), accepted: form.get('accepted') === 'on' })
  }
  function consent(releaseId?: number) {
    return <form className="publication-form" onSubmit={(e) => authorize(e, releaseId)}><h5>Autorización de difusión</h5><p>{data?.declaration}</p><label>Modalidad de acceso<select name="access_mode" required defaultValue="restricted"><option value="restricted">Restringido: responsable y administración</option><option value="public">Público: descarga abierta</option></select></label><label className="primary-file-choice"><input name="accepted" type="checkbox" required /> Acepto esta declaración para los metadatos y el documento seleccionados.</label><button className="secondary-button" disabled={busy}>Registrar autorización</button></form>
  }

  return <section className="publication-lifecycle" aria-label={`Publicación y versiones de ${product.code}`}><h4>Publicación y versiones</h4>
    {error && <p className="alert" role="alert">{error}</p>}{notice && <p className="success-message" role="status">{notice}</p>}
    {state.status === 'loading' && <p role="status">Cargando publicación…</p>}
    {state.status === 'error' && <p className="alert" role="alert">{state.message} <button type="button" className="text-button" onClick={reload}>Reintentar publicación</button></p>}
    {data && <>
      <p className="module-hint">Los metadatos descriptivos de publicaciones vigentes son públicos. La autorización corresponde a una versión y documento concretos; editar o reemplazar el archivo requiere declararla nuevamente. Las cargas de archivos no son versiones de publicación.</p>
      {owner && ['draft', 'observed', 'approved'].includes(product.status) && consent()}
      {owner && data.releases.filter((r) => r.id === data.current_release_id && r.access_mode === 'legacy_unverified').map((r) => <div key={r.id}><p>Publicación anterior sin autorización verificada. La descarga pública está bloqueada.</p>{consent(r.id)}</div>)}
      {product.status === 'published' && <button className="secondary-button" type="button" disabled={busy || data.releases.some((r) => ['draft', 'observed', 'rejected', 'in_review', 'approved'].includes(r.status))} onClick={() => void action('releases')}>Crear nueva versión</button>}
      <div className="publication-releases">{data.releases.length === 0 ? <p>No hay versiones publicadas todavía.</p> : data.releases.map((release) => <details key={release.id} open={['draft', 'observed', 'in_review', 'approved'].includes(release.status)}><summary>Versión {release.number} · {labels[release.status]} · {labels[release.access_mode]}{release.id === data.current_release_id ? ' · vigente' : ''}</summary>
        <p><strong>{release.metadata.title}</strong><br />{release.metadata.authors.join(' · ')}</p><p>{release.metadata.summary}</p>
        {release.primary_file_id && <a href={`${base}/files/${release.primary_file_id}/download`}>Descargar documento de esta versión (acceso privado)</a>}
        {product.status === 'published' && ['draft', 'observed'].includes(release.status) && <>
          <form className="publication-form" key={release.updated_at} onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); void action(`releases/${release.id}`, { ...metadata(form), product_type_id: Number(form.get('product_type_id')), research_line_id: Number(form.get('research_line_id')), subject_area_id: Number(form.get('subject_area_id')) }, 'PATCH') }}><h5>Metadatos de la versión candidata</h5><MetadataFields value={release.metadata} prefix={`release-${release.id}`} />{(['product_type_id', 'research_line_id', 'subject_area_id'] as const).map((field) => <label key={field}>{metadataLabels[field]}<select name={field} required defaultValue={release.metadata[field]}>{data.taxonomies[field].map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>)}<button className="secondary-button" disabled={busy}>Guardar metadatos</button></form>
          <form className="publication-form" onSubmit={(e) => { e.preventDefault(); void action(`releases/${release.id}/file`, new FormData(e.currentTarget)) }}><label>Documento de la nueva versión<input name="file" type="file" accept={documentAccept} data-document-upload data-max-bytes={documentMaxBytes} aria-describedby={`candidate-file-hint-${release.id}`} required /></label><p className="field-hint" id={`candidate-file-hint-${release.id}`}>PDF, DOC o DOCX. Máximo 20 MB. La última carga de esta candidata será su documento principal. El documento vigente se conserva.</p><button className="secondary-button" disabled={busy}>Adjuntar documento de versión</button></form>
          {owner && consent(release.id)}
        </>}
        {product.status === 'published' && <div className="publication-actions">
          {release.status === 'draft' && <button className="primary-button" disabled={busy} onClick={() => void action(`releases/${release.id}/submit`)}>Enviar versión a revisión</button>}
          {['observed', 'rejected'].includes(release.status) && <button className="secondary-button" disabled={busy} onClick={() => void action(`releases/${release.id}/revise`)}>Reabrir versión</button>}
          {admin && release.status === 'in_review' && <><label>Nota editorial<textarea maxLength={3000} value={notes[release.id] ?? ''} onChange={(e) => setNotes({ ...notes, [release.id]: e.target.value })} /></label>{(['observe', 'reject', 'approve'] as const).map((decision) => <button key={decision} className="secondary-button" disabled={busy || (decision !== 'approve' && !notes[release.id]?.trim())} onClick={() => void action(`releases/${release.id}/${decision}`, { note: notes[release.id] || null })}>{({ observe: 'Observar versión', reject: 'Rechazar versión', approve: 'Aprobar versión' })[decision]}</button>)}</>}
          {admin && release.status === 'approved' && <button className="primary-button" disabled={busy} onClick={() => void action(`releases/${release.id}/publish`)}>Publicar nueva versión</button>}
        </div>}
      </details>)}</div>
      {owner && product.status === 'published' && <details><summary>Solicitar corrección de metadatos o retiro</summary><form className="publication-form" key={`${data.current_release_id}-${data.revision}`} onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); const kind = String(form.get('kind')); void action('publication-requests', { kind, reason: form.get('reason'), release_id: data.current_release_id, revision: data.revision, ...(kind === 'correction' ? { proposed: metadata(form) } : {}) }) }}><label>Tipo de solicitud<select name="kind"><option value="correction">Corrección de metadatos</option><option value="withdrawal">Retiro de publicación</option></select></label><MetadataFields value={data.metadata} prefix={`correction-${product.id}`} /><label>Motivo<textarea name="reason" required maxLength={3000} /></label><p className="field-hint">La corrección no reemplaza archivos ni cambia código, responsable o estado. Un retiro bloquea el acceso público y conserva el historial.</p><button className="secondary-button" disabled={busy}>Enviar solicitud</button></form></details>}
      {admin && product.status === 'published' && <details><summary>Retirar publicación</summary><form className="publication-form" onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); void action('withdraw', { reason: form.get('reason'), confirmed: form.get('confirmed') === 'on' }) }}><label>Motivo del retiro<textarea name="reason" required maxLength={3000} /></label><label className="primary-file-choice"><input type="checkbox" name="confirmed" required /> Confirmo el retiro de la publicación y el bloqueo de sus enlaces públicos.</label><button className="secondary-button" disabled={busy}>Confirmar retiro</button></form></details>}
      <h5>Solicitudes e historial de correcciones</h5>
      {data.requests.length === 0 ? <p>No hay solicitudes registradas.</p> : data.requests.map((request) => <div className="publication-request" key={request.id}>
        <h5>{request.kind === 'correction' ? 'Corrección' : 'Retiro'} #{request.id} · {labels[request.status]}</h5>
        <p>{request.reason}</p>
        <p>Solicitó: cuenta #{request.actor_id}{request.created_at && <> · <PublicationTime value={request.created_at} /></>}</p>
        {request.proposed && <dl>{metadataFields.filter((field) => request.proposed?.[field] !== undefined).map((field) => <div key={field}><dt>{metadataLabels[field]}</dt><dd>{displayMetadata(data.taxonomies, field, request.proposed?.[field])}</dd></div>)}</dl>}
        {request.before && request.after && <CorrectionComparison before={request.before} after={request.after} taxonomies={data.taxonomies} />}
        {request.decision_reason && <p>Decisión: {request.decision_reason}</p>}
        {request.decided_by != null && <p>Decidió: cuenta #{request.decided_by}{request.decided_at && <> · <PublicationTime value={request.decided_at} /></>}</p>}
        {admin && request.actor_id !== identity.id && request.status === 'pending' && <form className="publication-form" onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); void action(`publication-requests/${request.id}/decision`, { approve: form.get('decision') === 'approve', reason: form.get('reason') }) }}><label>Decisión<select name="decision"><option value="reject">Rechazar</option><option value="approve">Aprobar</option></select></label><label>Fundamento<textarea name="reason" required maxLength={3000} /></label><button className="secondary-button" disabled={busy}>Registrar decisión</button></form>}
      </div>)}
      <details>
        <summary>Evidencias de autorización ({data.authorizations.length}) e historial de versiones</summary>
        {data.authorizations.map((entry) => <p key={`authorization-${entry.id}`}>Cuenta #{entry.actor_id} · {labels[entry.access_mode]} · {entry.declaration_version} · {formatTimestamp(entry.created_at)}</p>)}
        {data.events.map((entry) => {
          const number = versionNumbers.get(entry.release_id)
          return <p key={`event-${entry.id}`}>{number === undefined ? 'Versión no disponible' : `Versión ${number}`}: {labels[entry.from_status] ?? entry.from_status} → {labels[entry.to_status] ?? entry.to_status} · Cuenta #{entry.actor_id} · <PublicationTime value={entry.created_at} />{entry.note ? ` · ${entry.note}` : ''}</p>
        })}
        {data.authorizations.length === 0 && data.events.length === 0 && <p>No hay evidencias ni movimientos de versiones registrados.</p>}
      </details>
    </>}
  </section>
}
