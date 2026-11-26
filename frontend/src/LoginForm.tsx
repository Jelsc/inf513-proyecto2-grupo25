import type { FormEvent } from 'react'
import { InstitutionalBrand, InstitutionalContact } from './InstitutionalContext'
import { useInstitution } from './institutional-store'

type LoginFormProps = {
  error: string
  saving: boolean
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onClose: () => void
}

export function LoginForm({ error, saving, onSubmit, onClose }: LoginFormProps) {
  const { values } = useInstitution()
  return <main className="login-page">
    <aside className="login-aside">
      <a className="login-back login-aside-back" href="/" onClick={(event) => { event.preventDefault(); onClose() }}>← Volver al portal</a>
      {/* Official university logo: https://www.uagrm.edu.bo/img/logo-88x707.png */}
      <InstitutionalBrand className="brand-wordmark" />
      <div className="login-intro"><p className="eyebrow">ACCESO INSTITUCIONAL</p><h1>El conocimiento se construye en comunidad.</h1><p className="intro-copy">Gestione productos académicos, investigación y extensión desde un espacio editorial seguro.</p></div>
      <p className="campus-note"><span>{values.faculty}</span><InstitutionalContact /></p>
    </aside>
    <section className="login-panel" aria-labelledby="login-heading">
      <form className="login-form" onSubmit={onSubmit}>
        <h2 id="login-heading">Iniciar sesión</h2><p className="muted">Use sus credenciales asignadas por la institución.</p>
        {error && <p className="alert" id="login-error" role="alert">{error}</p>}
      <label htmlFor="email">Correo electrónico</label><input id="email" name="email" type="email" autoComplete="username" required aria-describedby={error ? 'login-error' : undefined} />
        <label htmlFor="password">Contraseña</label><input id="password" name="password" type="password" autoComplete="current-password" required aria-describedby={error ? 'login-error' : undefined} />
        <div className="login-options">
          <label htmlFor="remember-session"><input id="remember-session" name="remember" type="checkbox" /> Mantener mi sesión</label>
          <a href="/forgot-password">Olvidé mi contraseña</a>
        </div>
        <button className="primary-button" disabled={saving} aria-busy={saving}>{saving ? 'Ingresando…' : 'Ingresar'}</button>
        <p className="login-help">¿Necesitás una cuenta? Contactá al administrador del repositorio.</p>
      </form>
    </section>
  </main>
}
