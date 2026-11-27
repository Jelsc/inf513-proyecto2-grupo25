import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { api, ApiError } from './api'
import { CatalogDialog } from './CatalogDialog'
import { CreationReview } from './GuidedForm'
import type { CatalogIdentity, CatalogProduct, ProductFile } from './catalog-types'
import { useApiData } from './useApiData'

type AccessMode = 'restricted' | 'public'
type Declaration = { declaration: string; declaration_version: string }
type RecordedAuthorization = { context: string; access: AccessMode }
type ReviewProps = { product: CatalogProduct; identity: CatalogIdentity }
type WorkflowAction = 'submit' | 'revise' | 'publish'

function ReviewConfirmation({ product, identity, recorded, onRecorded, onConfirm, onClose }: ReviewProps & {
  recorded: RecordedAuthorization | null
  onRecorded: (value: RecordedAuthorization) => void
  onConfirm: (product: CatalogProduct) => void
  onClose: () => void
}) {
  const base = `/api/catalog/products/${product.id}`
  const owner = identity.id === product.owner_id
  const files = useApiData<ProductFile[]>(`${base}/files`, 'No se pudieron cargar los documentos.')
  const primaryFile = files.state.status === 'ready' ? files.state.data.find((file) => file.is_active && file.is_primary) : undefined
  const declaration = useApiData<Declaration>(owner && primaryFile ? `${base}/publication` : null, 'No se pudo cargar la declaración.')
  const terms = declaration.state.status === 'ready' ? declaration.state.data : null
  const authors = [...product.authors].sort((a, b) => a.position - b.position).map((author) => author.name)
  const context = primaryFile && terms ? JSON.stringify([
    product.id, product.title, authors, product.career_unit, product.production_year, product.summary, product.keywords,
    product.product_type.id, product.research_line.id, product.subject_area.id, primaryFile.id, terms.declaration_version,
  ]) : null
  const saved = recorded && recorded.context === context ? recorded : null
  const [access, setAccess] = useState<AccessMode>('restricted')
  const [accepted, setAccepted] = useState(false)
  const [pending, setPending] = useState<'authorization' | 'submit' | null>(null)
  const [error, setError] = useState('')
  const busy = pending !== null
  const canRecord = owner && !!terms && context !== null && !saved

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || files.state.status === 'loading') return
    setError('')
    if (accepted && canRecord && terms) {
      setPending('authorization')
      try {
        await api(`${base}/authorization`, { method: 'POST', body: JSON.stringify({ accepted: true, declaration_version: terms.declaration_version, access_mode: access }) })
        onRecorded({ context, access })
      } catch (reason) {
        setError(`No se pudo confirmar la autorización y no se intentó el envío. ${reason instanceof Error ? reason.message : 'Intente nuevamente.'}`)
        setPending(null)
        return
      }
    }

    setPending('submit')
    try {
      const { data } = await api<{ data: CatalogProduct }>(`${base}/submit`, { method: 'POST' })
      onConfirm(data)
    } catch (reason) {
      // A lost response or concurrent submission can leave the product in review.
      if (!(reason instanceof ApiError) || reason.status === 409 || reason.status >= 500) {
        const current = await api<{ data: CatalogProduct }>(base).catch(() => null)
        if (current?.data.status === 'in_review') {
          onConfirm(current.data)
          return
        }
      }
      setError(`No se pudo confirmar el envío a revisión. ${reason instanceof Error ? reason.message : 'Intente nuevamente.'}`)
      setPending(null)
    }
  }

  return <CatalogDialog title="Enviar a revisión" description={`${product.code} · El envío inicia la revisión editorial. No publica el producto.`} busy={busy} onClose={onClose}>
    <CreationReview entries={[
      { label: 'Título', value: product.title },
      { label: 'Autoría', value: authors.join(' · ') },
      { label: 'Carrera o unidad', value: product.career_unit },
      { label: 'Tipo de producto', value: product.product_type.name },
      { label: 'Año de producción', value: String(product.production_year) },
      { label: 'Documento principal', value: primaryFile?.original_name ?? (files.state.status === 'loading' ? 'Cargando…' : files.state.status === 'error' ? 'No se pudo verificar.' : 'Sin documento principal activo') },
    ]} />
    <form onSubmit={confirm}>
      <fieldset className="catalog-review-authorization" disabled={busy}>
        <legend>Autorización de difusión</legend>
        {saved ? <p className="success-message" role="status">Autorización registrada: acceso {saved.access === 'public' ? 'público' : 'restringido'}. No vuelve a registrarse al reintentar el envío.</p>
          : !owner ? <p>Solo la persona responsable del producto puede registrar la autorización.</p>
          : files.state.status === 'loading' ? <p role="status">Cargando documentos…</p>
          : files.state.status === 'error' ? <p role="alert">{files.state.message} <button type="button" className="text-button" onClick={files.reload}>Reintentar documentos</button></p>
          : !primaryFile ? <p>Para autorizar la difusión, primero adjunte o seleccione un documento principal.</p>
          : declaration.state.status === 'loading' ? <p role="status">Cargando declaración…</p>
          : declaration.state.status === 'error' ? <p role="alert">{declaration.state.message} <button type="button" className="text-button" onClick={declaration.reload}>Reintentar declaración</button></p>
          : <>
            <p>{declaration.state.data.declaration}</p>
            <label>Modalidad de acceso
              <select value={access} onChange={(event) => setAccess(event.target.value as AccessMode)}>
                <option value="restricted">Restringido: responsable y administración</option>
                <option value="public">Público: descarga abierta</option>
              </select>
            </label>
            <label className="primary-file-choice"><input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} /> Acepto esta declaración para los metadatos y el documento seleccionados.</label>
          </>}
        {!saved && <p className="module-hint">Puede enviar el producto a revisión sin registrar una autorización. Para publicarlo se requiere una autorización vigente.</p>}
      </fieldset>
      {error && <p className="alert catalog-review-status" role="alert">{error}</p>}
      {pending && <p className="catalog-review-status" role="status">{pending === 'authorization' ? 'Registrando autorización…' : 'Enviando a revisión…'}</p>}
      <div className="creation-actions">
        <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Cancelar</button>
        <button type="submit" className="primary-button" disabled={busy || files.state.status === 'loading'}>{accepted && canRecord ? 'Autorizar y enviar a revisión' : 'Confirmar envío'}</button>
      </div>
    </form>
  </CatalogDialog>
}

