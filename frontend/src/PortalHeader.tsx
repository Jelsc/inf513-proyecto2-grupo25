import { InstitutionalBrand } from './InstitutionalContext'
import { PublicNavigation } from './RepositoryNavigation'

export function PortalHeader({ page, onLogin }: { page: 'home' | 'search' | 'news'; onLogin: () => void }) {
  return <>
    <div className="institution-band"><span>Universidad Autónoma Gabriel René Moreno</span><span>Facultad de Ciencias Económicas y Empresariales</span></div>
    <header className="portal-header">
      <InstitutionalBrand />
      <PublicNavigation page={page} onLogin={onLogin} />
    </header>
  </>
}
