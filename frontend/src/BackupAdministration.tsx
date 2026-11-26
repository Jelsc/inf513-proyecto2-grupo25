import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './api'
import { Pagination } from './Pagination'
import { formatTimestamp } from './repository-dates'

type Backup = { id: string; status: string; driver: string; size_bytes: number | null; created_at: string; failure_code: string | null }
type Result = { target: string; files_verified: number; isolated: boolean; accounts_disabled: boolean; rows: Record<string, number>; operation_id: string }
type Event = { id: number; operation: string; outcome: string; created_at: string; verification: string | null }
type Stage = 1 | 2 | 3

export function BackupAdministration() {
  const [backups, setBackups] = useState<Backup[]>([])
  const [pageRequest, setPageRequest] = useState({ page: 1 })
  const [pagination, setPagination] = useState({ page: 1, lastPage: 1 })
  const [enabled, setEnabled] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [history, setHistory] = useState<Record<string, Event[]>>({})
  const [stage, setStage] = useState<Stage>(1)
  const [selectedBackup, setSelectedBackup] = useState<string | null>(null)

  async function load() {
    const { page } = pagination
    const response = await api<{ data: { data: Backup[]; last_page: number }; recovery_enabled: boolean }>(`/api/admin/backups?page=${page}`)
    setBackups(response.data.data); setPagination({ page, lastPage: response.data.last_page }); setEnabled(response.recovery_enabled)
  }
  useEffect(() => {
    const controller = new AbortController()
    const { page } = pageRequest
    void api<{ data: { data: Backup[]; last_page: number }; recovery_enabled: boolean }>(`/api/admin/backups?page=${page}`, { signal: controller.signal }).then((response) => { setBackups(response.data.data); setPagination({ page, lastPage: response.data.last_page }); setEnabled(response.recovery_enabled) }).catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'No se pudieron cargar las copias.') }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [pageRequest])
  async function run(operation: () => Promise<void>) {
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
  async function showHistory(id: string) {
    const response = await api<{ data: { data: Event[] } }>(`/api/admin/backups/${id}/history`)
    setHistory((current) => ({ ...current, [id]: response.data.data }))
    setSelectedBackup(id)
    setStage(3)
  }
  const selected = backups.find((backup) => backup.id === selectedBackup)

  return <section className="content governance backup-wizard" aria-labelledby="backup-heading">
    <div className="page-heading"><div><h1 id="backup-heading">Copias y recuperación aislada</h1><p className="muted">La validación crea un destino nuevo y nunca reemplaza la base activa. Las cuentas recuperadas quedan deshabilitadas.</p></div><button className="primary-button" disabled={busy} onClick={() => void run(async () => { await api('/api/admin/backups', { method: 'POST' }); await load(); setNotice('Copia cifrada creada y verificada.') })}>{busy ? 'Operación en curso…' : 'Crear copia cifrada'}</button></div>
    {error && <p role="alert" className="alert">{error}</p>}{notice && <p role="status" className="success-message">{notice}</p>}
    <ol className="backup-steps" aria-label="Etapas de recuperación">{(['Elegir copia', 'Confirmar y validar', 'Estado e historial'] as const).map((label, index) => <li key={label} aria-current={stage === index + 1 ? 'step' : undefined}><span>{index + 1}</span>{label}</li>)}</ol>
    <div className="backup-wizard-grid"><section className="backup-list"><div className="backup-panel-heading"><h2>Respaldos recientes</h2></div>{!enabled && <p role="status">La recuperación está deshabilitada hasta que el operador configure el destino aislado.</p>}
      {loading ? <p role="status" aria-busy="true">Cargando copias…</p> : backups.length === 0 ? <p>No hay copias registradas.</p> : backups.map((backup) => <article className={`governance-backup ${selectedBackup === backup.id ? 'selected' : ''}`} key={backup.id}><h3>Copia {backup.id}</h3><p>{formatTimestamp(backup.created_at)} · {({ ready: 'Disponible', creating: 'En creación', failed: 'Fallida' } as Record<string, string>)[backup.status] ?? backup.status} · {backup.driver} · {backup.size_bytes === null ? 'Sin archivo' : `${(backup.size_bytes / 1024).toFixed(1)} KB`}</p><div className="backup-actions"><button className="secondary-button" disabled={busy || backup.status !== 'ready'} onClick={() => void run(() => download(backup))}>Descargar copia cifrada</button><button className="text-button" disabled={!enabled || backup.status !== 'ready'} onClick={() => { setSelectedBackup(backup.id); setResult(null); setStage(2) }}>Elegir para recuperación</button><button className="text-button" disabled={busy} onClick={() => void run(() => showHistory(backup.id))}>Ver historial</button></div>{history[backup.id]?.map((event) => <p key={event.id}>{({ create: 'Creación', restore: 'Recuperación', download: 'Descarga' } as Record<string, string>)[event.operation]} · {event.outcome === 'success' ? 'Correcta' : 'Fallida'} · {formatTimestamp(event.created_at)}</p>)}</article>)}
      <Pagination className="audit-pagination" label="Páginas de copias" {...pagination} busy={loading} onPageChange={(page) => { setLoading(true); setPageRequest({ page }) }} />
    </section><section className="backup-wizard-step"><h2>{stage === 1 ? 'Recuperación controlada' : stage === 2 ? 'Confirmación deliberada' : 'Resultado de validación'}</h2>{stage === 1 ? <><p>Seleccioná un respaldo disponible para continuar con la validación en un destino aislado.</p><p>No hay corte a producción desde este procedimiento.</p></> : stage === 2 ? selected ? <><p>Confirmá recientemente tu identidad y escribí la frase asociada a esta copia. La copia elegida: <strong>{selected.id}</strong>.</p><form className="governance-form" onSubmit={(event) => { event.preventDefault(); const confirmation = new FormData(event.currentTarget).get('confirmation'); void run(async () => { const response = await api<{ data: Result }>(`/api/admin/backups/${selected.id}/restore`, { method: 'POST', body: JSON.stringify({ confirmation }) }); setResult(response.data); setNotice('Recuperación aislada verificada. La base activa se conserva.'); setStage(3) }) }}><label>Escriba RECUPERAR {selected.id}<input name="confirmation" required autoComplete="off" /></label><button className="primary-button" disabled={busy || !enabled}>Iniciar validación aislada</button></form><button type="button" className="text-button" onClick={() => setStage(1)}>Volver a respaldos</button></> : <p role="status">Elegí primero un respaldo disponible.</p> : result ? <><p>Destino aislado: <strong>{result.target}</strong></p><p>Documentos verificados: {result.files_verified}. Cuentas deshabilitadas: {result.accounts_disabled ? 'Sí' : 'No'}.</p><details><summary>Recuentos verificados</summary>{Object.entries(result.rows).map(([table, count]) => <p key={table}>{table}: {count}</p>)}</details><button type="button" className="secondary-button" onClick={() => setStage(1)}>Iniciar otra validación</button></> : <p>La validación no se completó. Revisá el estado de la copia y volvé a intentar.</p>}{stage === 3 && selectedBackup && history[selectedBackup] && <section className="backup-history"><h3>Historial de {selectedBackup}</h3>{history[selectedBackup].map((event) => <p key={event.id}>{event.operation} · {event.outcome === 'success' ? 'Correcta' : 'Fallida'} · {formatTimestamp(event.created_at)}</p>)}</section>}<button type="button" className="text-button" onClick={() => selectedBackup && void run(() => showHistory(selectedBackup))}>Consultar historial de la copia elegida</button></section></div>
    <form className="governance-form backup-reauth" onSubmit={confirm}><h2>Confirmación de identidad</h2><label>Contraseña actual<input name="password" type="password" autoComplete="current-password" required maxLength={1024} /></label><button className="secondary-button" disabled={busy}>Confirmar contraseña</button><p>La confirmación habilita operaciones sensibles durante cinco minutos.</p></form>
  </section>
}
