import { useEffect, useState, type FormEvent } from 'react'
import { api } from './api'
import { administrationEndpoint, formatCampaignAmount, parseCampaignAmount, type Campaign } from './donation-campaign'
import { formatTimestamp } from './repository-dates'
import './donation-campaign.css'
import { formatAccountReference } from './admin-references'

type AdministrativeCampaign = Campaign & { version: number; read_only: boolean }
type GoalEntry = { id: number; actor_id: number | null; actor_current_name?: string | null; created_at: string; old_goal_minor: number; new_goal_minor: number }
type GoalHistory = { entries: GoalEntry[]; page: number; has_more: boolean }
const statuses = { draft: 'Borrador', published: 'Publicada', closed: 'Cerrada' }

export function DonationCampaignAdministration() {
  const [campaign, setCampaign] = useState<AdministrativeCampaign | null>(null)
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const [history, setHistory] = useState<GoalHistory | null>(null)
  const [historyRequest, setHistoryRequest] = useState({ page: 1 })
  const [historyLoading, setHistoryLoading] = useState(true)
  const [historyFailed, setHistoryFailed] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const request = new AbortController()
    void api<{ data: AdministrativeCampaign }>(administrationEndpoint, { signal: request.signal })
      .then(({ data }) => { if (!request.signal.aborted) setCampaign(data) })
      .catch(() => { if (!request.signal.aborted) setError('No se pudo cargar la campaña.') })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [revision])

  useEffect(() => {
    const request = new AbortController()
    void api<{ data: GoalHistory }>(`${administrationEndpoint}/goal-history?page=${historyRequest.page}`, { signal: request.signal })
      .then(({ data }) => { if (!request.signal.aborted) setHistory(data) })
      .catch(() => { if (!request.signal.aborted) setHistoryFailed(true) })
      .finally(() => { if (!request.signal.aborted) setHistoryLoading(false) })
    return () => request.abort()
  }, [historyRequest])

  function loadHistory(page: number) {
    setHistoryLoading(true)
    setHistoryFailed(false)
    setHistoryRequest({ page })
  }

  function reload() {
    setLoading(true)
    loadHistory(1)
    setError('')
    setNotice('')
    setDirty(false)
    setRevision((value) => value + 1)
  }

  async function update(path: string, method: 'PATCH' | 'POST', data: object, message: string) {
    if (!campaign || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await api<{ data: AdministrativeCampaign }>(`${administrationEndpoint}${path}`, { method, body: JSON.stringify({ version: campaign.version, ...data }) })
      setCampaign(result.data)
      setDirty(false)
      setNotice(message)
      if (method === 'PATCH' && campaign.status === 'published') {
        loadHistory(1)
        setRevision((value) => value + 1)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar la campaña.')
    } finally { setBusy(false) }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const goal = parseCampaignAmount(String(form.get('goal') ?? ''))
    if (goal === null || goal < 100 || goal > 100000000) {
      setError('Ingrese una meta entre 1 y 1.000.000 USD, con hasta dos decimales.')
      return
    }
    setNotice('')
    void update('', 'PATCH', { goal_minor: goal, ...(campaign?.status === 'draft' ? { purpose: form.get('purpose') } : {}) },
      campaign?.status === 'draft' ? 'Se guardó el borrador.' : 'Se guardó la meta.')
  }

  return <section className="content campaign-administration" aria-labelledby="campaign-admin-title">
    <div className="page-heading"><div><h1 id="campaign-admin-title">Campaña de digitalización</h1><p className="muted">Defina el propósito y la meta. Las donaciones se realizan exclusivamente en modo de prueba.</p></div></div>
    {error && <p className="alert" role="alert">{error} <button className="text-button" type="button" onClick={reload} disabled={busy}>Recargar datos</button></p>}
    {notice && <p role="status">{notice}</p>}
    {loading ? <p role="status">Cargando campaña…</p> : campaign && <>
      <section className="campaign-progress" aria-labelledby="campaign-state">
        <h2 id="campaign-state">{statuses[campaign.status]}</h2>
        {campaign.goal_minor !== null && <p className="campaign-figures"><strong>{formatCampaignAmount(campaign.confirmed_minor)}</strong> confirmados en pruebas · Meta: {formatCampaignAmount(campaign.goal_minor)}</p>}
        {campaign.status !== 'draft' && <><p className="campaign-purpose">{campaign.purpose}</p><a href="/campana">Ver campaña pública</a></>}
        {campaign.read_only && <p>Esta copia recuperada es de solo lectura.</p>}
      </section>
      {!campaign.read_only && campaign.status !== 'closed' && <>
        <form className="campaign-form" key={`${campaign.version}-${revision}`} onSubmit={save} onChange={() => setDirty(true)}>
          {campaign.status === 'draft' && <><label htmlFor="campaign-purpose">Propósito de la campaña</label><textarea id="campaign-purpose" name="purpose" required maxLength={1200} rows={5} defaultValue={campaign.purpose ?? ''} /></>}
          <label htmlFor="campaign-goal">Meta en USD</label>
          <input id="campaign-goal" name="goal" type="text" inputMode="decimal" enterKeyHint="done" required maxLength={10} defaultValue={campaign.goal_minor === null ? '' : (campaign.goal_minor / 100).toFixed(2).replace('.', ',')} />
          {campaign.status === 'published' && <p className="muted">Los cambios en la meta se registran en la bitácora.</p>}
          <button className="primary-button" type="submit" disabled={busy || !dirty}>{campaign.status === 'draft' ? 'Guardar borrador' : 'Guardar meta'}</button>
        </form>
        {campaign.status === 'draft'
          ? <button className="secondary-button" type="button" disabled={busy || dirty || campaign.goal_minor === null} onClick={() => void update('/publish', 'POST', {}, 'La campaña está publicada.')}>Publicar campaña</button>
          : <details className="campaign-close">
            <summary>Cerrar campaña</summary>
            <p>El cierre es definitivo. No se abrirán nuevas sesiones de Stripe; los aportes en curso todavía pueden confirmarse.</p>
            <button className="secondary-button" type="button" disabled={busy || dirty} onClick={() => void update('/close', 'POST', {}, 'La campaña está cerrada.')}>Confirmar cierre</button>
          </details>}
        {dirty && <p className="muted">Guarde los cambios antes de publicar o cerrar la campaña.</p>}
      </>}
      <section className="campaign-history" aria-labelledby="campaign-history-title" aria-busy={historyLoading}>
        <h2 id="campaign-history-title">Historial de cambios de meta</h2>
        {historyLoading && <p role="status">Cargando historial…</p>}
        {historyFailed && <p className="alert" role="alert">No se pudo cargar la página {historyRequest.page} del historial. <button type="button" className="text-button" onClick={() => loadHistory(historyRequest.page)}>Reintentar historial</button></p>}
        {history && (history.entries.length
          ? <ol>{history.entries.map((entry) => <li key={entry.id}><strong className="campaign-figures">De {formatCampaignAmount(entry.old_goal_minor)} a {formatCampaignAmount(entry.new_goal_minor)}</strong><small><time dateTime={entry.created_at}>{formatTimestamp(entry.created_at)}</time> · {formatAccountReference(entry.actor_id, entry.actor_current_name)}</small></li>)}</ol>
          : <p>{history.page === 1 ? 'Todavía no hay cambios de meta posteriores a la publicación.' : 'No hay cambios de meta en esta página.'}</p>)}
        {history && (history.page > 1 || history.has_more) && <nav className="form-actions" aria-label="Páginas del historial">
          <span aria-live="polite">Página {history.page}</span>
          <button type="button" className="secondary-button" disabled={historyLoading || history.page === 1} onClick={() => loadHistory(history.page - 1)}>Anterior</button>
          <button type="button" className="secondary-button" disabled={historyLoading || !history.has_more} onClick={() => loadHistory(history.page + 1)}>Siguiente</button>
        </nav>}
      </section>
    </>}
  </section>
}
