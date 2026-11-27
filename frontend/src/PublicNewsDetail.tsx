import { useEffect, useState } from 'react'
import { api } from './api'
import { RepositoryFooter } from './RepositoryFooter'
import { GuestNavigation } from './RepositoryNavigation'
import { InstitutionalBrand } from './InstitutionalContext'
import { getDemoNewsCover } from './demo-covers'
import { formatTimestampDate } from './repository-dates'
import type { NewsItem } from './PublicPortal'

export function PublicNewsDetail({ slug }: { slug: string | null }) {
  const [news, setNews] = useState<NewsItem | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(Boolean(slug))

  useEffect(() => {
    if (!slug) return
    const controller = new AbortController()
    void api<{ data: NewsItem }>(`/api/portal/news/${encodeURIComponent(slug)}`, { signal: controller.signal })
      .then((result) => setNews(result.data))
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudo cargar la noticia.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [slug])

  return <main className="portal-shell news-detail-page">
    <div className="institution-band"><span>Universidad Autónoma Gabriel René Moreno</span><span>Facultad de Ciencias Económicas y Empresariales</span></div>
    <header className="portal-header"><InstitutionalBrand /><GuestNavigation /><a className="portal-login-toggle" href="/login">Iniciar sesión</a></header>
    <article className="news-detail-content">
      <nav className="news-breadcrumb" aria-label="Ruta de navegación"><a href="/">Inicio</a><span>/</span><a href="/#news-heading">Noticias</a><span>/</span><span aria-current="page">Detalle</span></nav>
      <a className="public-back-link" href="/#news-heading">Volver a noticias</a>
      {loading ? <p className="portal-state" role="status" aria-busy="true">Cargando noticia…</p> : error || !news ? <section className="public-not-found"><h1>Noticia no disponible</h1><p>{error || 'La noticia solicitada no existe o ya no está publicada.'}</p><a className="primary-button" href="/">Volver al portal</a></section> : <>
        {getDemoNewsCover(news.slug) && <img className="demo-cover demo-cover--news-detail" src={getDemoNewsCover(news.slug)?.src} alt={getDemoNewsCover(news.slug)?.alt ?? ''} />}
        <p className="news-date">{news.published_at ? formatTimestampDate(news.published_at, 'long') : ''}</p>
        <h1>{news.title}</h1><p className="news-summary">{news.summary}</p><div className="news-body">{news.body}</div>
        {!!news.photos?.length && <section className="news-detail-photos" aria-labelledby="news-detail-photos-heading">
          <h2 id="news-detail-photos-heading">Fotos de la noticia</h2>
          {news.photos.map((photo) => <img key={photo.id} src={`/api/portal/news/${encodeURIComponent(news.slug)}/photos/${photo.id}`} alt={photo.alt_text ?? ''} loading="lazy" />)}
        </section>}
      </>}
    </article>
    <RepositoryFooter page={slug ? `news:${slug}` : 'news:not-found'} detail="institutional" />
  </main>
}
