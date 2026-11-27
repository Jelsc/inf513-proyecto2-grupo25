import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './api'
import { PublicationLifecycle } from './PublicationLifecycle'
import { documentAccept, documentMaxBytes } from './document-upload'
import { Pagination } from './Pagination'
import { formatTimestamp } from './repository-dates'
import type { CatalogIdentity, CatalogProduct, ProductFile, ProductHistoryEvent, ProductStatus, StaffIdentity } from './catalog-types'
import { useApiData } from './useApiData'
import { ProductOriginReview } from './ProductOrigin'

type EditorialProps = { product: CatalogProduct; identity: CatalogIdentity; onChanged: () => void; mode?: 'full' | 'documents' | 'files-history'; onBusyChange?: (busy: boolean) => void }

const statusLabel: Record<ProductStatus, string> = {
  draft: 'Borrador',
  in_review: 'En revisión',
  observed: 'Con observaciones',
  rejected: 'Rechazado',
  approved: 'Aprobado',
  published: 'Publicado',
  withdrawn: 'Retirado',
}

function formatDate(value: string | null) {
  return value ? formatTimestamp(value) : '—'
}

function fileSize(size: number) {
  const unit = size < 1024 ? [1, 'B'] as const : size < 1024 * 1024 ? [1024, 'KB'] as const : [1024 * 1024, 'MB'] as const
  return `${new Intl.NumberFormat('es', { maximumFractionDigits: unit[0] === 1 ? 0 : 1 }).format(size / unit[0])} ${unit[1]}`
}

