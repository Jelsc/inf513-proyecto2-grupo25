import { useEffect, useState } from 'react'
import { api } from './api'
import type { CatalogIdentity, CatalogProduct } from './catalog-types'
import { formatTimestampDate } from './repository-dates'

type PageMeta = { total: number }
type ResearchProject = { id: number; title: string }
type ExtensionRecord = { id: number; title: string }
type WorkspaceData = { products: CatalogProduct[]; total: number; research: ResearchProject[]; researchTotal: number; extension: ExtensionRecord[]; extensionTotal: number }
const labels: Record<CatalogProduct['status'], string> = { draft: 'Borrador', in_review: 'En revisión', observed: 'Con observaciones', rejected: 'Rechazado', approved: 'Aprobado', published: 'Publicado', withdrawn: 'Retirado' }

export function AuthorWorkspace({ identity, onCatalog, onCreate, onResearch }: { identity: CatalogIdentity; onCatalog: () => void; onCreate: () => void; onResearch: () => void }) {
  const [data, setData] = useState<WorkspaceData | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([
      api<{ data: CatalogProduct[]; meta: PageMeta }>('/api/catalog/products?per_page=50', { signal: controller.signal }),
      api<{ data: ResearchProject[]; meta: PageMeta }>('/api/research/projects?per_page=50', { signal: controller.signal }),
      api<{ data: ExtensionRecord[]; meta: PageMeta }>('/api/extension/records?per_page=50', { signal: controller.signal }),
    ]).then(([products, research, extension]) => setData({ products: products.data, total: products.meta.total, research: research.data, researchTotal: research.meta.total, extension: extension.data, extensionTotal: extension.meta.total }))
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudo cargar el espacio de autoría.') })
    return () => controller.abort()
  }, [identity.id])

  const own = data?.products.filter((product) => product.owner_id === identity.id) ?? []
  const count = (status: CatalogProduct['status']) => own.filter((product) => product.status === status).length
  const recent = [...own].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5)
  return <section className="content author-dashboard" aria-labelledby="author-dashboard-heading">
    <div className="page-heading"><div><p className="eyebrow">Mi espacio académico</p><h1 id="author-dashboard-heading">Hola, {identity.name.split(' ')[0]}.</h1><p className="muted">Continúe sus registros o revise las observaciones editoriales.</p></div><button type="button" className="primary-button" onClick={onCreate}><span aria-hidden="true">＋</span> Nuevo producto</button></div>
    {error && <p className="alert" role="alert">{error}</p>}
    {!data ? <p className="empty-state" role="status" aria-busy={!error}>{error ? 'No están disponibles los datos del espacio.' : 'Cargando tus registros…'}</p> : <>
      {count('observed') > 0 && <section className="dashboard-attention"><span className="dashboard-attention-icon" aria-hidden="true">!</span><div><span>Requiere su atención</span><h2>Hay productos con observaciones editoriales</h2><p>Revise sus productos para consultar las indicaciones.</p></div><button type="button" className="secondary-button" onClick={onCatalog}>Revisar productos →</button></section>}
      <div className="author-summary"><div><strong>{data.total}</strong><span>Productos propios</span><small>Datos del catálogo</small></div><div><strong>{count('in_review')}</strong><span>En revisión</span><small>Hasta 50 registros cargados</small></div><div><strong>{count('observed')}</strong><span>Observados</span><small>Hasta 50 registros cargados</small></div><div><strong>{count('published')}</strong><span>Publicados</span><small>Hasta 50 registros cargados</small></div></div>
      <div className="author-workspace-grid"><section className="dashboard-panel"><div className="dashboard-panel-head"><div><p className="eyebrow">Actividad reciente</p><h2>Mis productos</h2></div><button type="button" className="text-button" onClick={onCatalog}>Ver todos →</button></div>
        {recent.length ? <div className="dashboard-rows">{recent.map((product) => <div className="dashboard-row" key={product.id}><p><strong>{product.title}</strong><small>{product.code} · {formatTimestampDate(product.updated_at)}</small></p><span className={`catalog-status ${product.status}`}>{labels[product.status]}</span></div>)}</div> : <p className="dashboard-empty">Todavía no hay productos académicos asociados a su cuenta.</p>}
      </section><section className="dashboard-panel dashboard-author-activity"><div className="dashboard-panel-head"><div><p className="eyebrow">Trazabilidad</p><h2>Actividad editorial</h2></div></div><p className="dashboard-empty">El historial editorial se consulta en cada producto.</p><button type="button" className="text-button" onClick={onCatalog}>Ir a mis productos →</button><div className="dashboard-related"><h3>Investigación y vinculación</h3><p>{data.researchTotal} proyectos · {data.extensionTotal} actividades</p><button type="button" className="text-button" onClick={onResearch}>Abrir registros →</button></div></section></div>
    </>}
  </section>
}
