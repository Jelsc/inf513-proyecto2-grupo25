import { useEffect, useState } from 'react'
import { api } from './api'
import { InstitutionalBrand, InstitutionalContact } from './InstitutionalContext'
import { useInstitution } from './institutional-store'

export function RepositoryFooter({ page, detail }: { page: string | null; detail?: string }) {
  const { values, loading, error } = useInstitution()
  const [count, setCount] = useState<number | null>(null)
  const [eventId] = useState(() => crypto.randomUUID())

  useEffect(() => {
    if (!page) return
    void api<{ count: number }>('/api/metrics/page-visits', { method: 'POST', body: JSON.stringify({ page, event_id: eventId }) })
      .then((result) => setCount(result.count)).catch(() => undefined)
  }, [page, eventId])

  return <footer className="portal-footer repository-footer">
    <div className="repository-footer-inner">
      <section className="footer-identity"><InstitutionalBrand /><p>Repositorio Digital de Investigación y Extensión.</p></section>
      <section className="footer-contact"><h2>Ubicación y contacto</h2>{detail && <InstitutionalContact />}{loading && <span role="status">Cargando datos institucionales…</span>}{error && <span role="status">Datos institucionales de respaldo. Intente recargar la página.</span>}</section>
      <section className="footer-policies"><h2>Acceso y preservación</h2>{values.public_policy && <a href={values.public_policy.startsWith('/') || /^https?:\/\//.test(values.public_policy) ? values.public_policy : undefined}>{values.public_policy}</a>}<a href="/accessibility">Accesibilidad</a>{/^https?:\/\//.test(values.website) && <a href={values.website} rel="noreferrer">Sitio institucional</a>}</section>
      <section className="footer-visits"><span>Visitas a esta página</span><strong aria-live="polite">{count === null ? '—' : count.toLocaleString('es')}</strong></section>
    </div>
  </footer>
}