export function ProductEditorialPanel({ product, identity, onChanged, mode = 'full', onBusyChange }: EditorialProps) {
  const administrator = identity.role === 'administrator'
  const canManage = (administrator || product.owner_id === identity.id) && ['draft', 'observed'].includes(product.status)
  const [detailRevision, setDetailRevision] = useState(0)
  const base = `/api/catalog/products/${product.id}`
  const files = useApiData<ProductFile[]>(`${base}/files`, 'No se pudieron cargar los documentos.', detailRevision)
  const history = useApiData<ProductHistoryEvent[]>(mode === 'documents' ? null : `${base}/history`, 'No se pudo cargar el historial editorial.', detailRevision)
  const [saving, setSaving] = useState(false)
  const [isPrimary, setIsPrimary] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [publicationBusy, setPublicationBusy] = useState(false)
  useEffect(() => { onBusyChange?.(saving || publicationBusy) }, [saving, publicationBusy, onBusyChange])

  function reloadDetails() {
    setDetailRevision((revision) => revision + 1)
    onChanged()
  }

  async function uploadFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const formElement = event.currentTarget
    setSaving(true)
    setError('')
    setNotice('')
    const form = new FormData(event.currentTarget)
    form.set('is_primary', isPrimary ? '1' : '0')
    try {
      await api(`/api/catalog/products/${product.id}/files`, { method: 'POST', body: form })
      setNotice('El documento quedó guardado de forma privada.')
      formElement.reset()
      setIsPrimary(false)
      reloadDetails()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo adjuntar el documento.')
    } finally {
      setSaving(false)
    }
  }

  async function fileAction(file: ProductFile, action: 'primary' | 'archive') {
    if (saving) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await api(`/api/catalog/products/${product.id}/files/${file.id}/${action === 'primary' ? 'primary' : 'archive'}`, {
        method: action === 'primary' ? 'PATCH' : 'POST',
      })
      setNotice(action === 'primary' ? 'El documento principal se actualizó.' : 'El documento se archivó; el archivo se conserva en el historial.')
      reloadDetails()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el documento.')
    } finally {
      setSaving(false)
    }
  }

  return <section className="product-editorial-panel" aria-label={mode === 'documents' ? `Documentos de ${product.code}` : `Documentos e historial de ${product.code}`}>
    <div className="product-editorial-heading">{mode === 'full' && <h4>Documentos e historial</h4>}<span className={`catalog-status ${product.status}`}>{statusLabel[product.status]}</span></div>
    {error && <p className="alert" role="alert">{error}</p>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {canManage && <form className="product-file-form" onSubmit={uploadFile}>
      <label htmlFor={`product-file-${product.id}`}>Adjuntar documento (PDF, DOC o DOCX)<input id={`product-file-${product.id}`} name="file" type="file" accept={documentAccept} data-document-upload data-max-bytes={documentMaxBytes} aria-describedby={`product-file-hint-${product.id}`} required /></label>
      <label className="primary-file-choice"><input name="is_primary" type="checkbox" checked={isPrimary} onChange={(event) => setIsPrimary(event.target.checked)} /> Establecer como documento principal</label>
      <p className="module-hint" id={`product-file-hint-${product.id}`}>Máximo 20 MB. La carga no autoriza la difusión. Solo el documento de la versión vigente con autorización pública permite descargas públicas.</p>
      <button className="secondary-button" type="submit" disabled={saving} aria-busy={saving}>{saving ? 'Guardando…' : 'Adjuntar archivo'}</button>
    </form>}
      <div className="product-file-list"><h5>Archivos adjuntos</h5>
      {files.state.status === 'loading' ? <p className="module-state" role="status">Cargando documentos…</p>
        : files.state.status === 'error' ? <p className="alert" role="alert">No se pudieron cargar los documentos. <button type="button" className="text-button" onClick={files.reload}>Reintentar documentos</button></p>
        : files.state.data.length === 0 ? <p className="module-state">No hay documentos adjuntos.</p> : <ul>{files.state.data.map((file) => <li key={file.id}>
        <div><strong>{file.original_name}</strong><span>{fileSize(file.size_bytes)} · carga {file.version}{file.is_primary ? ' · principal' : ''}{file.is_active ? '' : ' · archivado'}</span><small>Adjuntó {file.uploaded_by?.name ?? 'una persona'} · {formatDate(file.created_at)}{file.archived_at ? ` · Archivado ${formatDate(file.archived_at)}` : ''}</small></div>
         <div className="product-file-actions">{file.is_active && <a className="text-button" href={`/api/catalog/products/${product.id}/files/${file.id}/download`}>Descargar</a>}{canManage && file.is_active && !file.is_primary && <button type="button" className="text-button" disabled={saving} onClick={() => void fileAction(file, 'primary')}>Hacer principal</button>}{canManage && file.is_active && <button type="button" className="text-button" disabled={saving} onClick={() => void fileAction(file, 'archive')}>Archivar</button>}</div>
      </li>)}</ul>}</div>
      {mode !== 'documents' && <>
      {product.status === 'in_review' && <p className="module-hint">El producto está en revisión. No se pueden cambiar sus datos ni documentos.</p>}
      <div className="product-history"><h5>Historial editorial</h5>
        {history.state.status === 'loading' ? <p className="module-state" role="status">Cargando historial editorial…</p>
          : history.state.status === 'error' ? <p className="alert" role="alert">No se pudo cargar el historial editorial. <button type="button" className="text-button" onClick={history.reload}>Reintentar historial editorial</button></p>
          : history.state.data.length === 0 ? <p className="module-state">Todavía no hay movimientos editoriales.</p> : <ol>{history.state.data.map((event) => <li key={event.id}><div><strong>{event.from_status ? statusLabel[event.from_status as ProductStatus] : 'Registro'} → {statusLabel[event.to_status as ProductStatus] ?? event.to_status}</strong><span>{event.actor?.name ?? 'Cuenta' } · {formatDate(event.created_at)}</span>{event.note && <p>{event.note}</p>}</div></li>)}</ol>}
      </div>
      </>}
    {mode === 'full' && <PublicationLifecycle product={product} identity={identity} onChanged={onChanged} onBusyChange={setPublicationBusy} />}
  </section>
}

type PendingReview = Pick<CatalogProduct, 'id' | 'code' | 'title' | 'submitted_at'> & {
  authors: string[]
  status: 'in_review' | 'approved'
  review_release_id: number | null
}
type ReviewQueueResult = { data: (CatalogProduct | PendingReview)[]; meta?: { current_page: number; last_page: number; total: number } }
type ReviewAction = 'observe' | 'reject' | 'approve' | 'publish'
type ReviewEvidence = {
  metadata: { title: string; summary: string; authors: string[]; career_unit: string; production_year: number; keywords: string[] }
  file: Pick<ProductFile, 'id' | 'original_name' | 'size_bytes'> | null
  authorization: { access_mode: 'public' | 'restricted'; declaration_version: string } | null
}

