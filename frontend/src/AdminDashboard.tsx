import { useEffect, useState } from 'react'
import { api } from './api'
import type { CatalogProduct } from './catalog-types'

type Report = { business: { academic_products_total: number; published_products: number; research_projects: number; extension_records: number; by_status: Record<string, number>; by_year: { production_year: number; total: number }[] } }
export type AdminSection = 'dashboard' | 'review' | 'users' | 'news' | 'catalog' | 'modules' | 'reports' | 'audit' | 'backups' | 'settings' | 'campaign'
const statusLabels: Record<string, string> = { draft: 'Borrador', in_review: 'En revisión', observed: 'Observado', rejected: 'Rechazado', approved: 'Aprobado', published: 'Publicado', withdrawn: 'Retirado' }
const destinations: { key: AdminSection; label: string; description: string }[] = [
  { key: 'users', label: 'Usuarios', description: 'Cuentas y perfiles institucionales' },
  { key: 'news', label: 'Noticias', description: 'Actualidad y destacados públicos' },
  { key: 'catalog', label: 'Catálogo', description: 'Productos y clasificaciones' },
  { key: 'review', label: 'Revisión editorial', description: 'Decisiones sobre envíos pendientes' },
  { key: 'campaign', label: 'Campaña de digitalización', description: 'Propósito, meta y donaciones de prueba' },
  { key: 'audit', label: 'Auditoría', description: 'Bitácora de acciones administrativas' },
  { key: 'settings', label: 'Configuración', description: 'Datos institucionales y navegación' },
  { key: 'reports', label: 'Reportes', description: 'Producción y acceso' },
  { key: 'backups', label: 'Respaldos', description: 'Copias cifradas y recuperación aislada' },
]

export function AdminDashboard({ onNavigate, allowedSections, classificationOnly = false }: { onNavigate: (section: AdminSection) => void; allowedSections: readonly AdminSection[]; classificationOnly?: boolean }) {
  const [report, setReport] = useState<Report | null>(null)
  const [queue, setQueue] = useState<CatalogProduct[] | null>(null)
  const [reportError, setReportError] = useState('')
  const [queueError, setQueueError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void api<{ data: Report }>('/api/admin/reports', { signal: controller.signal })
      .then((result) => setReport(result.data))
      .catch(() => { if (!controller.signal.aborted) setReportError('No se pudieron cargar los indicadores.') })
    void api<{ data: CatalogProduct[] }>('/api/admin/catalog/review-queue?per_page=50', { signal: controller.signal })
      .then((result) => setQueue(result.data))
      .catch(() => { if (!controller.signal.aborted) setQueueError('No se pudo cargar la cola editorial.') })
    return () => controller.abort()
  }, [])

  return <section className="content admin-dashboard" aria-labelledby="admin-dashboard-heading">
    <div className="page-heading"><div><h1 id="admin-dashboard-heading">Estado del repositorio</h1><p className="muted">Resumen de datos institucionales y accesos a las áreas de gestión.</p></div>{allowedSections.includes('reports') && <button type="button" className="secondary-button" onClick={() => onNavigate('reports')}>Ver informes</button>}</div>
    {reportError && <p className="alert" role="alert">{reportError}</p>}
    <div className="admin-summary">{report ? [[report.business.academic_products_total, 'Productos registrados'], [report.business.published_products, 'Publicaciones vigentes'], [report.business.research_projects, 'Proyectos de investigación'], [report.business.extension_records, 'Registros de extensión']].map(([value, label]) => <div key={String(label)}><strong>{Number(value).toLocaleString('es')}</strong><span>{label}</span><small>Datos institucionales</small></div>) : <p className="empty-state" role="status" aria-busy={!reportError}>{reportError ? 'Indicadores no disponibles.' : 'Cargando indicadores…'}</p>}</div>
    {report && <div className="admin-dashboard-grid">
      <section className="dashboard-panel"><div className="dashboard-panel-head"><div><p className="eyebrow">Producción por año</p><h2>Productos académicos</h2></div></div>
        {report.business.by_year.length ? <div className="dashboard-bars" role="list" aria-label="Productos por año">{report.business.by_year.map((row) => { const max = Math.max(...report.business.by_year.map((item) => Number(item.total)), 1); return <div className="dashboard-bar" role="listitem" key={row.production_year}><strong>{Number(row.total).toLocaleString('es')}</strong><span className="dashboard-bar-track"><i style={{ height: `${Number(row.total) / max * 100}%` }} /></span><span>{row.production_year}</span></div> })}</div> : <p className="dashboard-empty">Todavía no hay producción anual registrada.</p>}
      </section>
      <section className="dashboard-panel"><div className="dashboard-panel-head"><div><p className="eyebrow">Flujo editorial</p><h2>Por estado</h2></div></div>
        {Object.keys(report.business.by_status).length ? <div className="dashboard-status-bars">{Object.entries(report.business.by_status).map(([status, value]) => { const total = Number(value); const max = Math.max(...Object.values(report.business.by_status).map(Number), 1); return <div key={status}><p><span>{statusLabels[status] ?? status}</span><strong>{total.toLocaleString('es')}</strong></p><span className="dashboard-status-track"><i style={{ width: `${total / max * 100}%` }} /></span></div> })}</div> : <p className="dashboard-empty">Todavía no hay productos registrados.</p>}
      </section>
    </div>}
    <section className="dashboard-panel dashboard-queue"><div className="dashboard-panel-head"><div><p className="eyebrow">Cola editorial</p><h2>Requieren atención</h2></div><button type="button" className="text-button" onClick={() => onNavigate('review')}>Ver cola →</button></div>
      {queueError ? <p className="dashboard-empty" role="alert">{queueError}</p> : !queue ? <p className="dashboard-empty" role="status" aria-busy="true">Cargando cola editorial…</p> : !queue.length ? <p className="dashboard-empty">No hay productos pendientes de revisión.</p> : <><div className="dashboard-rows">{queue.slice(0, 5).map((product) => <div className="dashboard-row" key={product.id}><p><strong>{product.title}</strong><small>{product.code}</small></p><span className={`catalog-status ${product.status}`}>{statusLabels[product.status] ?? product.status}</span></div>)}</div><p className="dashboard-footnote">Mostrando hasta 5 productos de la cola cargada.</p></>}
    </section>
    <section className="admin-destinations" aria-label="Áreas de trabajo del repositorio">{destinations.filter((destination) => allowedSections.includes(destination.key)).map((destination) => <button type="button" key={destination.key} onClick={() => onNavigate(destination.key)}><strong>{destination.label}</strong><span>{classificationOnly && destination.key === 'catalog' ? 'Tipos de producto, líneas de investigación y áreas temáticas' : destination.description}</span><span aria-hidden="true">→</span></button>)}</section>
  </section>
}
