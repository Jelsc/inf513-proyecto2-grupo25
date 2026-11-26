import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

type Theme = 'institutional' | 'night' | 'contrast' | 'automatic' | 'system'
type Audience = 'children' | 'youth' | 'adults'
type Preferences = { theme: Theme; audience: Audience; scale: number }
const storageKey = 'academic-repository-appearance'
const defaults: Preferences = { theme: 'institutional', audience: 'adults', scale: 1 }

function loadPreferences(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as Partial<Preferences> | null
    return { theme: ['institutional', 'night', 'contrast', 'automatic', 'system'].includes(value?.theme ?? '') ? value!.theme as Theme : defaults.theme, audience: ['children', 'youth', 'adults'].includes(value?.audience ?? '') ? value!.audience as Audience : defaults.audience, scale: [0.9, 1, 1.15].includes(value?.scale ?? 1) ? value?.scale ?? 1 : 1 }
  } catch { return defaults }
}

function resolvedTheme(theme: Theme) {
  if (theme === 'system') return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'institutional'
  if (theme !== 'automatic') return theme
  const hour = new Date().getHours()
  return hour < 7 || hour >= 19 ? 'night' : 'institutional'
}

export function AppearancePreferences() {
  const [preferences, setPreferences] = useState(loadPreferences)
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const closePanel = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closePanel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  useEffect(() => {
    const apply = () => {
      document.documentElement.dataset.theme = resolvedTheme(preferences.theme)
      document.documentElement.dataset.audience = preferences.audience
      document.documentElement.style.setProperty('--text-scale', String(preferences.scale))
      localStorage.setItem(storageKey, JSON.stringify(preferences))
    }
    apply()
    const timer = preferences.theme === 'automatic' ? window.setInterval(apply, 60_000) : undefined
    const systemPreference = window.matchMedia('(prefers-color-scheme: dark)')
    if (preferences.theme === 'system') systemPreference.addEventListener('change', apply)
    return () => { if (timer) window.clearInterval(timer); systemPreference.removeEventListener('change', apply) }
  }, [preferences])

  const isAutomatic = preferences.theme === 'automatic'
  const isSystem = preferences.theme === 'system'
  const scaleStops = [0.9, 1, 1.15]
  const panel = <>
    <section className="appearance-panel" id="appearance-panel" aria-labelledby="appearance-heading" hidden={!open}>
      <div className="appearance-panel-kicker"><span>Preferencias visuales</span><button type="button" className="appearance-close" aria-label="Cerrar preferencias de apariencia" onClick={closePanel}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div>
      <h2 id="appearance-heading">Apariencia</h2>
      <p className="appearance-description">Personalice la lectura de este repositorio.</p>
      <fieldset className="appearance-audience"><legend>Perfil visual</legend><div className="appearance-segments" role="radiogroup" aria-label="Perfil visual">
        {([['children', 'Niñas y niños'], ['youth', 'Jóvenes'], ['adults', 'Personas adultas']] as const).map(([audience, label]) => <label className={preferences.audience === audience ? 'is-selected' : ''} key={audience}><input type="radio" name="appearance-audience" value={audience} checked={preferences.audience === audience} onChange={() => setPreferences({ ...preferences, audience })}/><span>{label}</span></label>)}
      </div></fieldset>
      <fieldset className="appearance-theme"><legend>Tema</legend><div className="appearance-themes" role="radiogroup" aria-label="Tema de color">
        {([['institutional', 'Institucional'], ['night', 'Noche'], ['contrast', 'Alto contraste']] as const).map(([theme, label]) => <label className={`appearance-theme-tile theme-${theme}${preferences.theme === theme ? ' is-selected' : ''}`} key={theme}><input type="radio" name="appearance-theme" value={theme} checked={preferences.theme === theme} onChange={() => setPreferences({ ...preferences, theme })}/><span className="appearance-swatch" aria-hidden="true"/><span>{label}</span></label>)}
      </div></fieldset>
      <label className="appearance-range" htmlFor="appearance-scale"><span>Tamaño del texto</span><output htmlFor="appearance-scale">{Math.round(preferences.scale * 100)}%</output><input id="appearance-scale" type="range" min="0" max="2" step="1" value={scaleStops.indexOf(preferences.scale)} aria-valuetext={preferences.scale === 0.9 ? 'Pequeño, 90%' : preferences.scale === 1 ? 'Normal, 100%' : 'Grande, 115%'} onChange={(event) => setPreferences({ ...preferences, scale: scaleStops[Number(event.target.value)] })}/><span className="appearance-range-labels"><span>Pequeño</span><span>Normal</span><span>Grande</span></span></label>
      <fieldset className="appearance-follow"><legend>Preferencias automáticas</legend>
        <label><input type="checkbox" checked={isAutomatic} onChange={() => setPreferences({ ...preferences, theme: isAutomatic ? 'institutional' : 'automatic' })}/><span><strong>Ajustar día/noche según hora local</strong><small>Día de 07:00 a 18:59; noche de 19:00 a 06:59</small></span></label>
        <label><input type="checkbox" checked={isSystem} onChange={() => setPreferences({ ...preferences, theme: isSystem ? 'institutional' : 'system' })}/><span><strong>Usar preferencia del sistema</strong><small>Seguir el modo de color del dispositivo</small></span></label>
      </fieldset>
      <p className="appearance-storage-note">Las preferencias se guardan en este dispositivo.</p>
    </section>
    <button ref={triggerRef} className="appearance-toggle" type="button" aria-label="Apariencia" aria-expanded={open} aria-controls="appearance-panel" onClick={() => setOpen(!open)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/></svg><span>Apariencia</span></button>
  </>

  return createPortal(<aside className="appearance-controls" aria-label="Ajustes de apariencia">{panel}</aside>, document.body)
}
