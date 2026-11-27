import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import './App.css'
import './publication.css'
import './governance.css'
import './repository-design.css'
import './feature-screen-compositions.css'
import './public-portal.css'
import './responsive-workspace.css'
import './workspace-dashboard.css'
import { ActionAudit } from './ActionAudit'
import { BackupAdministration } from './BackupAdministration'
import { DonationCampaignAdministration } from './DonationCampaignAdministration'
import { GovernanceSettings } from './GovernanceSettings'
import { api, ApiError } from './api'
import { LoginForm } from './LoginForm'
import { PasswordRecovery } from './PasswordRecovery'
import { NewsAdministration } from './NewsAdministration'
import { ProductCatalog } from './ProductCatalog'
import { ProductReviewQueue } from './ProductEditorial'
import { PublicProductDetail } from './PublicProductDetail'
import { PublicPortal } from './PublicPortal'
import { PublicDonationCampaign } from './PublicDonationCampaign'
import { RepositoryReports } from './RepositoryReports'
import { ResearchExtensionModules } from './ResearchExtensionModules'
import { InstitutionalBrand } from './InstitutionalContext'
import { AuthorWorkspace } from './AuthorWorkspace'
import { AdminDashboard, type AdminSection } from './AdminDashboard'
import { PublicNewsDetail } from './PublicNewsDetail'
import { GuidedForm } from './GuidedForm'
import type { CatalogIdentity, StaffIdentity } from './catalog-types'

type Account = (CatalogIdentity | StaffIdentity) & { email: string; is_active?: boolean }
type MenuItem = { route_key: 'portal' | 'news-admin' | 'catalog' | 'research-extension' | 'users' | 'reports' | 'audit' | 'backups' | 'settings'; label: string; sort_order: number }
const roleName: Record<Account['role'], string> = { administrator: 'Superadministrador', administrative_staff: 'Personal administrativo', teacher: 'Docente', student: 'Estudiante' }
const memberRoles = ['student', 'teacher'] as const
const menuSections = { 'news-admin': 'news', catalog: 'catalog', 'research-extension': 'modules', users: 'users', reports: 'reports', audit: 'audit', backups: 'backups' } as const
const staffMenuSections: readonly AdminSection[] = ['news', 'users', 'reports', 'audit', 'catalog', 'modules']

function canManageAccount(actor: Account, target: Account) {
  return actor.id !== target.id && (target.role === 'teacher' || target.role === 'student' || (actor.role === 'administrator' && target.role === 'administrative_staff'))
}

type LogoutControl = { run: () => void; pending: boolean; failed: boolean }

