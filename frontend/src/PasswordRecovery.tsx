import { useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './api'
import { useInstitution } from './institutional-store'
import { InstitutionalBrand } from './InstitutionalContext'

export function PasswordRecovery({ reset }: { reset: boolean }) {
  const { values } = useInstitution()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const params = new URLSearchParams(window.location.search)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setError(''); setNotice('')
    const form = new FormData(event.currentTarget)
    try {
      await fetch('/sanctum/csrf-cookie', { credentials: 'include' })
      const result = await api<{ message: string }>(`/api/${reset ? 'reset-password' : 'forgot-password'}`, {
        method: 'POST', body: JSON.stringify({ email: form.get('email'), ...(reset ? { token: params.get('token'), password: form.get('password'), password_confirmation: form.get('password_confirmation') } : {}) }),
      })
      setNotice(result.message)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo completar la solicitud. Intente nuevamente.') }
    finally { setBusy(false) }
  }

  return <main className="login-page"><aside className="login-aside"><InstitutionalBrand className="brand-wordmark" /><div className="login-intro"><h1>Recuperación de acceso</h1><p>Acceso institucional a la producción académica.</p></div><p className="campus-note"><span>{values.faculty}</span></p></aside><section className="login-panel" aria-labelledby="recovery-heading"><form className="login-form" onSubmit={submit}>
    <a className="login-back" href="/login">Volver al inicio de sesión</a><h2 id="recovery-heading">{reset ? 'Restablecer contraseña' : 'Recuperar contraseña'}</h2>
    <p className="muted">{reset ? 'El enlace vence en 60 minutos y solo puede utilizarse una vez.' : 'Ingrese el correo asociado a su cuenta institucional.'}</p>
    {error && <p className="alert" role="alert">{error}</p>}{notice && <p className="success-message" role="status">{notice}</p>}
    <label htmlFor="recovery-email">Correo electrónico</label><input id="recovery-email" name="email" type="email" required maxLength={255} autoComplete="username" defaultValue={params.get('email') ?? ''} />
    {reset && <><label htmlFor="recovery-password">Nueva contraseña</label><input id="recovery-password" name="password" type="password" required minLength={12} autoComplete="new-password" aria-describedby="password-policy" /><p id="password-policy" className="field-hint">Mínimo 12 caracteres, mayúsculas, minúsculas, números y símbolos.</p><label htmlFor="recovery-confirmation">Confirmar contraseña</label><input id="recovery-confirmation" name="password_confirmation" type="password" required minLength={12} autoComplete="new-password" /></>}
    <button className="primary-button" disabled={busy || (reset && !params.get('token'))} aria-busy={busy}>{busy ? 'Procesando…' : reset ? 'Guardar contraseña' : 'Solicitar enlace'}</button>
    {reset && <a href="/forgot-password">Solicitar otro enlace</a>}
  </form></section></main>
}