function reviewQueueUrl(page: number) {
  return `/api/admin/catalog/review-queue?per_page=50${page > 1 ? `&page=${page}` : ''}`
}

function ReviewEvidencePanel({ id, publication }: { id: number; publication?: { replacement: boolean; busy: boolean; publish: () => void } }) {
  const [evidence, setEvidence] = useState<ReviewEvidence | null>(null)
  const [error, setError] = useState('')
  const url = `/api/admin/catalog/products/${id}/review-evidence`
  useEffect(() => {
    const controller = new AbortController()
    void api<{ data: ReviewEvidence }>(url, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setEvidence(data) })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudo cargar la evidencia editorial.') })
    return () => controller.abort()
  }, [url])

  return <section className="review-evidence" aria-label="Evidencia editorial">
    <h4>Evidencia del envío</h4>
    {error ? <p role="alert" className="alert">{error}</p> : !evidence ? <p className="module-state" role="status" aria-busy="true">Cargando evidencia editorial…</p> : <>
      <p>{evidence.metadata.summary}</p>
      <p>{evidence.metadata.authors.join(' · ')} · {evidence.metadata.career_unit} · {evidence.metadata.production_year}</p>
      {evidence.metadata.keywords.length > 0 && <p>Palabras clave: {evidence.metadata.keywords.join(', ')}</p>}
      <div className="product-file-list"><h5>Documento principal</h5>{evidence.file ? <ul><li>
        <div><strong>{evidence.file.original_name}</strong><span>{fileSize(evidence.file.size_bytes)}</span></div>
        {!publication && <div className="product-file-actions"><a className="text-button" href={`${url}/${evidence.file.id}/download`}>Descargar documento</a></div>}
      </li></ul> : <p className="module-state">No hay un documento principal activo.</p>}</div>
      <p className="module-hint">{evidence.authorization ? `Autorización registrada: acceso ${evidence.authorization.access_mode === 'public' ? 'público' : 'restringido'}.` : 'No consta una autorización vigente para este documento y sus metadatos.'}</p>
      {publication && <button type="button" className="primary-button" disabled={publication.busy || !evidence.file || !evidence.authorization} onClick={publication.publish}>
        {publication.replacement ? 'Publicar nueva versión' : 'Publicar producto'}
      </button>}
    </>}
  </section>
}