export function SignedInShell({ identity, subtitle, logout, navigation, children }: { identity: Account; subtitle: string; page: string; logout: LogoutControl; navigation: ReactNode; children: ReactNode }) {
  const drawer = useRef<HTMLDialogElement>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const initials = identity.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toLocaleUpperCase()
  useEffect(() => {
    if (!drawerOpen || !drawer.current) return
    const dialog = drawer.current
    const previousOverflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    const desktop = window.matchMedia('(min-width: 761px)')
    const closeOnDesktop = () => { if (desktop.matches) setDrawerOpen(false) }
    desktop.addEventListener('change', closeOnDesktop)
    return () => {
      dialog.close()
      document.body.style.overflow = previousOverflow
      desktop.removeEventListener('change', closeOnDesktop)
    }
  }, [drawerOpen])
  const sidebar = <>
    <InstitutionalBrand className="signed-in-brand" />
    <div className="signed-in-identity"><span className="avatar" aria-hidden="true">{initials}</span><span>{identity.name}<small>{roleName[identity.role]}</small></span></div>
    <nav aria-label="Navegación de trabajo" onClick={(event) => { if ((event.target as Element).closest('button, a')) setDrawerOpen(false) }}>{navigation}</nav>
    <div className="signed-in-sidebar-bottom"><a href="/portal"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-5-5 5 5-5 5" /></svg>Ver portal público</a><button type="button" disabled={logout.pending} onClick={logout.run}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4H5v16h5m4-4 4-4-4-4m4 4H9" /></svg>{logout.pending ? 'Cerrando sesión…' : 'Cerrar sesión'}</button></div>
  </>
  const logoutStatus = logout.pending ? <p role="status">Cerrando sesión…</p> : logout.failed && <div className="alert"><span role="alert">No se pudo confirmar el cierre de sesión.</span> <button type="button" className="text-button" onClick={logout.run}>Reintentar cierre de sesión</button></div>
  return <main className="signed-in-shell">
    <aside className="signed-in-sidebar signed-in-sidebar--desktop">{sidebar}</aside>
    <dialog ref={drawer} id="workspace-drawer" className="workspace-drawer" aria-label="Menú de trabajo" onCancel={() => setDrawerOpen(false)} onClose={() => setDrawerOpen(false)} onKeyDown={(event) => {
      if (event.key !== 'Tab') return
      const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)')].filter((control) => control.getClientRects().length > 0)
      const first = controls[0], last = controls.at(-1)
      if (event.shiftKey && document.activeElement === first && last) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last && first) { event.preventDefault(); first.focus() }
    }} onClick={(event) => { if (event.target === event.currentTarget) { const bounds = event.currentTarget.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) setDrawerOpen(false) } }}>
      <div className="signed-in-sidebar"><button type="button" className="workspace-menu-close" onClick={() => setDrawerOpen(false)} autoFocus>Cerrar menú</button>{sidebar}{drawerOpen && logoutStatus}</div>
    </dialog>
    <section className="signed-in-main"><header className="signed-in-topbar"><button type="button" className="workspace-menu-toggle" aria-label="Abrir menú de trabajo" aria-controls="workspace-drawer" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg></button><div><strong>Repositorio Digital</strong><small>{subtitle}</small></div><span className="signed-in-current-user avatar" aria-label={identity.name}>{initials}</span></header><div className="signed-in-content">{!drawerOpen && logoutStatus}{children}</div></section>
  </main>
}

function decodeNewsSlug(pathname: string) {
  try { return decodeURIComponent(pathname.slice('/news/'.length)) } catch { return null }
}

