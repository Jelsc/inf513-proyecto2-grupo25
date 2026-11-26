import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api } from './api'
import { campaignEndpoint, formatCampaignAmount, parseCampaignAmount, type Campaign } from './donation-campaign'
import { InstitutionalBrand } from './InstitutionalContext'
import './donation-campaign.css'

export function PublicDonationCampaign() {
  const [campaign, setCampaign] = useState<Campaign | null>(null)
  const [loading, setLoading] = useState(true)
  const [retry, setRetry] = useState(0)
  const [loadFailed, setLoadFailed] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)
  const stripeReturn = new URLSearchParams(window.location.search).get('stripe')

  useEffect(() => {
    const request = new AbortController()
    void api<{ data: Campaign | null }>(campaignEndpoint, { signal: request.signal })
      .then(({ data }) => { setCampaign(data); setLoadFailed(false) })
      .catch(() => { if (!request.signal.aborted) setLoadFailed(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [retry])

  function refresh() {
    setLoading(true)
    setRetry((value) => value + 1)
  }

  async function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!campaign?.checkout_available || submitting.current) return
    const amount = parseCampaignAmount(String(new FormData(event.currentTarget).get('amount') ?? ''))
    if (amount === null || amount < campaign.min_minor || amount > campaign.max_minor) {
      setError(`Ingrese un monto entre ${formatCampaignAmount(campaign.min_minor)} y ${formatCampaignAmount(campaign.max_minor)}, con hasta dos decimales.`)
      return
    }
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      await fetch('/sanctum/csrf-cookie', { credentials: 'include' })
      const result = await api<{ checkout_url: string }>(`${campaignEndpoint}/checkout`, { method: 'POST', body: JSON.stringify({ amount_minor: amount }) })
      window.location.assign(result.checkout_url)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo abrir Stripe.')
      submitting.current = false
      setBusy(false)
    }
  }

  return <main className="portal-shell campaign-portal">
    <div className="institution-band"><span>Universidad Autónoma Gabriel René Moreno</span><span>Facultad de Ciencias Económicas y Empresariales</span></div>
    <header className="portal-header"><InstitutionalBrand /><a className="campaign-back" href="/portal#repository-about">Acerca del repositorio</a></header>
    <article className="campaign-public">
      <h1>Campaña de digitalización</h1>
      <p className="muted">Las donaciones son voluntarias, no tienen recompensas y no afectan el acceso, la descarga ni la publicación de trabajos.</p>
      {stripeReturn === 'return' && <p className="campaign-notice">Volvió de Stripe. Esta pantalla no confirma su donación: el avance solo cambia cuando el repositorio recibe la confirmación de Stripe.</p>}
      {stripeReturn === 'cancel' && <p className="campaign-notice">Volvió de Stripe sin completar el formulario. Puede volver a intentarlo si la campaña sigue abierta.</p>}
      {loading ? <p role="status">Cargando campaña…</p> : loadFailed ? <><p className="alert" role="alert">No se pudo cargar la campaña.</p><button className="secondary-button" type="button" onClick={refresh}>Volver a intentar</button></>
        : !campaign || campaign.goal_minor === null ? <p>No hay una campaña publicada.</p> : <>
          <section className="campaign-purpose" aria-labelledby="campaign-purpose-title">
            <h2 id="campaign-purpose-title">Propósito</h2>
            <p>{campaign.purpose}</p>
          </section>
          <section className="campaign-progress" aria-labelledby="campaign-progress-title">
            <h2 id="campaign-progress-title">Avance confirmado de prueba</h2>
            <p className="campaign-figures"><strong>{formatCampaignAmount(campaign.confirmed_minor)}</strong> de una meta de {formatCampaignAmount(campaign.goal_minor)}</p>
            <progress aria-labelledby="campaign-progress-title" max={campaign.goal_minor} value={Math.min(campaign.confirmed_minor, campaign.goal_minor)} />
            <p className="muted">El total es simulado y no incluye ajustes por reembolsos.</p>
            {stripeReturn === 'return' && <button className="secondary-button" type="button" onClick={refresh}>Actualizar avance</button>}
          </section>
          {campaign.status === 'closed' ? <p className="campaign-notice">Campaña cerrada. No se aceptan nuevas donaciones.</p>
            : !campaign.checkout_available ? <p className="campaign-notice">Las donaciones de prueba no están disponibles en este momento.</p>
              : <form className="campaign-form" onSubmit={(event) => void checkout(event)}>
                <h2>Hacer una donación de prueba</h2>
                <p>No se realizará ningún cobro real. En el formulario de Stripe, use únicamente datos de prueba.</p>
                <label htmlFor="donation-amount">Monto en USD</label>
                <input id="donation-amount" name="amount" type="text" inputMode="decimal" enterKeyHint="go" required maxLength={9} aria-describedby="donation-range" />
                <p id="donation-range" className="muted">De {formatCampaignAmount(campaign.min_minor)} a {formatCampaignAmount(campaign.max_minor)}.</p>
                <button className="primary-button" type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Abriendo Stripe…' : 'Continuar a Stripe'}</button>
              </form>}
          {error && <p className="alert" role="alert">{error}</p>}
        </>}
    </article>
  </main>
}
