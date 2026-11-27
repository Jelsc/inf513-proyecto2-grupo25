import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './api'
import { Pagination } from './Pagination'
import { formatTimestamp } from './repository-dates'
import { formatAccountReference } from './admin-references'

type Backup = { id: string; status: string; driver: string; size_bytes: number | null; created_at: string; failure_code: string | null }
type Result = { target: string; files_verified: number; isolated: boolean; accounts_disabled: boolean; rows: Record<string, number>; operation_id: string }
type Event = { id: number; actor_id: number; actor_current_name?: string | null; operation: string; outcome: string; created_at: string; verification: string | null }
type Stage = 1 | 2 | 3
type BackupPage<T> = { data: { data: T[]; current_page: number; last_page: number }; recovery_enabled?: boolean }

function useBackupPage<T>(endpoint: string, fallback: string) {
  const [request, setRequest] = useState({ page: 1 })
  const [result, setResult] = useState<BackupPage<T> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  function load(page: number) {
    setLoading(true)
    setError('')
    setRequest({ page })
  }

  useEffect(() => {
    const controller = new AbortController()
    void api<BackupPage<T>>(`${endpoint}?page=${request.page}`, { signal: controller.signal })
      .then((response) => { if (!controller.signal.aborted) setResult(response) })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : fallback) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [endpoint, fallback, request])

  const pagination = result ? { page: result.data.current_page, lastPage: result.data.last_page } : null
  return { result, pagination, loading, error, load, retry: () => load(request.page) }
}

function BackupHistory({ id }: { id: string }) {
  const { result, pagination, loading, error, load, retry } = useBackupPage<Event>(`/api/admin/backups/${id}/history`, 'No se pudo cargar el historial.')

  return <section className="backup-history" aria-labelledby="backup-history-heading">
    <h3 id="backup-history-heading">Historial de {id}</h3>
    {loading && <p role="status">Cargando historial de la copia…</p>}
    {error && <p className="alert" role="alert">{error} <button type="button" className="text-button" onClick={retry}>Reintentar historial</button></p>}
    {result && (result.data.data.length === 0 ? <p>No hay eventos registrados para esta copia.</p> : result.data.data.map((event) => (
      <p key={event.id}>{({ create: 'Creación', restore: 'Recuperación', download: 'Descarga' } as Record<string, string>)[event.operation] ?? event.operation} · {event.outcome === 'success' ? 'Correcta' : 'Fallida'} · <time dateTime={event.created_at}>{formatTimestamp(event.created_at)}</time> · {formatAccountReference(event.actor_id, event.actor_current_name)}</p>
    )))}
    {pagination && pagination.lastPage > 1 && <Pagination className="audit-pagination" label="Páginas del historial de la copia" {...pagination} busy={loading} onPageChange={load} />}
  </section>
}