function App() {
  const [identity, setIdentity] = useState<Account | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [accounts, setAccounts] = useState<Account[]>([])
  const [accountsLoading, setAccountsLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [accountEditorOpen, setAccountEditorOpen] = useState(false)
  const [accountFormGeneration, setAccountFormGeneration] = useState(0)
  const [search, setSearch] = useState('')
  const [pathname, setPathname] = useState(window.location.pathname)
  const [moduleFromUrl] = useState<'research' | 'extension' | undefined>(() => {
    const module = new URLSearchParams(window.location.search).get('module')
    return window.location.pathname === '/' && (module === 'research' || module === 'extension') ? module : undefined
  })
  const [requestedSection, setAdminSection] = useState<AdminSection>(moduleFromUrl ? 'modules' : 'dashboard')
  const [memberSection, setMemberSection] = useState<'dashboard' | 'catalog' | 'modules'>(moduleFromUrl ? 'modules' : 'dashboard')
  const [logoutState, setLogoutState] = useState<'idle' | 'pending' | 'failed'>('idle')
  const logoutInFlight = useRef(false)
  const refreshLogoutCsrf = useRef(false)
  const [startProductCreation, setStartProductCreation] = useState(false)
  const [menuItems, setMenuItems] = useState<MenuItem[]>([])
  const isMaster = identity?.role === 'administrator'
  const isStaff = identity?.role === 'administrative_staff'
  const workspaceMenu = menuItems.flatMap((item) => {
    if (item.route_key === 'portal' || item.route_key === 'settings') return []
    const section = menuSections[item.route_key]
    return isMaster || (isStaff && staffMenuSections.includes(section)) ? [{ section, label: item.label }] : []
  })
  const allowedSections: AdminSection[] = ['dashboard', 'review', ...workspaceMenu.map((item) => item.section)]
  if (isMaster) allowedSections.push('campaign', 'settings')
  const auditRoute = pathname === '/admin/audit' || pathname === '/admin/action-audits'
  const campaignRoute = pathname === '/admin/donation-campaign'
  const adminSection = auditRoute && (isMaster || isStaff) ? 'audit'
    : campaignRoute && isMaster ? 'campaign'
      : allowedSections.includes(requestedSection) ? requestedSection : 'dashboard'
  const showAccounts = (isMaster || isStaff) && adminSection === 'users'
  const visibleAccounts = accounts.filter((account) => !isStaff || account.role === 'teacher' || account.role === 'student')
  const filteredAccounts = visibleAccounts.filter((account) => `${account.name} ${account.email}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()))

  const loadIdentity = useCallback(async () => {
    try {
      await fetch('/sanctum/csrf-cookie', { credentials: 'include' })
      const result = await api<{ data: Account }>('/api/user')
      setIdentity(result.data)
    } catch { setIdentity(null) } finally { setLoading(false) }
  }, [])

  const loadAccounts = useCallback(async (signal?: AbortSignal) => {
    setAccountsLoading(true)
    try {
      const result = await api<{ data: Account[] }>('/api/admin/users', { signal })
      if (!signal?.aborted) { setAccounts(result.data); setError('') }
    } catch (reason) { if (!signal?.aborted) setError(reason instanceof Error ? reason.message : 'No se pudo cargar el listado.') }
    finally { if (!signal?.aborted) setAccountsLoading(false) }
  }, [])

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])
  useEffect(() => { void loadIdentity() }, [loadIdentity])
  useEffect(() => {
    const controller = new AbortController()
    const load = () => { void api<{ data: MenuItem[] }>('/api/navigation-menu', { signal: controller.signal }).then((result) => { if (!controller.signal.aborted) setMenuItems(result.data.filter((item) => ['portal', ...Object.keys(menuSections), 'settings'].includes(item.route_key))) }).catch(() => { if (!controller.signal.aborted) setMenuItems([]) }) }
    load(); window.addEventListener('navigation-changed', load)
    return () => { controller.abort(); window.removeEventListener('navigation-changed', load) }
  }, [identity])
  useEffect(() => {
    if (!showAccounts) return
    const controller = new AbortController()
    void loadAccounts(controller.signal)
    return () => controller.abort()
  }, [identity, loadAccounts, showAccounts])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError('')
    const form = new FormData(event.currentTarget)
    try {
      await fetch('/sanctum/csrf-cookie', { credentials: 'include' })
      const result = await api<{ data: Account }>('/api/login', { method: 'POST', body: JSON.stringify({ email: form.get('email'), password: form.get('password') }) })
      setIdentity(result.data)
      window.history.replaceState({}, '', '/')
      setPathname('/')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo iniciar sesión.') }
    finally { setSaving(false) }
  }

  async function logout() {
    if (logoutInFlight.current) return
    logoutInFlight.current = true
    setLogoutState('pending')
    try {
      if (refreshLogoutCsrf.current) await fetch('/sanctum/csrf-cookie', { credentials: 'include' })
      await api('/api/logout', { method: 'POST' })
    } catch (reason) {
      let expired = reason instanceof ApiError && reason.status === 401
      if (reason instanceof ApiError && reason.status === 419) {
        refreshLogoutCsrf.current = true
        try { await api('/api/user') }
        catch (verification) { expired = verification instanceof ApiError && verification.status === 401 }
      }
      if (!expired) { setLogoutState('failed'); return }
    } finally {
      logoutInFlight.current = false
    }
    refreshLogoutCsrf.current = false
    setLogoutState('idle')
    setIdentity(null); setAccounts([]); setEditing(null); setAccountEditorOpen(false); setAdminSection('dashboard'); setMenuItems([]); setSearch('')
  }

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!identity || !showAccounts || (editing && !canManageAccount(identity, editing))) return
    setSaving(true); setError('')
    const formElement = event.currentTarget
    const form = new FormData(event.currentTarget)
    const payload: Record<string, unknown> = { name: form.get('name'), role: form.get('role') }
    if (!editing || isMaster) {
      payload.email = form.get('email')
      if (form.get('password')) payload.password = form.get('password')
    }
    try {
      await api(`/api/admin/users${editing ? `/${editing.id}` : ''}`, { method: editing ? 'PUT' : 'POST', body: JSON.stringify(payload) })
      setEditing(null); formElement.reset(); setAccountEditorOpen(false); setAccountFormGeneration((value) => value + 1); await loadAccounts()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar la cuenta.') }
    finally { setSaving(false) }
  }

  async function toggleAccount(account: Account) {
    if (!identity || !showAccounts || !canManageAccount(identity, account)) return
    try { await api(`/api/admin/users/${account.id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !account.is_active }) }); await loadAccounts() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo actualizar la cuenta.') }
  }

  if (loading) return <main className="loading" aria-live="polite" aria-busy="true">Comprobando la sesión…</main>
  if (pathname === '/forgot-password' || pathname === '/reset-password') return <PasswordRecovery reset={pathname === '/reset-password'} />
  if (!identity && pathname === '/login') return <LoginForm error={error} saving={saving} onSubmit={(event) => void login(event)} onClose={() => { setError(''); window.history.pushState({}, '', '/'); setPathname('/') }} />
  if (pathname.startsWith('/products/')) return <PublicProductDetail key={pathname} code={pathname.slice('/products/'.length)} onLogin={() => { window.history.pushState({}, '', '/login'); setPathname('/login') }} />
  if (pathname.startsWith('/news/')) return <PublicNewsDetail key={pathname} slug={decodeNewsSlug(pathname)} onLogin={() => { setError(''); const path = identity ? '/' : '/login'; window.history.pushState({}, '', path); setPathname(path) }} />
  if (pathname === '/campana') return <PublicDonationCampaign />
  const logoutControl = { run: () => void logout(), pending: logoutState === 'pending', failed: logoutState === 'failed' }
  if (identity?.role !== 'administrative_staff' && (pathname.startsWith('/research/projects/') || pathname.startsWith('/extension/records/'))) return identity ? <SignedInShell identity={identity} subtitle={identity.role === 'administrator' ? 'Administración del sistema' : 'Espacio de autoría'} page="research-extension" logout={logoutControl} navigation={<><a className="nav-link" href="/">{identity.role === 'administrator' ? 'Panel general' : 'Resumen'}</a><span className="nav-current" aria-current="page">Investigación y extensión</span></>}><ResearchExtensionModules key={pathname} identity={identity} detailRoute={pathname} /></SignedInShell> : <PublicPortal onLogin={() => { window.history.pushState({}, '', '/login'); setPathname('/login') }} />
  if (pathname === '/search') return <PublicPortal searchOnly onLogin={() => { setError(''); window.history.pushState({}, '', '/login'); setPathname('/login') }} />
  if (pathname === '/portal') return <PublicPortal onLogin={() => { setError(''); window.history.pushState({}, '', identity ? '/' : '/login'); setPathname(identity ? '/' : '/login') }} />
  if (!identity) return <PublicPortal searchOnly={pathname === '/search'} onLogin={() => { setError(''); window.history.pushState({}, '', '/login'); setPathname('/login') }} />

   if (identity.role !== 'administrator' && identity.role !== 'administrative_staff') return <SignedInShell identity={identity} subtitle="Espacio de autoría" page={`member-${memberSection === 'catalog' ? 'catalog' : 'research-extension'}`} logout={logoutControl} navigation={<><button type="button" className={memberSection === 'dashboard' ? 'nav-current' : 'nav-link'} aria-current={memberSection === 'dashboard' ? 'page' : undefined} onClick={() => setMemberSection('dashboard')}>Resumen</button>{menuItems.filter((item) => item.route_key === 'catalog' || item.route_key === 'research-extension').map((item) => { const section = item.route_key === 'catalog' ? 'catalog' : 'modules'; return <button key={item.route_key} type="button" className={memberSection === section ? 'nav-current' : 'nav-link'} aria-current={memberSection === section ? 'page' : undefined} onClick={() => { setStartProductCreation(false); setMemberSection(section) }}>{item.label}</button> })}</>}>{memberSection === 'dashboard' ? <AuthorWorkspace identity={identity} onCatalog={() => { setStartProductCreation(false); setMemberSection('catalog') }} onCreate={() => { setStartProductCreation(true); setMemberSection('catalog') }} onResearch={() => setMemberSection('modules')} /> : memberSection === 'catalog' ? <ProductCatalog identity={identity} initialCreate={startProductCreation} /> : <ResearchExtensionModules identity={identity} initialModule={moduleFromUrl} />}</SignedInShell>

  function navigateAdmin(section: AdminSection) {
    if (!allowedSections.includes(section)) return
    if (section === 'audit' || section === 'campaign' || auditRoute || campaignRoute) {
      const path = section === 'audit' ? '/admin/audit' : section === 'campaign' ? '/admin/donation-campaign' : '/'
      window.history.replaceState({}, '', path)
      setPathname(path)
    }
    setAdminSection(section)
    setEditing(null)
    setAccountEditorOpen(false)
    setError('')
  }
  const navigation: { section: AdminSection; label: string }[] = [
    { section: 'dashboard', label: 'Panel general' }, { section: 'review', label: 'Revisión editorial' },
    ...(isMaster ? [{ section: 'campaign' as const, label: 'Campaña de digitalización' }] : []), ...workspaceMenu,
  ]
  if (isMaster) navigation.push({ section: 'settings', label: 'Configuración' })
  const adminNavigation = <>{navigation.map(({ section, label }) => <button type="button" key={section} className={adminSection === section ? 'nav-current' : 'nav-link'} aria-current={adminSection === section ? 'page' : undefined} onClick={() => navigateAdmin(section)}>{label}</button>)}</>
  const availableRoles = editing?.role === 'administrative_staff' ? ['administrative_staff'] as const
    : !editing && isMaster ? [...memberRoles, 'administrative_staff'] as const : memberRoles
  const canEnterCredentials = !editing || isMaster

  return <SignedInShell identity={identity} subtitle={isStaff ? 'Operación del repositorio' : 'Administración del sistema'} page={`admin-${adminSection === 'modules' ? 'research-extension' : adminSection}`} logout={logoutControl} navigation={adminNavigation}>
        {adminSection === 'campaign' && isMaster && <DonationCampaignAdministration />}
        {adminSection === 'dashboard' ? <AdminDashboard allowedSections={allowedSections} onNavigate={navigateAdmin} classificationOnly={isStaff} /> : adminSection === 'review' ? <section className="content editorial-review-screen"><div className="page-heading"><div><h1>{isStaff ? 'Revisión editorial' : 'Revisión y publicación'}</h1><p className="muted">Revisá los productos enviados y registrá decisiones en su historial.</p></div></div><ProductReviewQueue identity={identity} onChanged={() => undefined} /></section> : adminSection === 'settings' && identity.role === 'administrator' ? <GovernanceSettings /> : adminSection === 'audit' ? <ActionAudit key={`${identity.id}:${identity.role}`} staffView={isStaff} /> : adminSection === 'backups' && identity.role === 'administrator' ? <BackupAdministration /> : adminSection === 'reports' ? <RepositoryReports showRestrictedReports={isMaster} /> : adminSection === 'news' && (isMaster || isStaff) ? <NewsAdministration /> : adminSection === 'catalog' ? <ProductCatalog identity={identity} /> : adminSection === 'modules' ? <ResearchExtensionModules identity={identity} initialModule={moduleFromUrl} /> : showAccounts && <>
       <section className="content" id="usuarios"><div className="page-heading"><div><h1>Usuarios</h1><p className="muted">{isStaff ? 'Administrá las cuentas de docentes y estudiantes.' : 'Administrá las cuentas y sus perfiles institucionales.'}</p></div><span className="count" aria-live="polite">{visibleAccounts.length} {visibleAccounts.length === 1 ? 'cuenta' : 'cuentas'}</span></div>
      {error && <p className="alert" role="alert">{error}</p>}
      {!accountEditorOpen && <div className="creation-toolbar"><button className="primary-button" type="button" onClick={() => setAccountEditorOpen(true)}>Crear o continuar cuenta</button></div>}
      <div className="management-grid"><GuidedForm className="account-form" onSubmit={saveAccount} key={`${editing?.id ?? 'new'}-${accountFormGeneration}`} active={accountEditorOpen} onCancel={() => setAccountEditorOpen(false)} busy={saving} steps={[{ title: 'Identidad y acceso', fields: ['name', 'email', 'role', 'password'], help: 'Revise el nombre, correo y perfil. La contraseña nunca se muestra en la revisión ni se guarda en el almacenamiento del navegador.' }]}>
        <h2>{editing ? 'Editar cuenta' : 'Nueva cuenta'}</h2><p className="muted">{editing ? 'Actualizá los datos y el perfil.' : 'Creá un acceso para un integrante de la comunidad.'}</p>
        <label htmlFor="account-name">Nombre completo</label><input id="account-name" name="name" required maxLength={255} defaultValue={editing?.name} />
         <label htmlFor="account-email">Correo electrónico</label><input id="account-email" name="email" type="email" required readOnly={!canEnterCredentials} maxLength={255} defaultValue={editing?.email} />
        <label htmlFor="account-role">Perfil</label><select id="account-role" name="role" defaultValue={editing?.role ?? 'student'}>{availableRoles.map((role) => <option key={role} value={role}>{roleName[role]}</option>)}</select>
        {canEnterCredentials && <label htmlFor="account-password">{editing ? 'Nueva contraseña (opcional)' : 'Contraseña inicial'}</label>}{canEnterCredentials && <input id="account-password" name="password" type="password" minLength={12} required={!editing} autoComplete="new-password" />}
        <p className="field-hint">{canEnterCredentials ? 'Mínimo 12 caracteres.' : 'Solo un superadministrador puede cambiar el correo o la contraseña de una cuenta existente.'}</p><div className="form-actions"><button className="primary-button" disabled={saving} aria-busy={saving}>{saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear cuenta'}</button>{editing && <button type="button" className="secondary-button" disabled={saving} onClick={() => setEditing(null)}>Cancelar</button>}</div>
      </GuidedForm>
       <section className="directory" hidden={accountEditorOpen}><div className="directory-heading"><div><h2>Directorio</h2><p className="muted">Cuentas registradas en el repositorio.</p></div><label className="search-label" htmlFor="user-search">Buscar<input id="user-search" type="search" placeholder="Nombre o correo" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>
         {accountsLoading ? <div className="empty-state" aria-live="polite" aria-busy="true">Cargando cuentas…</div> : visibleAccounts.length === 0 ? <div className="empty-state"><h3>Aún no hay cuentas</h3><p>Las nuevas cuentas aparecerán en este directorio.</p></div> : <div className="table-wrap"><table><thead><tr><th scope="col">Integrante</th><th scope="col">Perfil</th><th scope="col">Estado</th><th scope="col"><span className="sr-only">Acciones</span></th></tr></thead><tbody>{filteredAccounts.map((account) => <tr key={account.id}>
           <td><strong>{account.name}</strong><small>{account.email}</small></td><td>{roleName[account.role]}</td>
           <td><span className={`status ${account.is_active ? 'active' : 'inactive'}`}>{account.is_active ? 'Activa' : 'Deshabilitada'}</span></td>
           <td className="row-actions">{canManageAccount(identity, account) && <div>
             <button className="text-button" type="button" onClick={() => { setEditing(account); setAccountEditorOpen(true) }}>Editar</button>
             <button className="text-button" type="button" onClick={() => void toggleAccount(account)}>{account.is_active ? 'Deshabilitar' : 'Habilitar'}</button>
           </div>}</td>
         </tr>)}</tbody></table>{filteredAccounts.length === 0 && <p className="no-results" role="status">No hay cuentas que coincidan con la búsqueda.</p>}</div>}
       </section></div></section>
      </>}
  </SignedInShell>
}

export default App
