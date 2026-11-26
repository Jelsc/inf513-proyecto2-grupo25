import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { api } from './api'

import { Institution, institutionalDefaults, useInstitution } from './institutional-store'
import type { InstitutionalValues } from './institutional-store'
export function InstitutionalProvider({ children }: { children: ReactNode }) {
  const [values, setValues] = useState(institutionalDefaults)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const load = () => {
      void api<{ data: { values: InstitutionalValues } }>('/api/institutional-settings', { signal: controller.signal }).then((result) => {
        const incoming = result.data
        if (!incoming || Array.isArray(incoming) || !incoming.values || typeof incoming.values !== 'object' || Array.isArray(incoming.values) || !Object.keys(institutionalDefaults).every((key) => typeof incoming.values[key as keyof InstitutionalValues] === 'string')) throw new Error('Invalid institutional projection')
        setValues({ ...incoming.values }); setError(false)
      }).catch(() => { if (!controller.signal.aborted) setError(true) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }
    load(); window.addEventListener('institutional-settings-changed', load)
    return () => { controller.abort(); window.removeEventListener('institutional-settings-changed', load) }
  }, [])
  return <Institution.Provider value={{ values, loading, error }}>{children}</Institution.Provider>
}
export function InstitutionalBrand({ className = 'portal-wordmark' }: { className?: string }) {
  const { values } = useInstitution()
  return <a className={className} href="/"><img src="/uagrm-logo.png" alt={`Logo de ${values.career}`} /><span>Administración de Empresas<small>FCEE · UAGRM</small></span></a>
}
export function InstitutionalContact() {
  const { values } = useInstitution()
  return <span>{[values.address, values.phone].filter(Boolean).join(' · ')}</span>
}
