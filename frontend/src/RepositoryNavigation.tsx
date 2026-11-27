import { useEffect, useRef, useState } from 'react'
import { api } from './api'

type MenuEntry = { route_key: 'portal' | 'news-admin' | 'catalog' | 'research-extension' | 'users' | 'reports'; label: string }

export function PublicNavigation({ page, onLogin }: { page: 'home' | 'search' | 'news'; onLogin: () => void }) {
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const container = useRef<HTMLDivElement>(null)

  function closeMenu() {
    setOpen(false)
    toggle.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        toggle.current?.focus()
      }
    }
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open])

  return <div className="public-navigation" ref={container}>
    <button ref={toggle} className="public-menu-toggle" type="button" aria-label={open ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={open} aria-controls="public-navigation-links" onClick={() => open ? closeMenu() : setOpen(true)}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d={open ? 'm6 6 12 12M18 6 6 18' : 'M4 7h16M4 12h16M4 17h16'} /></svg>
    </button>
    <nav id="public-navigation-links" className={`public-menu${open ? ' public-menu--open' : ''}`} aria-label="Navegación principal">
      <a href="/portal" aria-current={page === 'home' ? 'page' : undefined} onClick={() => setOpen(false)}>Inicio</a>
      <a href="/search" aria-current={page === 'search' ? 'page' : undefined} onClick={() => setOpen(false)}>Explorar repositorio</a>
      <a href="/portal#news-heading" aria-current={page === 'news' ? 'location' : undefined} onClick={() => setOpen(false)}>Noticias</a>
      <a href="/portal#repository-about" onClick={() => setOpen(false)}>Acerca del repositorio</a>
      <button className="portal-login-toggle" type="button" onClick={() => { setOpen(false); onLogin() }}>Iniciar sesión</button>
    </nav>
  </div>
}

export function GuestNavigation() {
  const [items, setItems] = useState<MenuEntry[]>([])

  useEffect(() => {
    const controller = new AbortController()
    void api<{ data: MenuEntry[] }>('/api/navigation-menu', { signal: controller.signal })
      .then((result) => setItems(result.data.filter((item) => item.route_key === 'portal')))
      .catch(() => { if (!controller.signal.aborted) setItems([]) })
    return () => controller.abort()
  }, [])

  return <nav className="repository-nav" aria-label="Navegación principal">{items.map((item) => <a key={item.route_key} href="/">{item.label}</a>)}</nav>
}
