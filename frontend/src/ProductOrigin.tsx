import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './api'
import { Pagination } from './Pagination'
import { useApiData } from './useApiData'
import './product-origin.css'

type Snapshot = { id: string; name: string; summary: string }
type OwnerOrigin = Snapshot & { academic_product_id: number; status: 'pending' | 'approved' | 'rejected' }
type ReviewOrigin = Snapshot & { product_code: string }
const originStatus = { pending: 'Pendiente de revisión', approved: 'Aprobado para difusión', rejected: 'Difusión rechazada' }

export function ProductOriginEditor({ sourcePath, products }: {
  sourcePath: string; products: { id: number; code: string; title: string }[]
}) {
  const endpoint = `/api${sourcePath}/origins`
  const formId = useId()
  const { state, reload } = useApiData<OwnerOrigin[]>(endpoint, 'No se pudieron cargar los orígenes.')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function change(path: string, options: RequestInit, message: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api(path, options)
      setNotice(message)
      reload()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el cambio.')
    } finally {
      setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void change(endpoint, { method: 'POST', body: JSON.stringify({ product_id: Number(data.get('product_id')), name: data.get('name'), summary: data.get('summary') }) }, 'El texto quedó pendiente de revisión editorial.')
  }

  const available = state.status === 'ready' ? products.filter((product) => !state.data.some((origin) => origin.academic_product_id === product.id)) : []
  return <section className="product-origin-editor public-description" aria-labelledby="origin-editor-title">
    <h2 id="origin-editor-title">Origen para difusión</h2>
    <p>Enviá un nombre y un resumen breve para mostrar en la ficha pública del producto. El texto necesita aprobación editorial y solo se muestra cuando el producto está publicado. Dejá fuera nombres de participantes, notas, identificadores y enlaces internos.</p>
    <p className="module-hint">Si el producto está en borrador, el texto espera a que lo envíes a revisión. Desvincular el producto o cambiar el nombre o la descripción del registro retira el texto.</p>
    {error && <p className="alert" role="alert">{error}</p>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {state.status === 'loading' && <p role="status">Cargando orígenes…</p>}
    {state.status === 'error' && <p className="alert" role="alert">{state.message} <button type="button" className="text-button" onClick={reload}>Reintentar</button></p>}
    {state.status === 'ready' && state.data.map((origin) => <div className="product-origin-snapshot" key={origin.id}>
      <h3>{products.find(({ id }) => id === origin.academic_product_id)?.code} · {originStatus[origin.status]}</h3>
      <p><strong>{origin.name}</strong></p><p>{origin.summary}</p>
      <button type="button" className="secondary-button" disabled={busy}
        onClick={() => void change(`${endpoint}/${origin.id}`, { method: 'DELETE' }, 'El texto de origen fue retirado.')}>Retirar texto de origen</button>
    </div>)}
    {available.length > 0 && <form className="product-origin-form" onSubmit={submit}>
      <div className="product-origin-field">
        <label htmlFor={`${formId}-product`}>Producto vinculado</label>
        <select id={`${formId}-product`} name="product_id" required defaultValue="">
          <option value="" disabled>Seleccioná un producto</option>
          {available.map((product) => <option key={product.id} value={product.id}>{product.title} · {product.code}</option>)}
        </select>
      </div>
      <label>Nombre para difusión<input name="name" required maxLength={255} /></label>
      <label>Resumen para difusión (hasta 500 caracteres)<textarea name="summary" required rows={3} maxLength={500} /></label>
      <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Enviando…' : 'Enviar origen a revisión'}</button>
    </form>}
  </section>
}

export function ProductOriginReview() {
  const [open, setOpen] = useState(false)
  return <details className="product-origin-review" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Orígenes para difusión</summary>
    {open && <OriginReviewQueue />}
  </details>
}

function OriginReviewQueue() {
  const [page, setPage] = useState(1)
  const endpoint = '/api/admin/catalog/origin-review'
  const { state, reload } = useApiData<{ items: ReviewOrigin[]; last_page: number }>(`${endpoint}?page=${page}`, 'No se pudo cargar la revisión de orígenes.')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function decide(id: string, decision: 'approved' | 'rejected') {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api(`${endpoint}/${id}/decision`, { method: 'POST', body: JSON.stringify({ decision }) })
      setNotice(decision === 'approved' ? 'El texto quedó aprobado para difusión.' : 'La difusión del texto fue rechazada.')
      reload()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo registrar la decisión.')
      reload()
    } finally {
      setBusy(false)
    }
  }

  return <div className="product-origin-review-content">
    <p>Revisá el texto tal como aparecerá en la ficha pública del producto. La aprobación de este texto no publica el producto.</p>
    {error && <p className="alert" role="alert">{error}</p>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {state.status === 'loading' && <p role="status">Cargando orígenes para revisión…</p>}
    {state.status === 'error' && <p className="alert" role="alert">{state.message} <button type="button" className="text-button" onClick={reload}>Reintentar</button></p>}
    {state.status === 'ready' && <>
      {page > state.data.last_page ? <button type="button" className="secondary-button" onClick={() => setPage(state.data.last_page)}>Volver a los envíos pendientes</button>
        : state.data.items.length === 0 ? <p>No hay orígenes pendientes de revisión.</p> : <ul className="review-queue-list">{state.data.items.map((origin) => <li key={origin.id}>
          <div className="review-queue-product"><span className="catalog-code">{origin.product_code}</span><h3>{origin.name}</h3><p>{origin.summary}</p></div>
          <div className="review-queue-actions">
            <button type="button" className="secondary-button" disabled={busy} onClick={() => void decide(origin.id, 'rejected')}>Rechazar difusión</button>
            <button type="button" className="primary-button" disabled={busy} onClick={() => void decide(origin.id, 'approved')}>Aprobar para difusión</button>
          </div>
        </li>)}</ul>}
      {state.data.last_page > 1 && page <= state.data.last_page && <Pagination className="catalog-pagination" label="Páginas de orígenes pendientes" page={page} lastPage={state.data.last_page} busy={busy} onPageChange={setPage} />}
    </>}
  </div>
}
