import { useEffect, useState } from 'react'
import { api } from './api'
import { Pagination } from './Pagination'
import { ProductCsvExport } from './ProductCsvExport'
import { formatTimestamp } from './repository-dates'
import { formatAccountReference } from './admin-references'

type Report = {
  business: {
    academic_products_total: number
    published_products: number
    research_projects: number
    extension_records: number
    by_status: Record<string, number>
    by_type: { name: string; total: number }[]
    by_year: { production_year: number; total: number }[]
  }
  access: {
    accepted_logins: number
    failed_logins: number
    page_visits: Record<string, number>
    most_viewed_products: { code: string; title: string; views: number; downloads: number }[]
    most_downloaded_products: { code: string; title: string; views: number; downloads: number }[]
  }
}
type LoginEvent = { id: string; outcome: 'accepted' | 'wrong_credentials' | 'inactive_account' | 'failed'; source_ip: string | null; occurred_at: string; user_id: number | null; user_current_name?: string | null }
type LoginEventPage = { current_page: number; last_page: number; data: LoginEvent[] }

const statusLabels: Record<string, string> = {
  draft: 'Borrador', in_review: 'En revisión', observed: 'Observado', rejected: 'Rechazado', approved: 'Aprobado', published: 'Publicado',
}

export function RepositoryReports({ showRestrictedReports }: { showRestrictedReports: boolean }) {
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loginEvents, setLoginEvents] = useState<LoginEvent[]>([])
  const [loginPageRequest, setLoginPageRequest] = useState({ page: 1 })
  const [loginEventsLoading, setLoginEventsLoading] = useState(true)
  const [loginEventsError, setLoginEventsError] = useState(false)
  const [loginEventPagination, setLoginEventPagination] = useState({ current_page: 1, last_page: 1 })

  useEffect(() => {
    const controller = new AbortController()
    void api<{ data: Report }>('/api/admin/reports', { signal: controller.signal })
      .then((result) => { setReport(result.data); setError('') })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los informes.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!showRestrictedReports) return
    const controller = new AbortController()
    void api<{ data: LoginEventPage }>(`/api/admin/login-events?page=${loginPageRequest.page}`, { signal: controller.signal })
      .then((result) => { setLoginEvents(result.data.data); setLoginEventPagination({ current_page: result.data.current_page, last_page: result.data.last_page }); setLoginEventsError(false) })
      .catch(() => { if (!controller.signal.aborted) setLoginEventsError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoginEventsLoading(false) })
    return () => controller.abort()
  }, [loginPageRequest, showRestrictedReports])

  return <>
    <section className="content reports" aria-labelledby="reports-title">
      <div className="page-heading"><div><h1 id="reports-title">Informes y estadísticas</h1><p className="muted">Visibilidad institucional de la producción académica y el acceso al repositorio.</p></div></div>
      {showRestrictedReports && <ProductCsvExport />}
      {loading ? <p className="empty-state" role="status" aria-busy="true">Cargando estadísticas…</p> : error ? <p className="alert" role="alert">{error}</p> : report && <>
        <section className="report-summary" aria-label="Resumen institucional">
          <p><span>Productos académicos</span><strong>{report.business.academic_products_total.toLocaleString('es')}</strong></p>
          <p><span>Productos publicados</span><strong>{report.business.published_products.toLocaleString('es')}</strong></p>
          <p><span>Proyectos de investigación</span><strong>{report.business.research_projects.toLocaleString('es')}</strong></p>
          <p><span>Registros de extensión</span><strong>{report.business.extension_records.toLocaleString('es')}</strong></p>
        </section>
        <div className="report-columns">
          <section className="report-section"><h2>Productos por estado</h2>{Object.keys(report.business.by_status).length ? <div className="table-wrap"><table><thead><tr><th>Estado</th><th>Cantidad</th></tr></thead><tbody>{Object.entries(report.business.by_status).map(([status, total]) => <tr key={status}><th scope="row">{statusLabels[status] ?? status}</th><td>{total.toLocaleString('es')}</td></tr>)}</tbody></table></div> : <p className="empty-state">Todavía no hay productos registrados.</p>}</section>
          <section className="report-section"><h2>Productos por tipo</h2>{report.business.by_type.length ? <div className="table-wrap"><table><thead><tr><th>Tipo</th><th>Cantidad</th></tr></thead><tbody>{report.business.by_type.map((item) => <tr key={item.name}><th scope="row">{item.name}</th><td>{Number(item.total).toLocaleString('es')}</td></tr>)}</tbody></table></div> : <p className="empty-state">No hay tipos con productos registrados.</p>}</section>
          <section className="report-section"><h2>Productos por año</h2>{report.business.by_year.length ? <div className="table-wrap"><table><thead><tr><th>Año</th><th>Cantidad</th></tr></thead><tbody>{report.business.by_year.map((item) => <tr key={item.production_year}><th scope="row">{item.production_year}</th><td>{Number(item.total).toLocaleString('es')}</td></tr>)}</tbody></table></div> : <p className="empty-state">Todavía no hay años con producción registrada.</p>}</section>
          <section className="report-section"><h2>Accesos institucionales</h2><div className="table-wrap"><table><tbody><tr><th scope="row">Inicios aceptados</th><td>{report.access.accepted_logins.toLocaleString('es')}</td></tr><tr><th scope="row">Inicios rechazados</th><td>{report.access.failed_logins.toLocaleString('es')}</td></tr></tbody></table></div></section>
        </div>
        <section className="report-section"><h2>Visitas por página</h2>{Object.keys(report.access.page_visits).length ? <div className="table-wrap"><table><thead><tr><th>Página</th><th>Visitas</th></tr></thead><tbody>{Object.entries(report.access.page_visits).sort(([a], [b]) => a.localeCompare(b)).map(([page, total]) => <tr key={page}><th scope="row">{page.replace(/^page:/, '')}</th><td>{total.toLocaleString('es')}</td></tr>)}</tbody></table></div> : <p className="empty-state">Todavía no hay visitas registradas.</p>}</section>
        {showRestrictedReports && <section className="report-section login-audit"><h2>Bitácora de inicios de sesión</h2><p className="muted">Solo visible para superadministradores activos. Las direcciones IP se cifran en la base de datos.</p>
          {loginEventsLoading ? <p role="status">Cargando inicios de sesión…</p>
            : loginEventsError ? <p role="alert">No se pudo cargar la bitácora de accesos.</p>
            : loginEvents.length ? <div className="table-wrap"><table><thead><tr><th>Resultado</th><th>Fecha y hora</th><th>Dirección IP</th><th>Cuenta</th></tr></thead><tbody>{loginEvents.map((event) => <tr key={event.id}><td>{event.outcome === 'accepted' ? 'Aceptado' : event.outcome === 'wrong_credentials' ? 'Credenciales incorrectas' : event.outcome === 'inactive_account' ? 'Cuenta inactiva' : 'Rechazado'}</td><td>{formatTimestamp(event.occurred_at)}</td><td>{event.source_ip ?? 'No disponible'}</td><td>{formatAccountReference(event.user_id, event.user_current_name)}</td></tr>)}</tbody></table></div>
            : <p className="empty-state">Todavía no hay intentos de inicio de sesión registrados.</p>}
          {loginEvents.length > 0 && <Pagination className="audit-pagination" label="Páginas de la bitácora" page={loginEventPagination.current_page} lastPage={loginEventPagination.last_page} busy={loginEventsLoading} onPageChange={(page) => { setLoginEventsLoading(true); setLoginPageRequest({ page }) }} />}
        </section>}
        {showRestrictedReports && <div className="report-columns">
          {[['Productos más consultados', report.access.most_viewed_products, 'views'], ['Recursos más descargados', report.access.most_downloaded_products, 'downloads']].map(([heading, products, metric]) => {
            const rows = products as Report['access']['most_viewed_products']
            const field = metric as 'views' | 'downloads'
            return <section className="report-section" key={heading as string}><h2>{heading as string}</h2>{rows.length ? <div className="table-wrap"><table><thead><tr><th>Producto publicado</th><th>{field === 'views' ? 'Consultas' : 'Descargas'}</th></tr></thead><tbody>{rows.map((product) => <tr key={product.code}><th scope="row"><span>{product.title}</span><small>{product.code}</small></th><td>{product[field].toLocaleString('es')}</td></tr>)}</tbody></table></div> : <p className="empty-state">Todavía no hay productos públicos con actividad.</p>}</section>
          })}
        </div>}
      </>}
    </section>
  </>
}
