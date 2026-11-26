import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './api'
import type { InstitutionalValues } from './institutional-store'

type Menu = { id: number; route_key: string; label: string; sort_order: number; is_visible: boolean; roles: string[] }
const fieldLabels: Record<keyof InstitutionalValues, string> = { name: 'Nombre institucional', faculty: 'Facultad', career: 'Carrera', description: 'Descripción', address: 'Dirección', phone: 'Teléfono', email: 'Correo de contacto (opcional)', website: 'Sitio web', public_policy: 'Texto público de política (opcional)' }

export function GovernanceSettings() {
  const [settings, setSettings] = useState<{ values: InstitutionalValues; version: number } | null>(null)
  const [items, setItems] = useState<Menu[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<'institution' | 'navigation'>('institution')
  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([api<{ data: { values: InstitutionalValues; version: number } }>('/api/admin/institutional-settings', { signal: controller.signal }), api<{ data: Menu[] }>('/api/admin/navigation', { signal: controller.signal })]).then(([config, menu]) => { setSettings(config.data); setItems(menu.data) }).catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'No se pudo cargar la configuración.') })
    return () => controller.abort()
  }, [])
  async function saveInstitution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!settings) return
    setBusy(true); setError(''); setNotice('')
    const form = new FormData(event.currentTarget)
    try {
      const result = await api<{ data: { values: InstitutionalValues; version: number } }>('/api/admin/institutional-settings', { method: 'PATCH', body: JSON.stringify({ version: settings.version, values: Object.fromEntries(form) }) })
      setSettings(result.data); window.dispatchEvent(new Event('institutional-settings-changed')); setNotice('Datos institucionales actualizados.')
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar. Actualice la página.') } finally { setBusy(false) }
  }
  async function saveMenu(event: FormEvent<HTMLFormElement>, item: Menu) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    const form = new FormData(event.currentTarget)
    try {
      const result = await api<{ data: Menu }>(`/api/admin/navigation/${item.id}`, { method: 'PATCH', body: JSON.stringify({ label: form.get('label'), sort_order: Number(form.get('sort_order')), is_visible: form.get('is_visible') === 'on', roles: form.getAll('roles') }) })
      setItems((current) => current.map((row) => row.id === item.id ? result.data : row)); window.dispatchEvent(new Event('navigation-changed')); setNotice('Menú actualizado. Los permisos de la API se mantienen independientes.')
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo actualizar el menú.') } finally { setBusy(false) }
  }
  return <section className="content governance" aria-labelledby="settings-heading"><h1 id="settings-heading">Configuración institucional</h1><p>Datos públicos y navegación. Esta pantalla siempre permanece accesible para administración.</p>{error && <p role="alert" className="alert">{error}</p>}{notice && <p role="status" className="success-message">{notice}</p>}
     <div className="governance-tabs" role="tablist" aria-label="Secciones de configuración"><button type="button" role="tab" aria-selected={tab === 'institution'} className={tab === 'institution' ? 'active' : ''} onClick={() => setTab('institution')}>Identidad institucional</button><button type="button" role="tab" aria-selected={tab === 'navigation'} className={tab === 'navigation' ? 'active' : ''} onClick={() => setTab('navigation')}>Menú por perfiles</button></div>
     {tab === 'institution' ? <>{!settings ? <p role="status">{error ? 'Recargue la página para volver a intentar.' : 'Cargando configuración…'}</p> : <form className="governance-form" key={settings.version} onSubmit={saveInstitution}><h2>Datos institucionales</h2>{(Object.keys(fieldLabels) as (keyof InstitutionalValues)[]).map((field) => <label key={field}>{fieldLabels[field]}{['description', 'public_policy'].includes(field) ? <textarea name={field} maxLength={2000} rows={3} defaultValue={settings.values[field]} /> : <input name={field} required={['name', 'faculty', 'career'].includes(field)} type={field === 'email' ? 'email' : field === 'website' ? 'url' : 'text'} maxLength={200} defaultValue={settings.values[field]} />}</label>)}<p>Solo texto plano. No se configuran credenciales, entorno ni archivos del logotipo.</p><button className="primary-button" disabled={busy}>Guardar datos institucionales</button></form>}</> : <section className="governance-navigation" aria-label="Navegación por perfil"><h2>Navegación por perfil</h2><p>Las rutas internas son fijas. Seleccionar un perfil no concede permisos de administración. La entrada Configuración está protegida.</p>{items.map((item) => <form className="governance-menu-row" key={`${item.id}-${item.label}-${item.sort_order}`} onSubmit={(e) => void saveMenu(e, item)}><h3>{item.route_key}</h3><label>Etiqueta<input name="label" required maxLength={80} defaultValue={item.label} /></label><label>Orden<input name="sort_order" type="number" min={0} max={999} required defaultValue={item.sort_order} /></label><label className="checkbox-label"><input type="checkbox" name="is_visible" defaultChecked={item.is_visible} /> Visible</label><fieldset><legend>Perfiles</legend>{Object.entries({ visitor: 'Visitante', student: 'Estudiante', teacher: 'Docente', administrator: 'Administración' }).map(([role, label]) => <label className="checkbox-label" key={role}><input type="checkbox" name="roles" value={role} defaultChecked={item.roles.includes(role)} />{label}</label>)}</fieldset><button className="secondary-button" disabled={busy}>Guardar entrada {item.route_key}</button></form>)}</section>}
  </section>
}
