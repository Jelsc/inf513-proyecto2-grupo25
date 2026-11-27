import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './api'
import { Pagination } from './Pagination'
import { RepositoryFooter } from './RepositoryFooter'
import { getDemoProductCover } from './demo-covers'
import { PortalHeader } from './PortalHeader'
import { formatTimestampDate } from './repository-dates'
import { publicNewsPhotoUrl } from './news'
import type { NewsItem, NewsPhoto } from './news'

type PortalData = {
  presentation: { title: string; description: string }
  news: (Pick<NewsItem, 'id' | 'slug' | 'title' | 'summary' | 'published_at'> & { cover_photo: NewsPhoto | null })[]
}

type Product = {
  code: string
  product_type: { name: string }
  title: string
  authors: string[]
  production_year: number
  summary: string
  keywords: string[]
}

type Filters = {
  years: number[]
  product_types: { id: number; name: string; group: string }[]
  research_lines: { id: number; name: string }[]
  subject_areas: { id: number; name: string }[]
}

type SearchPage = { data: Product[]; current_page: number; last_page: number; total: number }
type SearchParams = { search: string; year: string; product_type_id: string; research_line_id: string; subject_area_id: string }
const emptySearch: SearchParams = { search: '', year: '', product_type_id: '', research_line_id: '', subject_area_id: '' }

function formatDate(value: string | null) {
  if (!value) return ''
  return formatTimestampDate(value, 'long')
}