export function BackupAdministration() {
  const copies = useBackupPage<Backup>('/api/admin/backups', 'No se pudieron cargar las copias.')
  const enabled = copies.result?.recovery_enabled ?? false
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [historyId, setHistoryId] = useState<string | null>(null)
  const [stage, setStage] = useState<Stage>(1)
  const [selectedBackup, setSelectedBackup] = useState<string | null>(null)

  async function run(operation: () => Promise<void>) {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { await operation() } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar la operación.') } finally { setBusy(false) }
  }
  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const password = new FormData(form).get('password')
    void run(async () => { const response = await api<{ message: string }>('/api/admin/reauthenticate', { method: 'POST', body: JSON.stringify({ password }) }); form.reset(); setNotice(response.message) })
  }
  async function download(backup: Backup) {
    const response = await fetch(`/api/admin/backups/${backup.id}/download`, { credentials: 'include', headers: { Accept: 'application/octet-stream, application/json' } })
    if (!response.ok) { const body = await response.json(); throw new Error(body.message ?? 'No se pudo descargar la copia.') }
    const url = URL.createObjectURL(await response.blob()); const link = document.createElement('a'); link.href = url; link.download = `${backup.id}.p2backup`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <section className="content governance backup-wizard" aria-labelledby="backup-heading">
    <div className="page-heading"><div><h1 id="backup-heading">Copias y recuperación aislada</h1><p className="muted">La validación crea un destino nuevo y nunca reemplaza la base activa. Las cuentas recuperadas quedan deshabilitadas.</p></div><button className="primary-button" disabled={busy || copies.loading} onClick={() => void run(async () => { await api('/api/admin/backups', { method: 'POST' }); copies.load(1); setNotice('Copia cifrada creada y verificada.') })}>{busy ? 'Operación en curso…' : 'Crear copia cifrada'}</button></div>
    {error && <p role="alert" className="alert">{error}</p>}{notice && <p role="status" className="success-message">{notice}</p>}
    <ol className="backup-steps" aria-label="Etapas de recuperación">{(['Elegir copia', 'Confirmar y validar', 'Estado e historial'] as const).map((label, index) => <li key={label} aria-current={stage === index + 1 ? 'step' : undefined}><span>{index + 1}</span>{label}</li>)}</ol>
    <div className="backup-wizard-grid"><section className="backup-list"><div className="backup-panel-heading"><h2>Respaldos recientes</h2></div>{copies.result && !enabled && <p role="status">La recuperación está deshabilitada hasta que el operador configure el destino aislado.</p>}
      {copies.loading && <p role="status">Cargando copias…</p>}
      {copies.error && <p role="alert" className="alert">{copies.error} <button type="button" className="text-button" onClick={copies.retry}>Reintentar copias</button></p>}
      {copies.result && (copies.result.data.data.length === 0 ? <p>No hay copias registradas.</p> : copies.result.data.data.map((backup) => <article className={`governance-backup ${selectedBackup === backup.id ? 'selected' : ''}`} key={backup.id}><h3>Copia {backup.id}</h3><p>{formatTimestamp(backup.created_at)} · {({ ready: 'Disponible', creating: 'En creación', failed: 'Fallida' } as Record<string, string>)[backup.status] ?? backup.status} · {backup.driver} · {backup.size_bytes === null ? 'Sin archivo' : `${(backup.size_bytes / 1024).toFixed(1)} KB`}</p><div className="backup-actions"><button className="secondary-button" disabled={busy || backup.status !== 'ready'} onClick={() => void run(() => download(backup))}>Descargar copia cifrada</button><button className="text-button" disabled={busy || !enabled || backup.status !== 'ready'} onClick={() => { setSelectedBackup(backup.id); setResult(null); setStage(2) }}>Elegir para recuperación</button><button className="text-button" aria-expanded={historyId === backup.id} onClick={() => setHistoryId(historyId === backup.id ? null : backup.id)}>Ver historial</button></div>
        {historyId === backup.id && <BackupHistory key={backup.id} id={backup.id} />}
      </article>))}
      {copies.pagination && copies.pagination.lastPage > 1 && <Pagination className="audit-pagination" label="Páginas de copias" {...copies.pagination} busy={copies.loading || busy} onPageChange={copies.load} />}
    </section><section className="backup-wizard-step"><h2>{stage === 1 ? 'Recuperación controlada' : stage === 2 ? 'Confirmación deliberada' : 'Resultado de validación'}</h2>
      {stage === 1 && <><p>Seleccioná un respaldo disponible para continuar con la validación en un destino aislado.</p><p>No hay corte a producción desde este procedimiento.</p></>}
      {stage === 2 && selectedBackup && <><p>Confirmá recientemente tu identidad y escribí la frase asociada a esta copia. La copia elegida: <strong>{selectedBackup}</strong>.</p>
        <form className="governance-form" key={selectedBackup} onSubmit={(event) => { event.preventDefault(); const confirmation = new FormData(event.currentTarget).get('confirmation'); void run(async () => { const response = await api<{ data: Result }>(`/api/admin/backups/${selectedBackup}/restore`, { method: 'POST', body: JSON.stringify({ confirmation }) }); setResult(response.data); setNotice('Recuperación aislada verificada. La base activa se conserva.'); setStage(3) }) }}>
          <label>Escriba RECUPERAR {selectedBackup}<input name="confirmation" required autoComplete="off" /></label><button className="primary-button" disabled={busy || !enabled}>Iniciar validación aislada</button>
        </form><button type="button" className="text-button" onClick={() => setStage(1)}>Volver a respaldos</button></>}
      {stage === 3 && result && <><p>Destino aislado: <strong>{result.target}</strong></p><p>Documentos verificados: {result.files_verified}. Cuentas deshabilitadas: {result.accounts_disabled ? 'Sí' : 'No'}.</p><details><summary>Recuentos verificados</summary>{Object.entries(result.rows).map(([table, count]) => <p key={table}>{table}: {count}</p>)}</details><button type="button" className="secondary-button" onClick={() => setStage(1)}>Iniciar otra validación</button></>}
      {selectedBackup && <button type="button" className="text-button" aria-expanded={historyId === selectedBackup} onClick={() => setHistoryId(historyId === selectedBackup ? null : selectedBackup)}>Consultar historial de la copia elegida</button>}
      {historyId && !copies.result?.data.data.some((backup) => backup.id === historyId) && <BackupHistory key={historyId} id={historyId} />}
    </section></div>
    <form className="governance-form backup-reauth" onSubmit={confirm}><h2>Confirmación de identidad</h2><label>Contraseña actual<input name="password" type="password" autoComplete="current-password" required maxLength={1024} /></label><button className="secondary-button" disabled={busy}>Confirmar contraseña</button><p>La confirmación habilita operaciones sensibles durante cinco minutos.</p></form>
  </section>
}
