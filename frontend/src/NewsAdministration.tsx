import { useCallback, useEffect, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { api } from './api'
import { GuidedForm } from './GuidedForm'
import type { NewsItem, NewsPhoto } from './PublicPortal'

type PendingPhoto = { file: File; description: string }

export function NewsAdministration() {
  const [items, setItems] = useState<NewsItem[]>([])
  const [editing, setEditing] = useState<NewsItem | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editorOpen, setEditorOpen] = useState(false)
  const [formGeneration, setFormGeneration] = useState(0)
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([])
  const [photoError, setPhotoError] = useState('')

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

  function selectPhotos(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const selected = Array.from(input.files ?? [])
    input.value = ''
    if (selected.length === 0) return
    if (selected.length + pendingPhotos.length + (editing?.photos?.length ?? 0) > 5) {
      setPhotoError('Podés adjuntar hasta 5 fotos por noticia. Seleccioná menos archivos o quitá una foto.')
      return
    }
    if (selected.some((file) => file.size > 5 * 1024 * 1024)) {
      setPhotoError('Cada foto debe pesar 5 MB o menos. Seleccioná archivos más livianos.')
      return
    }
    setPhotoError('')
    setPendingPhotos([...pendingPhotos, ...selected.map((file) => ({ file, description: '' }))])
  }

  function rememberItem(item: NewsItem) {
    setEditing(item)
    setItems((current) => [item, ...current.filter(({ id }) => id !== item.id)])
  }

  async function removePhoto(id: string) {
    if (!editing || saving) return
    setSaving(true)
    setPhotoError('')
    try {
      await api(`/api/admin/news/${editing.id}/photos/${id}`, { method: 'DELETE' })
      rememberItem({ ...editing, photos: editing.photos?.filter((photo) => photo.id !== id) })
    } catch (reason) {
      setPhotoError(reason instanceof Error ? reason.message : 'No se pudo quitar la foto.')
    } finally {
      setSaving(false)
    }
  }

  async function saveNews(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    setSaving(true)
    setError('')
    setNotice('')
    setPhotoError('')
    const form = new FormData(event.currentTarget)
    const payload = { title: form.get('title'), summary: form.get('summary'), body: form.get('body') }
    let nextFile: File | undefined
    try {
      const { data } = await api<{ data: NewsItem }>(`/api/admin/news${editing ? `/${editing.id}` : ''}`, {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      })
      let item = data
      rememberItem(item)
      for (const pending of pendingPhotos) {
        nextFile = pending.file
        const upload = new FormData()
        upload.set('photo', pending.file)
        upload.set('alt_text', pending.description)
        const { data: photo } = await api<{ data: NewsPhoto }>(`/api/admin/news/${item.id}/photos`, { method: 'POST', body: upload })
        const photos = item.photos ?? []
        if (!photos.some(({ id }) => id === photo.id)) {
          item = { ...item, photos: [...photos, photo] }
          rememberItem(item)
        }
        setPendingPhotos((current) => current.filter(({ file }) => file !== pending.file))
      }
      setNotice(editing ? 'Los cambios de la noticia se guardaron.' : 'La noticia se guardó como borrador.')
      setEditing(null)
      formElement.reset()
      setEditorOpen(false)
      setFormGeneration((value) => value + 1)
      await reloadNews()
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'No se pudo completar la solicitud.'
      setError(nextFile ? `Se guardó el texto. No se pudo adjuntar «${nextFile.name}»: ${message} Volvé con «Anterior» para quitar la foto o guardá de nuevo para reintentar.` : message)
    } finally {
      setSaving(false)
    }
  }

  function openEditor(item: NewsItem) {
    if (editing?.id !== item.id) {
      setEditing(item)
      setPendingPhotos([])
      setPhotoError('')
      setFormGeneration((value) => value + 1)
    }
    setError('')
    setNotice('')
    setEditorOpen(true)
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
      <GuidedForm className="news-form" onSubmit={saveNews} key={formGeneration} active={editorOpen} onCancel={() => setEditorOpen(false)} busy={saving} steps={[{ title: 'Redactar noticia', fields: ['title', 'summary', 'body', 'photo'], help: 'Complete el título, resumen y contenido de texto plano. La siguiente vista permite revisar sin publicar.' }]}>
        <div className="news-form-heading"><h2>{editing ? 'Editar noticia' : 'Nueva noticia'}</h2></div>
        <label htmlFor="news-title">Título<input id="news-title" name="title" required maxLength={180} defaultValue={editing?.title} /></label>
        <label htmlFor="news-summary">Resumen<textarea id="news-summary" name="summary" required maxLength={300} rows={3} defaultValue={editing?.summary} /></label>
        <label htmlFor="news-body">Contenido<textarea id="news-body" name="body" required maxLength={50000} rows={10} defaultValue={editing?.body} /></label>
        <section className="news-photo-fields" aria-labelledby="news-photo-heading">
          <h4 id="news-photo-heading">Fotos de la noticia</h4>
          <label htmlFor="news-photos">Adjuntar fotos (opcional)
            <input id="news-photos" name="photo" type="file" multiple accept=".jpeg,.jpg,.png,.webp,image/jpeg,image/png,image/webp" aria-describedby="news-photo-help" disabled={saving || pendingPhotos.length + (editing?.photos?.length ?? 0) >= 5} onChange={selectPhotos} />
          </label>
          <p id="news-photo-help" className="muted">Hasta 5 fotos fijas en JPEG, PNG o WebP. Máximo 5 MB y 24 megapíxeles por foto. Se adjuntan al guardar.</p>
          <p className="muted" role="status">{pendingPhotos.length + (editing?.photos?.length ?? 0)} de 5 fotos</p>
          {photoError && <p className="alert" role="alert">{photoError}</p>}
          {!!pendingPhotos.length && <ul className="news-photo-list" aria-label="Fotos seleccionadas">{pendingPhotos.map((photo, index) => <li key={`${photo.file.name}-${index}`}>
            <div className="news-photo-row">
              <strong>{photo.file.name}</strong>
              <button type="button" className="text-button" aria-label={`Quitar ${photo.file.name} de la selección`} disabled={saving} onClick={() => { setPendingPhotos(pendingPhotos.filter((pending) => pending !== photo)); setPhotoError('') }}>Quitar</button>
            </div>
            <label>Descripción de la foto {index + 1} (opcional)
              <input maxLength={200} value={photo.description} disabled={saving} onChange={(event) => setPendingPhotos(pendingPhotos.map((pending) => pending === photo ? { ...pending, description: event.target.value } : pending))} />
            </label>
          </li>)}</ul>}
          {!!editing?.photos?.length && <>
            <p className="muted">Quitar una foto guardada tiene efecto inmediato.</p>
            <ul className="news-photo-list" aria-label="Fotos guardadas">{editing.photos.map((photo, index) => <li key={photo.id}>
              <img src={`/api/admin/news/${editing.id}/photos/${photo.id}`} alt={photo.alt_text ?? ''} />
              <button type="button" className="text-button" aria-label={`Quitar foto guardada ${index + 1}`} disabled={saving} onClick={() => void removePhoto(photo.id)}>Quitar foto</button>
            </li>)}</ul>
          </>}
        </section>
        <p className="field-hint">{editing?.status === 'published' ? 'La noticia está publicada. Los cambios se verán en el portal al guardarlos.' : 'Al guardar, la noticia queda como borrador. Podés publicarla desde el listado.'}</p>
        <button className="primary-button" type="submit" disabled={saving} aria-busy={saving}>{saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Guardar borrador'}</button>
      </GuidedForm>
      <section className="news-admin-list" aria-labelledby="news-list-heading" hidden={editorOpen}>
        <div className="news-admin-list-heading"><h2 id="news-list-heading">Noticias registradas</h2><p className="muted">Los borradores no aparecen en el portal público.</p></div>
        {loading ? <p className="news-admin-state" role="status" aria-busy="true">Cargando noticias…</p> : items.length === 0 ? <p className="news-admin-state" role="status">Todavía no hay noticias. Las que redactes aparecerán acá como borradores.</p> : <ul className="news-admin-items">{items.map((item) => <li className="news-admin-item" key={item.id}>
          <div className="news-admin-item-copy"><span className={`news-status ${item.status}`}>{item.status === 'published' ? 'Publicada' : 'Borrador'}</span><h3>{item.title}</h3><p>{item.summary}</p></div>
          <div className="news-admin-actions"><button className="text-button" type="button" disabled={saving} onClick={() => openEditor(item)}>Editar</button>{item.status === 'draft' && <button className="text-button" type="button" disabled={saving} onClick={() => void publishNews(item)}>Publicar</button>}</div>
        </li>)}</ul>}
      </section>
    </div>
  </section>
}
