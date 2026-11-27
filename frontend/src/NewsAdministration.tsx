import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { api, ApiError } from './api'
import { GuidedForm } from './GuidedForm'
import { adminNewsPhotoUrl, newsBlocks } from './news'
import type { NewsItem, NewsPhoto } from './news'

type PhotoBlock = { key: string; type: 'photo'; photoId?: string; file?: File; previewUrl?: string; caption: string; alt: string }
type EditorBlock = PhotoBlock | { key: string; type: 'text'; text: string }

const maxPhotos = 5
const maxBlocks = 50
const emptyBlock: EditorBlock = { key: 'initial-text', type: 'text', text: '' }
const editorSteps = [{ title: 'Contenido de la noticia', fields: ['title', 'summary', 'body', 'photo'], help: 'Ordená los bloques como se van a leer en el portal.' }]

function PhotoPreview({ block, newsId, cover = false }: { block: PhotoBlock; newsId?: number; cover?: boolean }) {
  const url = block.previewUrl ?? (newsId && block.photoId ? adminNewsPhotoUrl(newsId, block.photoId) : undefined)
  const className = cover ? 'news-item-cover' : undefined
  return url ? <img className={className} src={url} alt={block.alt} /> : null
}

export function NewsAdministration() {
  const [items, setItems] = useState<NewsItem[]>([])
  const [editing, setEditing] = useState<NewsItem | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editorOpen, setEditorOpen] = useState(false)
  const [formGeneration, setFormGeneration] = useState(0)
  const [blocks, setBlocks] = useState<EditorBlock[]>([emptyBlock])
  const [cover, setCover] = useState<string | null>(null)
  const [blockError, setBlockError] = useState('')
  const [blockStatus, setBlockStatus] = useState('')
  const nextKey = useRef(0)
  const staged = useRef(new Map<string, string>())
  const previewUrls = useRef(new Set<string>())
  const photoCount = blocks.filter((block) => block.type === 'photo').length
  const coverBlock = blocks.find((block): block is PhotoBlock => block.type === 'photo' && block.key === cover)

  const fetchNews = useCallback(async () => (await api<{ data: NewsItem[] }>('/api/admin/news')).data, [])

  useEffect(() => {
    const urls = previewUrls.current
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [])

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
    const files = Array.from(input.files ?? [])
    input.value = ''
    if (files.length === 0) return
    if (files.length + photoCount > maxPhotos || files.length + blocks.length > maxBlocks) {
      setBlockError('La noticia admite hasta 5 fotos y 50 bloques. Seleccioná menos archivos o quitá un bloque.')
      return
    }
    if (files.some((file) => file.size > 5 * 1024 * 1024)) {
      setBlockError('Cada foto debe pesar 5 MB o menos. Seleccioná archivos más livianos.')
      return
    }
    const added = files.map((file): PhotoBlock => {
      const previewUrl = URL.createObjectURL(file)
      previewUrls.current.add(previewUrl)
      return { key: `new-${++nextKey.current}`, type: 'photo', file, previewUrl, caption: '', alt: '' }
    })
    setBlocks([...blocks, ...added])
    if (cover === null) setCover(added[0].key)
    setBlockError('')
    setBlockStatus(`Se agregaron ${added.length} ${added.length === 1 ? 'foto' : 'fotos'}.`)
  }

  function replaceBlock(block: EditorBlock) {
    setBlocks(blocks.map((item) => item.key === block.key ? block : item))
  }

  function moveBlock(index: number, direction: -1 | 1) {
    const target = index + direction
    const next = [...blocks]
    ;[next[index], next[target]] = [next[target], next[index]]
    setBlocks(next)
    setBlockStatus(`Bloque ${index + 1} movido a la posición ${target + 1}.`)
    if (target + direction < 0 || target + direction >= next.length) {
      requestAnimationFrame(() => document.getElementById(`${next[target].key}-${-direction}`)?.focus())
    }
  }

  function removeBlock(index: number) {
    const removed = blocks[index]
    if (removed.type === 'photo' && removed.previewUrl) {
      URL.revokeObjectURL(removed.previewUrl)
      previewUrls.current.delete(removed.previewUrl)
    }
    const remaining = blocks.filter((block) => block.key !== removed.key)
    setBlocks(remaining)
    if (cover === removed.key) setCover(remaining.find((block) => block.type === 'photo')?.key ?? null)
    setBlockError('')
    setBlockStatus(`Se quitó el bloque ${index + 1}.`)
    requestAnimationFrame(() => {
      const next = remaining[Math.min(index, remaining.length - 1)]
      document.getElementById(next ? `${next.key}-remove` : 'news-add-text')?.focus()
    })
  }

  function rememberItem(item: NewsItem) {
    setEditing(item)
    setItems((current) => [item, ...current.filter(({ id }) => id !== item.id)])
  }

  async function discardRemovedUploads(item: NewsItem, keep: Set<string>) {
    for (const [key, id] of staged.current) {
      if (keep.has(key)) continue
      try {
        await api(`${adminNewsPhotoUrl(item.id, id)}?pending=1`, { method: 'DELETE' })
      } catch (reason) {
        if (!(reason instanceof ApiError) || reason.status !== 404) throw reason
      }
      staged.current.delete(key)
    }
  }

  async function saveNews(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const metadata = { title: form.get('title'), summary: form.get('summary') }
    const text = blocks.filter((block) => block.type === 'text').map((block) => block.text.trim())
    const body = text.join('\n\n')
    if (!text.length || text.some((value) => !value) || Array.from(body).length > 50000) {
      setBlockError('Incluí al menos un bloque de texto, completá o quitá los que estén vacíos y no superes los 50.000 caracteres en total.')
      event.currentTarget.dispatchEvent(new CustomEvent('api-validation-errors', { detail: { body: [] } }))
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    setBlockError('')

    let uploading: string | null = null
    try {
      let item = editing
      const newTextOnly = !item && photoCount === 0
      if (!item) {
        const layout = newTextOnly ? {
          composition: { version: 1, blocks: text.map((value) => ({ type: 'text', text: value })) },
          cover_photo_id: null,
          edit_token: null,
        } : {}
        item = (await api<{ data: NewsItem }>('/api/admin/news', {
          method: 'POST', body: JSON.stringify({ ...metadata, body, ...layout }),
        })).data
        if (!newTextOnly) rememberItem(item)
      }

      if (!newTextOnly) {
        await discardRemovedUploads(item, new Set(blocks.map(({ key }) => key)))
        const ordered = []
        const selected = new Set<string>()
        let coverPhotoId: string | null = null
        for (const block of blocks) {
          if (block.type === 'text') {
            ordered.push({ type: 'text', text: block.text })
            continue
          }
          let id = block.photoId
          if (block.file) {
            uploading = block.file.name
            const upload = new FormData()
            upload.set('photo', block.file)
            upload.set('pending', '1')
            const { data, pending } = await api<{ data: NewsPhoto; pending: boolean }>(`/api/admin/news/${item.id}/photos`, { method: 'POST', body: upload })
            id = data.id
            if (pending) staged.current.set(block.key, id)
            uploading = null
          }
          if (!id || selected.has(id)) throw new Error('La misma foto aparece en más de un bloque. Quitá una de las copias y volvé a guardar.')
          selected.add(id)
          ordered.push({ type: 'photo', photo_id: id, caption: block.caption, alt_text: block.alt })
          if (block.key === cover) coverPhotoId = id
        }

        await api(`/api/admin/news/${item.id}`, {
          method: 'PUT',
          body: JSON.stringify({ ...metadata, composition: { version: 1, blocks: ordered }, cover_photo_id: coverPhotoId, edit_token: item.edit_token ?? null }),
        })
      }
      setNotice(item.status === 'published' ? 'Los cambios de la noticia se guardaron.' : 'La noticia se guardó como borrador.')
      resetEditor(null)
      setEditorOpen(false)
      await reloadNews()
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'No se pudo completar la solicitud.'
      setError(uploading ? `No se pudo adjuntar «${uploading}»: ${message}` : message)
    } finally {
      setSaving(false)
    }
  }

  function resetEditor(item: NewsItem | null) {
    previewUrls.current.forEach((url) => URL.revokeObjectURL(url))
    previewUrls.current.clear()
    let initial: EditorBlock[] = [emptyBlock]
    if (item) {
      initial = newsBlocks(item).map((block, index) => block.type === 'text'
        ? { ...block, key: `stored-text-${index}` }
        : { type: 'photo', key: block.photo_id, photoId: block.photo_id, caption: block.caption ?? '', alt: item.photos?.find(({ id }) => id === block.photo_id)?.alt_text ?? '' })
    }
    setEditing(item)
    setBlocks(initial)
    setCover(item?.cover_photo_id ?? initial.find((block) => block.type === 'photo')?.key ?? null)
    setBlockError('')
    setBlockStatus('')
    staged.current.clear()
    setFormGeneration((value) => value + 1)
  }

  function openEditor(item: NewsItem) {
    if (editing?.id !== item.id) resetEditor(item)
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
      if (editing?.id === item.id) setEditing({ ...editing, status: 'published' })
      setNotice('La noticia ya está publicada en el portal.')
      await reloadNews()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo publicar la noticia.')
    } finally {
      setSaving(false)
    }
  }

  return <section className="news-admin" id="noticias" aria-labelledby="news-admin-title">
    <div className="page-heading"><div><h1 id="news-admin-title">Noticias</h1><p className="muted">Redactá y publicá noticias visibles para quienes visitan el portal.</p></div><span className="count" aria-live="polite">{items.length} {items.length === 1 ? 'noticia' : 'noticias'}</span></div>
    {!editorOpen && error && <p className="alert" role="alert">{error}</p>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {!editorOpen && <div className="creation-toolbar"><p>La publicación se hace desde el listado cuando la noticia esté lista.</p><div className="news-block-actions">
      <button type="button" className="primary-button" onClick={() => setEditorOpen(true)}>Crear o continuar noticia</button>
      {editing && <button type="button" className="text-button" onClick={() => { resetEditor(null); void reloadNews() }}>Descartar cambios y actualizar listado</button>}
    </div></div>}
    <div className="news-admin-grid">
      <GuidedForm className="news-form" onSubmit={saveNews} key={formGeneration} active={editorOpen} onCancel={() => setEditorOpen(false)} busy={saving} steps={editorSteps}>
        <div className="news-form-heading"><h2>{editing ? 'Editar noticia' : 'Nueva noticia'}</h2></div>
        {error && <p className="alert" role="alert">{error}</p>}
        <label>Título<input id="news-title" name="title" required maxLength={180} defaultValue={editing?.title} readOnly={saving} /></label>
        <label>Resumen<textarea id="news-summary" name="summary" required maxLength={300} rows={3} defaultValue={editing?.summary} readOnly={saving} /></label>
        <section className="news-photo-fields" aria-labelledby="news-block-heading">
          <h4 id="news-block-heading">Bloques de la noticia</h4>
          <p className="muted" id="news-photo-help">Hasta 5 fotos fijas en JPEG, PNG o WebP, de hasta 5 MB y 24 megapíxeles cada una.</p>
          <div className="news-block-tools">
            <button id="news-add-text" type="button" className="secondary-button" disabled={saving || blocks.length >= maxBlocks} onClick={() => {
              const key = `new-${++nextKey.current}`
              setBlocks([...blocks, { key, type: 'text', text: '' }])
              requestAnimationFrame(() => document.getElementById(`${key}-text`)?.focus())
            }}>Agregar texto</button>
            <label><span>Adjuntar fotos <span className="muted">({photoCount} de 5)</span></span>
              <input id="news-photos" name="photo" type="file" multiple accept=".jpeg,.jpg,.png,.webp,image/jpeg,image/png,image/webp" aria-describedby="news-photo-help" disabled={saving || photoCount >= maxPhotos || blocks.length >= maxBlocks} onChange={selectPhotos} />
            </label>
          </div>
          <p className="field-hint" role="status">{blockStatus}</p>
          {blockError && <p className="alert" role="alert">{blockError}</p>}
          <ol className="news-photo-list" aria-label="Bloques en orden">{blocks.map((block, index) => {
            const label = `${index + 1}. ${block.type === 'text' ? 'Texto' : 'Foto'}`
            return <li key={block.key}>
              <div className="news-photo-row">
                <strong>{label}</strong>
                <div className="news-block-actions">
                  <button id={`${block.key}--1`} type="button" className="text-button" aria-label={`Subir bloque ${index + 1}`} disabled={saving || index === 0} onClick={() => moveBlock(index, -1)}>Subir</button>
                  <button id={`${block.key}-1`} type="button" className="text-button" aria-label={`Bajar bloque ${index + 1}`} disabled={saving || index === blocks.length - 1} onClick={() => moveBlock(index, 1)}>Bajar</button>
                  <button id={`${block.key}-remove`} type="button" className="text-button" aria-label={`Quitar bloque ${index + 1}`} disabled={saving} onClick={() => removeBlock(index)}>Quitar</button>
                </div>
              </div>
              {block.type === 'text' ? <label>Contenido del bloque {index + 1}
                <textarea id={`${block.key}-text`} name="body" required maxLength={50000} rows={5} value={block.text} readOnly={saving} onChange={(event) => replaceBlock({ ...block, text: event.target.value })} />
              </label> : <>
                <PhotoPreview block={block} newsId={editing?.id} />
                {block.file && <small>{block.file.name}</small>}
                <div className="news-photo-metadata">
                  <label>Pie de foto (opcional)<input name="caption" maxLength={500} value={block.caption} readOnly={saving} onChange={(event) => replaceBlock({ ...block, caption: event.target.value })} /></label>
                  <label>Texto alternativo (opcional)<input name="alt_text" maxLength={200} value={block.alt} readOnly={saving} onChange={(event) => replaceBlock({ ...block, alt: event.target.value })} /></label>
                </div>
                <label className="news-cover-choice"><input type="radio" name="news-cover" checked={cover === block.key} disabled={saving} onChange={() => setCover(block.key)} /> Usar como portada</label>
              </>}
            </li>
          })}</ol>
          <div className="news-cover-preview">
            <h4>Vista previa de portada</h4>
            {coverBlock ? <PhotoPreview block={coverBlock} newsId={editing?.id} cover /> : <p className="muted">Sin fotos, el listado mostrará solo el texto.</p>}
          </div>
        </section>
        <p className="field-hint">{editing?.status === 'published' ? 'El portal conserva la versión publicada hasta que termines de guardar.' : 'Guardá como borrador y publicá desde el listado.'}</p>
        <button className="primary-button" type="submit" disabled={saving} aria-busy={saving}>{saving ? 'Guardando…' : editing?.status === 'published' ? 'Guardar cambios' : 'Guardar borrador'}</button>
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
