import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './api'
import { GuidedForm } from './GuidedForm'
import type { NewsItem } from './PublicPortal'

export function NewsAdministration() {
  const [items, setItems] = useState<NewsItem[]>([])
  const [editing, setEditing] = useState<NewsItem | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editorOpen, setEditorOpen] = useState(false)
  const [formGeneration, setFormGeneration] = useState(0)

  const fetchNews = useCallback(async () => (await api<{ data: NewsItem[] }>('/api/admin/news')).data, [])

  useEffect(() => {
    let current = true
    void fetchNews()
      .then((data) => { if (current) { setItems(data); setError('') } })
      .catch((reason: unknown) => { if (current) setError(reason instanceof Error ? reason.message : 'No se pudo cargar el listado de noticias.') })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [fetchNews])

  async function reloadNews() {
    try {
      setItems(await fetchNews())
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar el listado de noticias.')
    }
  }

  async function saveNews(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    setSaving(true)
    setError('')
    setNotice('')
    const form = new FormData(event.currentTarget)
    const payload = { title: form.get('title'), summary: form.get('summary'), body: form.get('body') }
    try {
      await api(`/api/admin/news${editing ? `/${editing.id}` : ''}`, {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      })
      setNotice(editing ? 'Los cambios de la noticia se guardaron.' : 'La noticia se guardó como borrador.')
      setEditing(null)
      formElement.reset()
      setEditorOpen(false)
      setFormGeneration((value) => value + 1)
      await reloadNews()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar la noticia.')
    } finally {
      setSaving(false)
    }
  }

  async function publishNews(item: NewsItem) {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await api(`/api/admin/news/${item.id}/publish`, { method: 'POST' })
      setNotice('La noticia ya está publicada en el portal.')
      await reloadNews()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo publicar la noticia.')
    } finally {
      setSaving(false)
    }
  }

  return <section className="news-admin" id="noticias" aria-labelledby="news-admin-title">
    <div className="page-heading"><div><p className="eyebrow">Portal / Contenido</p><h1 id="news-admin-title">Noticias</h1><p className="muted">Redactá y publicá noticias visibles para quienes visitan el portal.</p></div><span className="count" aria-live="polite">{items.length} {items.length === 1 ? 'noticia' : 'noticias'}</span></div>
    {error && <p className="alert" role="alert">{error}</p>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {!editorOpen && <div className="creation-toolbar"><p>Redacte y revise el texto antes de guardar. Publicar sigue siendo una acción separada del listado.</p><button type="button" className="primary-button" onClick={() => setEditorOpen(true)}>Crear o continuar noticia</button></div>}
    <div className="news-admin-grid">
      <GuidedForm className="news-form" onSubmit={saveNews} key={`${editing?.id ?? 'new'}-${formGeneration}`} active={editorOpen} onCancel={() => setEditorOpen(false)} busy={saving} steps={[{ title: 'Redactar noticia', fields: ['title', 'summary', 'body'], help: 'Complete el título, resumen y contenido de texto plano. La siguiente vista permite revisar sin publicar.' }]}>
        <div className="news-form-heading"><h2>{editing ? 'Editar noticia' : 'Nueva noticia'}</h2></div>
        <label htmlFor="news-title">Título<input id="news-title" name="title" required maxLength={180} defaultValue={editing?.title} /></label>
        <label htmlFor="news-summary">Resumen<textarea id="news-summary" name="summary" required maxLength={300} rows={3} defaultValue={editing?.summary} /></label>
        <label htmlFor="news-body">Contenido<textarea id="news-body" name="body" required maxLength={50000} rows={10} defaultValue={editing?.body} /></label>
        <p className="field-hint">Al guardar, la noticia queda como borrador. Podés publicarla desde el listado.</p>
        <button className="primary-button" type="submit" disabled={saving} aria-busy={saving}>{saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Guardar borrador'}</button>
      </GuidedForm>
      <section className="news-admin-list" aria-labelledby="news-list-heading" hidden={editorOpen}>
        <div className="news-admin-list-heading"><h2 id="news-list-heading">Noticias registradas</h2><p className="muted">Los borradores no aparecen en el portal público.</p></div>
        {loading ? <p className="news-admin-state" role="status" aria-busy="true">Cargando noticias…</p> : items.length === 0 ? <p className="news-admin-state" role="status">Todavía no hay noticias. Las que redactes aparecerán acá como borradores.</p> : <ul className="news-admin-items">{items.map((item) => <li className="news-admin-item" key={item.id}>
          <div className="news-admin-item-copy"><span className={`news-status ${item.status}`}>{item.status === 'published' ? 'Publicada' : 'Borrador'}</span><h3>{item.title}</h3><p>{item.summary}</p></div>
          <div className="news-admin-actions"><button className="text-button" type="button" onClick={() => { setEditing(item); setEditorOpen(true) }}>Editar</button>{item.status === 'draft' && <button className="text-button" type="button" disabled={saving} onClick={() => void publishNews(item)}>Publicar</button>}</div>
        </li>)}</ul>}
      </section>
    </div>
  </section>
}