export function ProductReviewQueue({ identity, onChanged }: { identity: CatalogIdentity | StaffIdentity; onChanged: () => void }) {
  const [result, setResult] = useState<ReviewQueueResult>({ data: [] })
  const [notes, setNotes] = useState<Record<number, string>>({})
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [savingId, setSavingId] = useState<number | null>(null)
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    void api<ReviewQueueResult>(reviewQueueUrl(page), { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResult(data) })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudo cargar la cola editorial.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [page])

  async function decide(product: CatalogProduct | PendingReview, outcome: ReviewAction) {
    const note = notes[product.id]?.trim() ?? ''
    if ((outcome === 'observe' || outcome === 'reject') && !note) {
      setError('Escribí una observación antes de devolver o rechazar el producto.')
      return
    }
    setSavingId(product.id)
    setError('')
    setNotice('')
    const candidate = 'review_release_id' in product ? product.review_release_id : null
    try {
      const action = candidate ? `releases/${candidate}/review/${outcome}` : outcome
      await api(`/api/admin/catalog/products/${product.id}/${action}`, {
        method: 'POST',
        body: outcome === 'publish' ? undefined : JSON.stringify({ note: note || null }),
      })
      setExpandedId(null)
      setNotes((current) => ({ ...current, [product.id]: '' }))
      if (outcome === 'approve' && identity.role === 'administrative_staff') {
        setResult((current) => ({
          ...current,
          data: current.data.map((item) => item.id === product.id ? { ...item, status: 'approved' } : item),
        }))
      } else {
        setResult((current) => ({
          data: current.data.filter(({ id }) => id !== product.id),
          meta: current.meta && { ...current.meta, total: Math.max(0, current.meta.total - 1) },
        }))
      }
      const messages: Record<ReviewAction, string> = {
        observe: 'Se registraron las observaciones para la persona responsable.',
        reject: 'El envío quedó rechazado con la nota registrada.',
        approve: identity.role === 'administrative_staff' ? 'El envío quedó aprobado y pendiente de publicación.' : 'El producto quedó aprobado. Podés publicarlo desde el listado del catálogo.',
        publish: candidate ? 'La nueva versión quedó publicada.' : 'El producto quedó publicado.',
      }
      setNotice(messages[outcome])
      onChanged()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo registrar la decisión editorial.')
      setSavingId(null)
      return
    }
    try {
      const updated = await api<ReviewQueueResult>(reviewQueueUrl(page))
      setResult(updated)
      if (updated.meta && page > updated.meta.last_page) {
        setLoading(true)
        setPage(updated.meta.last_page)
      }
    } catch {
      setError('No se pudo actualizar la cola editorial. Volvé a abrirla para ver el estado actual.')
    } finally {
      setSavingId(null)
    }
  }

  const count = result.meta?.total ?? result.data.length
  return <><section className="product-review-queue" aria-labelledby="review-queue-heading">
    <div className="product-review-heading"><div><h2 id="review-queue-heading">Cola de revisión</h2><p className="muted">{identity.role === 'administrative_staff' ? 'Los envíos esperan revisión o publicación.' : 'Los envíos esperan una decisión editorial.'}</p></div><span className="count">{count} {count === 1 ? 'envío' : 'envíos'}</span></div>
    {error && <p className="alert" role="alert">{error}</p>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {loading ? <p className="module-state" role="status" aria-busy="true">Cargando cola de revisión…</p> : result.data.length === 0 ? <p className="module-state" role="status">{identity.role === 'administrative_staff' ? 'No hay productos pendientes de revisión o publicación.' : 'No hay productos pendientes de revisión.'}</p> : <ul className="review-queue-list">{result.data.map((product) => {
      const scoped = 'review_release_id' in product
      const staff = identity.role === 'administrative_staff'
      const readyForPublication = staff && scoped && product.status === 'approved'
      const open = expandedId === product.id
      const evidenceLabel = staff ? (open ? 'Cerrar evidencia' : 'Ver evidencia') : (open ? 'Cerrar documentos' : `Ver documentos (${scoped ? 0 : product.active_files_count})`)
      return <li key={product.id}>
        <div className="review-queue-product"><span className="catalog-code">{product.code}</span><h3>{product.title}</h3><p>{scoped ? product.authors.join(' · ') : `${product.product_type.name} · ${product.authors.map((author) => author.name).join(' · ')}`}</p>{scoped && product.review_release_id ? <p>Nueva versión</p> : product.submitted_at && <p>Enviado {formatDate(product.submitted_at)}</p>}
          <button type="button" className="text-button" aria-expanded={open} onClick={() => setExpandedId(open ? null : product.id)}>{evidenceLabel}</button>
          {open && (staff ? <ReviewEvidencePanel id={product.id} publication={readyForPublication ? {
            replacement: product.review_release_id !== null,
            busy: savingId !== null,
            publish: () => void decide(product, 'publish'),
          } : undefined} /> : !scoped && <ProductEditorialPanel product={product} identity={identity} onChanged={onChanged} />)}
        </div>
        {readyForPublication ? <div className="review-queue-actions"><span className="catalog-status approved">Aprobado · Pendiente de publicación</span></div>
          : <div className="review-queue-actions"><label htmlFor={`review-note-${product.id}`}>Observación o nota<textarea id={`review-note-${product.id}`} rows={3} maxLength={3000} value={notes[product.id] ?? ''} onChange={(event) => setNotes((current) => ({ ...current, [product.id]: event.target.value }))} /></label><div><button type="button" className="secondary-button" disabled={savingId !== null} onClick={() => void decide(product, 'observe')}>Observar</button><button type="button" className="secondary-button" disabled={savingId !== null} onClick={() => void decide(product, 'reject')}>Rechazar</button><button type="button" className="primary-button" disabled={savingId !== null} onClick={() => void decide(product, 'approve')}>Aprobar</button></div></div>}
      </li>
    })}</ul>}
    {result.meta && result.meta.last_page > 1 && <Pagination className="catalog-pagination" label="Páginas de la cola editorial" page={page} lastPage={result.meta.last_page} busy={loading || savingId !== null} onPageChange={(next) => { setLoading(true); setError(''); setExpandedId(null); setPage(next) }} />}
  </section><ProductOriginReview /></>
}