export function ProductReviewActions({ product, identity, onChanged, compact = false }: ReviewProps & {
  onChanged: (updated: CatalogProduct) => void; compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [recorded, setRecorded] = useState<RecordedAuthorization | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const noticeRef = useRef<HTMLParagraphElement>(null)
  const administrator = identity.role === 'administrator'
  const canManage = administrator || product.owner_id === identity.id
  const base = `/api/catalog/products/${product.id}`

  useEffect(() => {
    if (notice) noticeRef.current?.focus()
  }, [notice])

  function complete(action: WorkflowAction, updated: CatalogProduct) {
    setOpen(false)
    setError('')
    setNotice(action === 'submit' ? 'El producto se envió a revisión.' : action === 'revise' ? 'El producto volvió a borrador para su corrección.' : 'El producto ya está publicado.')
    onChanged(updated)
  }

  async function transition(action: 'revise' | 'publish') {
    if (pending) return
    setPending(true)
    setError('')
    setNotice('')
    try {
      const path = action === 'publish' ? `/api/admin/catalog/products/${product.id}/publish` : `${base}/revise`
      const { data } = await api<{ data: CatalogProduct }>(path, { method: 'POST' })
      complete(action, data)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el estado del producto.')
    } finally {
      setPending(false)
    }
  }

  const className = compact ? 'text-button' : 'primary-button'
  return <>
    {error && <p className="alert" role="alert">{error}</p>}
    {notice && <p className="success-message" role="status" ref={noticeRef} tabIndex={-1}>{notice}</p>}
    {administrator && product.status === 'approved' && <button className={className} type="button" disabled={pending} onClick={() => void transition('publish')}>Publicar producto</button>}
    {canManage && product.status === 'draft' && <button className={className} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>Enviar a revisión</button>}
    {canManage && ['observed', 'rejected'].includes(product.status) && <button className={className} type="button" disabled={pending} onClick={() => void transition('revise')}>{product.status === 'observed' ? 'Volver a borrador' : 'Reabrir en borrador'}</button>}
    {!compact && product.status === 'in_review' && <p className="module-hint">El producto está en revisión. No se pueden cambiar sus datos ni documentos.</p>}
    {open && <ReviewConfirmation product={product} identity={identity} recorded={recorded} onRecorded={setRecorded} onConfirm={(updated) => complete('submit', updated)} onClose={() => setOpen(false)} />}
  </>
}
