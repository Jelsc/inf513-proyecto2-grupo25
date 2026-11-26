import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './api'
import { currentRepositoryYear } from './repository-dates'
type Options = { product_types: { id: number; name: string }[]; research_lines: { id: number; name: string }[] }

export function ProductCsvExport() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [options, setOptions] = useState<Options | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    void api<{ data: Options }>('/api/catalog/taxonomies', { signal: controller.signal })
      .then((result) => setOptions(result.data))
      .catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'No se pudieron cargar los filtros.') })
    return () => controller.abort()
  }, [])

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const params = new URLSearchParams()
    new FormData(event.currentTarget).forEach((value, key) => { if (String(value)) params.set(key, String(value)) })
    try {
      const response = await fetch(`/api/admin/reports/products.csv?${params}`, { credentials: 'include', headers: { Accept: 'text/csv, application/json' } })
      if (!response.ok) {
        const body = await response.json()
        throw new Error(Object.values(body.errors ?? {}).flat()[0] as string ?? body.message ?? 'No se pudo exportar el informe.')
      }
      const url = URL.createObjectURL(await response.blob())
      const anchor = document.createElement('a')
      anchor.href = url; anchor.download = 'productos-academicos.csv'; anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo descargar el informe.') }
    finally { setBusy(false) }
  }

  return <section className="report-section">
    <h2>Exportar productos a CSV</h2><p>Exportación administrativa sin direcciones IP ni datos de acceso.</p>
    {error && <p className="alert" role="alert">{error}</p>}
    <form className="catalog-filters" onSubmit={download}>
      <label>Año<input name="year" type="number" min={1900} max={currentRepositoryYear()} /></label>
      <label>Tipo de producto<select name="product_type_id" disabled={!options}><option value="">Todos los tipos</option>{options?.product_types.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Línea de investigación<select name="research_line_id" disabled={!options}><option value="">Todas las líneas</option>{options?.research_lines.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Estado<select name="status"><option value="">Todos</option>{Object.entries({ draft: 'Borrador', in_review: 'En revisión', observed: 'Observado', rejected: 'Rechazado', approved: 'Aprobado', published: 'Publicado', withdrawn: 'Retirado' }).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <button className="secondary-button" disabled={busy || !options} aria-busy={busy}>{busy ? 'Preparando descarga…' : 'Descargar CSV'}</button>
    </form>
  </section>
}