export function PublicPortal({ onLogin, searchOnly = false }: { onLogin: () => void; searchOnly?: boolean }) {
  const [portal, setPortal] = useState<PortalData | null>(null)
  const [filters, setFilters] = useState<Filters | null>(null)
  const [search, setSearch] = useState(emptySearch)
  const [applied, setApplied] = useState(emptySearch)
  const [pageRequest, setPageRequest] = useState({ page: 1 })
  const [results, setResults] = useState<SearchPage | null>(null)
  const [newsSearch, setNewsSearch] = useState('')
  const [appliedNewsSearch, setAppliedNewsSearch] = useState('')
  const [newsSearching, setNewsSearching] = useState(false)
  const [newsError, setNewsError] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [searchLoading, setSearchLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const anchor = window.location.hash
    if (!searchOnly && (anchor === '#repository-about' || anchor === '#news-heading')) {
      document.getElementById(anchor.slice(1))?.scrollIntoView()
    }
  }, [searchOnly])

  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([
      api<{ data: PortalData }>('/api/portal/home', { signal: controller.signal }),
      api<{ data: Filters }>('/api/portal/product-filters', { signal: controller.signal }),
    ]).then(([home, options]) => { setPortal(home.data); setFilters(options.data); setError('') })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudo cargar el repositorio.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ page: String(pageRequest.page), per_page: '12' })
    Object.entries(applied).forEach(([key, value]) => { if (value.trim()) params.set(key, value.trim()) })
    void api<SearchPage>(`/api/portal/products?${params}`, { signal: controller.signal })
      .then((data) => { setResults(data); setError('') })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudieron buscar los productos.') })
      .finally(() => { if (!controller.signal.aborted) setSearchLoading(false) })
    return () => controller.abort()
  }, [applied, pageRequest])

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSearchLoading(true)
    setPageRequest({ page: 1 })
    setApplied({ ...search })
  }

  async function searchNews(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const term = newsSearch.trim()
    setNewsSearching(true)
    setNewsError('')
    try {
      const suffix = term ? `?search=${encodeURIComponent(term)}` : ''
      setPortal((await api<{ data: PortalData }>(`/api/portal/home${suffix}`)).data)
      setAppliedNewsSearch(term)
    } catch (reason) {
      setNewsError(reason instanceof Error ? reason.message : 'No se pudieron buscar las noticias.')
    } finally {
      setNewsSearching(false)
    }
  }

  function clearSearch() { setSearchLoading(true); setSearch({ ...emptySearch }); setApplied({ ...emptySearch }); setPageRequest({ page: 1 }) }

  return <main className={`portal-shell${searchOnly ? ' portal-shell--search' : ''}`}>
    <PortalHeader page={searchOnly ? 'search' : 'home'} onLogin={onLogin} />
    <section className="portal-intro" aria-labelledby="portal-title">
      <div className="portal-intro-copy"><p className="eyebrow">{searchOnly ? 'Catálogo público' : 'Conocimiento abierto · memoria académica'}</p><h1 id="portal-title">{searchOnly ? 'Explore el conocimiento' : <>Investigación que <em>transforma</em> nuestro entorno.</>}</h1><p>{searchOnly ? 'Consulte publicaciones aprobadas para acceso público y refine los resultados por clasificación académica.' : 'Descubra, consulte y preserve la producción académica de la Carrera de Administración de Empresas.'}</p></div>
      <form className="portal-search" role="search" onSubmit={submitSearch}>
        <label htmlFor="product-search">Buscar en el repositorio</label>
        <div className="portal-search-control"><input id="product-search" type="search" enterKeyHint="search" maxLength={120} value={search.search} onChange={(event) => setSearch({ ...search, search: event.target.value })} placeholder="Título, autor, palabra clave o código" /><button className="primary-button" type="submit">Buscar</button></div>
        {!searchOnly && <div className="portal-quick-categories" aria-label="Explorar por categoría"><span>Explorar por</span>{['Trabajos de grado', 'Investigación', 'Extensión'].map((category) => <button key={category} type="button" onClick={() => { const query = category === 'Trabajos de grado' ? /grado|tesis|trabajo/i : category === 'Investigación' ? /investigaci/i : /extensi|vinculaci/i; const type = filters?.product_types.find((item) => query.test(`${item.group} ${item.name}`)); if (type) { const next = { ...emptySearch, product_type_id: String(type.id) }; setSearch(next); setApplied(next); setPageRequest({ page: 1 }); setSearchLoading(true) } }}>{category}</button>)}</div>}
        <button className="portal-filter-toggle" type="button" aria-expanded={filtersOpen} aria-controls="portal-advanced-filters" onClick={() => setFiltersOpen((open) => !open)}>Filtros{Object.values(search).filter(Boolean).length > 0 && <span className="filter-count">{Object.values(search).filter(Boolean).length}</span>}</button>
        {Object.values(search).some(Boolean) && !filtersOpen && <p className="portal-active-filters" role="status">{Object.values(search).filter(Boolean).length} filtro(s) activo(s). <button type="button" onClick={clearSearch}>Limpiar filtros</button></p>}
        <div className="portal-filters" id="portal-advanced-filters" hidden={!filtersOpen}>
          <label>Año<select value={search.year} onChange={(event) => setSearch({ ...search, year: event.target.value })}><option value="">Todos los años</option>{filters?.years.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
          <label>Tipo de producto<select value={search.product_type_id} onChange={(event) => setSearch({ ...search, product_type_id: event.target.value })}><option value="">Todos los tipos</option>{filters?.product_types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select></label>
          <label>Línea de investigación<select value={search.research_line_id} onChange={(event) => setSearch({ ...search, research_line_id: event.target.value })}><option value="">Todas las líneas</option>{filters?.research_lines.map((line) => <option key={line.id} value={line.id}>{line.name}</option>)}</select></label>
          <label>Área temática<select value={search.subject_area_id} onChange={(event) => setSearch({ ...search, subject_area_id: event.target.value })}><option value="">Todas las áreas</option>{filters?.subject_areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}</select></label>
        </div>
        <button className="text-button portal-clear" type="button" onClick={clearSearch}>Limpiar filtros</button>
      </form>
      {!searchOnly && <div className="portal-editorial-art" aria-hidden="true"><div className="editorial-book editorial-book--red">ADMINISTRACIÓN</div><div className="editorial-book editorial-book--blue">INVESTIGACIÓN</div><div className="editorial-sheet"><strong>FCEE</strong><span>CONOCIMIENTO<br />QUE PERMANECE</span></div><span className="editorial-year">UAGRM</span></div>}
    </section>
    <section className="portal-products" aria-labelledby="products-heading">
      <div className="portal-section-heading"><div><h2 id="products-heading">Producción académica</h2><p className="muted">Consulta pública de productos publicados en el repositorio.</p></div>{results && <span className="count" aria-live="polite">{results.total} {results.total === 1 ? 'resultado' : 'resultados'}</span>}</div>
      {error && <p className="alert" role="alert">{error}</p>}
      {searchLoading ? <p className="portal-state" role="status" aria-busy="true">Buscando productos…</p> : results?.data.length ?
        <ul className="portal-product-list">{results.data.map((product) => { const cover = getDemoProductCover(product.code); return <li className="portal-product" key={product.code}>{cover && <img className="demo-cover demo-cover--product" src={cover.src} alt={cover.alt} />}<span className="portal-product-code">{product.code}</span><p className="portal-product-type">{product.product_type.name} · {product.production_year}</p><h3><a href={`/products/${encodeURIComponent(product.code)}`}>{product.title}</a></h3><p>{product.authors.join(' · ')}</p><p>{product.summary}</p><div className="portal-keywords">{product.keywords.map((keyword) => <span key={keyword}>{keyword}</span>)}</div></li> })}</ul>
      : <p className="portal-state" role="status">{applied.search || applied.year || applied.product_type_id || applied.research_line_id || applied.subject_area_id ? 'No hay productos publicados que coincidan con los criterios.' : 'Todavía no hay productos publicados.'}</p>}
      {!!results?.data.length && <Pagination className="catalog-pagination" label="Paginación de productos" page={results.current_page} lastPage={results.last_page} busy={searchLoading} onPageChange={(page) => { setSearchLoading(true); setPageRequest({ page }) }} />}
    </section>
    {!searchOnly && <section className="portal-news" aria-labelledby="news-heading">
      <div className="portal-section-heading"><div><h2 id="news-heading">Noticias</h2><p className="muted">Novedades institucionales de la carrera.</p></div></div>
      <form className="news-search" role="search" onSubmit={(event) => void searchNews(event)}><label htmlFor="news-search">Buscar noticias</label><div className="portal-search-control"><input id="news-search" type="search" maxLength={120} value={newsSearch} onChange={(event) => setNewsSearch(event.target.value)} placeholder="Palabras del título o contenido" /><button className="secondary-button" type="submit" disabled={loading || newsSearching}>{newsSearching ? 'Buscando…' : 'Buscar noticias'}</button></div></form>
      {newsError && <p className="alert" role="alert">{newsError}</p>}
      {loading ? <p className="portal-state" role="status" aria-busy="true">Cargando noticias…</p> : portal?.news.length ? <div className="news-list">
        {portal.news.map((item) => {
          const href = `/news/${encodeURIComponent(item.slug)}`
          return <article className={`news-item${item.cover_photo ? ' news-item--covered' : ''}`} key={item.id}>
            {item.cover_photo && <img className="news-item-cover" src={publicNewsPhotoUrl(item.slug, item.cover_photo.id)} alt={item.cover_photo.alt_text ?? ''} loading="lazy" />}
            <div className="news-item-copy">
              {item.published_at && <time className="news-date" dateTime={item.published_at}>{formatDate(item.published_at)}</time>}
              <h3><a href={href}>{item.title}</a></h3>
              <p>{item.summary}</p>
              <a className="news-read-link" href={href}>Leer noticia</a>
            </div>
          </article>
        })}
      </div> : <p className="portal-state" role="status">{appliedNewsSearch ? 'No hay noticias que coincidan con la búsqueda.' : 'Todavía no hay noticias publicadas.'}</p>}
    </section>}
    {!searchOnly && <section className="portal-about" id="repository-about" aria-labelledby="repository-about-heading"><h2 id="repository-about-heading">{portal?.presentation.title || 'Acerca del repositorio'}</h2><p>{portal?.presentation.description || 'Repositorio Digital de Investigación y Extensión de la Carrera de Administración de Empresas.'}</p><a className="campaign-back" href="/campana">Campaña de digitalización</a></section>}
    <RepositoryFooter page="portal" detail="institutional" />
  </main>
}
