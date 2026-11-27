import { useEffect, useState } from 'react'
import { api } from './api'
import { auditSummary, type AuditEntry } from './action-audit-display'
import { Pagination } from './Pagination'
import { formatTimestamp } from './repository-dates'

export function ActionAudit({ scoped = false }: { scoped?: boolean }) {
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [request, setRequest] = useState({ page: 1, query: '' })
  const [pagination, setPagination] = useState({ page: 1, lastPage: 1 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [retention, setRetention] = useState<number | null>(null)

  function load(page: number, query = request.query) {
    setError(false)
    setLoading(true)
    setRequest({ page, query })
  }

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams(request.query)
    params.set('page', String(request.page))
    void api<{ data: { data: AuditEntry[]; last_page: number }; retention_days: number }>(`/api/admin/action-audits?${params}`, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        setEntries(result.data.data)
        setPagination({ page: request.page, lastPage: result.data.last_page })
        setRetention(result.retention_days)
        setError(false)
      })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [request])

  return <section className="content governance">
    <h1>Bitácora de acciones</h1>
    <p>{scoped ? 'Consulte las decisiones editoriales y las acciones de su cuenta en el directorio. La identidad de las demás personas que realizaron acciones queda reservada.' : 'Consulte qué se hizo en el repositorio, desde qué cuenta y con qué resultado. El historial de inicios de sesión está en Informes.'}</p>
    {retention !== null && <p>Conservación configurada: {retention} días.</p>}
    <form className="catalog-filters" onSubmit={(event) => {
      event.preventDefault()
      if (loading) return
      const params = new URLSearchParams()
      new FormData(event.currentTarget).forEach((value, key) => { if (String(value).trim()) params.set(key, String(value).trim()) })
      load(1, params.toString())
    }}>
       {!scoped && <><label>Número de cuenta que realizó la acción<input name="actor_id" type="number" min={1} /></label>
       <label>Código de acción (opcional)<input name="action" maxLength={160} /></label></>}
      <label>Resultado<select name="outcome"><option value="">Todos</option><option value="success">Completada</option><option value="failed">No completada</option></select></label>
      <label>Desde<input name="from" type="date" /></label>
      <label>Hasta<input name="to" type="date" /></label>
      <button className="secondary-button" type="submit" disabled={loading} aria-busy={loading}>Filtrar bitácora</button>
    </form>
    {loading ? <p role="status">Cargando acciones…</p>
      : error ? <p role="alert" className="alert">No se pudo cargar la bitácora. <button type="button" className="text-button" onClick={() => load(request.page)}>Reintentar bitácora</button></p>
      : entries.length === 0 ? <p>No hay acciones para estos filtros.</p>
      : <div className="table-wrap">
        <table>
           <thead><tr><th scope="col">Fecha y cuenta</th><th scope="col">Acción y registro</th><th scope="col">Resultado</th>{!scoped && <th scope="col">Cambios registrados</th>}</tr></thead>
          <tbody>{entries.map((entry) => {
            const summary = auditSummary(entry)
            const timestamp = entry.created_at && Number.isFinite(Date.parse(entry.created_at)) ? entry.created_at : null
            return <tr key={entry.id}>
               <td>{timestamp ? <time dateTime={timestamp}>{formatTimestamp(timestamp)}</time> : 'Fecha no disponible'}<small>{scoped ? entry.actor_id === null ? 'Identidad reservada' : `Su cuenta · ${summary.actor}` : summary.actor}</small></td>
              <td>{summary.action}{' '}<small>{summary.target}</small></td>
              <td>{summary.outcome}</td>
               {!scoped && <td>{summary.changes.length > 0 ? <details>
                <summary>Ver cambios</summary>
                <ul>{summary.changes.map((change) => <li key={change}>{change}</li>)}</ul>
               </details> : <span className="muted">Sin cambios detallados</span>}</td>}
            </tr>
          })}</tbody>
        </table>
      </div>}
    {!error && <Pagination className="audit-pagination" label="Páginas de acciones" {...pagination} busy={loading} onPageChange={load} />}
  </section>
}
