import { useEffect, useState } from 'react'
import { api } from './api'
import { RepositoryFooter } from './RepositoryFooter'
import { PortalHeader } from './PortalHeader'
import { formatTimestampDate } from './repository-dates'
import { newsBlocks, publicNewsPhotoUrl } from './news'
import type { NewsItem } from './news'

export function PublicNewsDetail({ slug, onLogin }: { slug: string | null; onLogin: () => void }) {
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
    <PortalHeader page="news" onLogin={onLogin} />
    <article className="news-detail-content">
      <a className="public-back-link" href="/portal#news-heading">Volver a noticias</a>
      {loading ? <p className="portal-state" role="status" aria-busy="true">Cargando noticia…</p> : error || !news ? <section className="public-not-found"><h1>Noticia no disponible</h1><p>{error || 'La noticia solicitada no existe o ya no está publicada.'}</p><a className="primary-button" href="/portal">Volver al portal</a></section> : <>
        <h1>{news.title}</h1>
        {news.published_at && <time className="news-date" dateTime={news.published_at}>{formatTimestampDate(news.published_at, 'long')}</time>}
        <p className="news-summary">{news.summary}</p>
        <div className="news-story">
          {newsBlocks(news).map((block, index) => {
            if (block.type === 'text') return <div className="news-story-prose" key={index}>
              {block.text.split(/\r?\n[ \t]*\r?\n+/).map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}
            </div>
            const photo = news.photos?.find(({ id }) => id === block.photo_id)
            return photo && <figure className="news-story-figure" key={photo.id}>
              <img src={publicNewsPhotoUrl(news.slug, photo.id)} alt={photo.alt_text ?? ''} loading="lazy" />
              {block.caption && <figcaption>{block.caption}</figcaption>}
            </figure>
          })}
        </div>
      </>}
    </article>
    <RepositoryFooter page={slug ? `news:${slug}` : 'news:not-found'} detail="institutional" />
  </main>
}
