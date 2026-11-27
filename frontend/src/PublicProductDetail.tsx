import { useEffect, useState } from 'react'
import { api } from './api'
import { RepositoryFooter } from './RepositoryFooter'
import { GuestNavigation } from './RepositoryNavigation'
import { InstitutionalBrand } from './InstitutionalContext'
import { getDemoProductCover } from './demo-covers'
import { formatTimestampDate } from './repository-dates'

type PublicProduct = {
  code: string
  product_type: { name: string }
  research_line: { name: string } | null
  subject_area: { name: string } | null
  title: string
  authors: string[]
  career_unit: string
  production_year: number
  summary: string
  keywords: string[]
  published_at: string | null
  access_mode: 'public' | 'restricted' | 'legacy_unverified'
  file: { name: string; mime_type: string; size_bytes: number } | null
  origin?: { name: string; summary: string }
}

export function PublicProductDetail({ code, onLogin }: { code: string; onLogin: () => void }) {
  const [product, setProduct] = useState<PublicProduct | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [viewEventId] = useState(() => crypto.randomUUID())

  useEffect(() => {
    const controller = new AbortController()
    void api<{ data: PublicProduct }>(`/api/portal/products/${encodeURIComponent(code)}`, { signal: controller.signal, headers: { 'X-Event-ID': viewEventId } })
      .then((result) => setProduct(result.data))
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudo cargar el producto.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [code, viewEventId])

  return <main className="portal-shell">
    <div className="institution-band"><span>Universidad Autónoma Gabriel René Moreno</span><span>Facultad de Ciencias Económicas y Empresariales</span></div>
    <header className="portal-header"><InstitutionalBrand /><GuestNavigation /><button className="portal-login-toggle" type="button" onClick={onLogin}>Iniciar sesión</button></header>
    <article className="public-detail">
      <a className="public-back-link" href="/">Volver al repositorio</a>
      {loading ? <p className="portal-state" role="status" aria-busy="true">Cargando producto…</p> : error || !product ? <section className="public-not-found"><h1>Producto no disponible</h1><p>{error || 'El producto solicitado no está publicado o no existe.'}</p><a className="primary-button" href="/">Volver al repositorio</a></section> : <>
        <div className="public-record-layout">
          <div className="public-record-copy">
            <p className="portal-product-code">{product.code} · {product.product_type.name}</p>
            <h1>{product.title}</h1>
            <p className="public-detail-authors">{product.authors.join(' · ')}</p>
            <dl className="public-metadata">
              <div><dt>Año de producción</dt><dd>{product.production_year}</dd></div>
              <div><dt>Carrera o unidad</dt><dd>{product.career_unit}</dd></div>
              {product.research_line && <div><dt>Línea de investigación</dt><dd>{product.research_line.name}</dd></div>}
              {product.subject_area && <div><dt>Área temática</dt><dd>{product.subject_area.name}</dd></div>}
              {product.published_at && <div><dt>Publicado</dt><dd>{formatTimestampDate(product.published_at, 'long')}</dd></div>}
            </dl>
            <section className="public-description"><h2>Resumen</h2><p>{product.summary}</p></section>
            {product.origin && <section className="public-description product-origin-public">
              <h2>Proyecto o actividad de origen</h2><p><strong>{product.origin.name}</strong></p><p>{product.origin.summary}</p>
            </section>}
            {product.keywords.length > 0 && <section className="public-description"><h2>Palabras clave</h2><ul className="portal-keywords">{product.keywords.map((keyword) => <li key={keyword}>{keyword}</li>)}</ul></section>}
          </div>
          <aside className="public-record-aside" aria-label="Documento y acceso">
            {getDemoProductCover(product.code) && <img className="demo-cover demo-cover--product-detail" src={getDemoProductCover(product.code)?.src} alt={getDemoProductCover(product.code)?.alt ?? ''} />}
            {product.file ? <section className="public-download"><div><h2>Documento digital</h2><p>{product.file.name} · {(product.file.size_bytes / 1024 / 1024).toFixed(1)} MB</p></div><a className="primary-button" href={`/api/portal/products/${encodeURIComponent(product.code)}/file`} onClick={(event) => { event.preventDefault(); window.location.assign(`/api/portal/products/${encodeURIComponent(product.code)}/file?event_id=${crypto.randomUUID()}`) }}>Descargar documento</a></section> : <p className="module-hint">{product.access_mode === 'restricted' ? 'Documento de acceso restringido al responsable y a administración. Los metadatos descriptivos son públicos.' : product.access_mode === 'legacy_unverified' ? 'La autorización de difusión de esta publicación anterior aún no está verificada. La descarga pública no está habilitada.' : 'El documento no está disponible para descarga.'}</p>}
          </aside>
        </div>
      </>}
    </article>
    <RepositoryFooter page={`product:${code}`} detail="institutional" />
  </main>
}
