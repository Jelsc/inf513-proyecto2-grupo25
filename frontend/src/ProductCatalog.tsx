import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './api'
import { Pagination } from './Pagination'
import type { CatalogIdentity, CatalogProduct, StaffIdentity } from './catalog-types'
import { ProductEditorialPanel, ProductReviewQueue } from './ProductEditorial'
import { CatalogDialog } from './CatalogDialog'
import { PublicationLifecycle } from './PublicationLifecycle'
import { ProductReviewActions } from './ProductReviewActions'
import { GuidedForm } from './GuidedForm'
import { ProductCreationStages } from './ProductCreationStages'
import { CompactReviewForm } from './CompactReviewForm'
import { currentRepositoryYear } from './repository-dates'

type TaxonomyKind = 'product-types' | 'research-lines' | 'subject-areas'
type TaxonomyItem = { id: number; name: string; group?: 'research' | 'extension' | 'academic'; is_active: boolean }
type TaxonomyLists = { product_types: TaxonomyItem[]; research_lines: TaxonomyItem[]; subject_areas: TaxonomyItem[] }
type CatalogMeta = { current_page: number; last_page: number; per_page: number; total: number }
type TaxonomyEdit = { kind: TaxonomyKind; item: TaxonomyItem }

const taxonomyKinds: { key: TaxonomyKind; listKey: keyof TaxonomyLists; label: string }[] = [
  { key: 'product-types', listKey: 'product_types', label: 'Tipos de producto' },
  { key: 'research-lines', listKey: 'research_lines', label: 'Líneas de investigación' },
  { key: 'subject-areas', listKey: 'subject_areas', label: 'Áreas temáticas' },
]

const groupLabel: Record<NonNullable<TaxonomyItem['group']>, string> = {
  research: 'Investigación',
  extension: 'Extensión',
  academic: 'Producción académica',
}

const emptyTaxonomies: TaxonomyLists = { product_types: [], research_lines: [], subject_areas: [] }
const statusLabel: Record<CatalogProduct['status'], string> = {
  draft: 'Borrador',
  in_review: 'En revisión',
  observed: 'Con observaciones',
  rejected: 'Rechazado',
  approved: 'Aprobado',
  published: 'Publicado',
  withdrawn: 'Retirado',
}

function CatalogProductActions({ product, identity, onEdit, onChanged }: {
  product: CatalogProduct; identity: CatalogIdentity; onEdit: () => void; onChanged: (updated?: CatalogProduct) => void
}) {
  const [dialog, setDialog] = useState<'files' | 'publication' | null>(null)
  const [busy, setBusy] = useState(false)
  const canManage = identity.role === 'administrator' || product.owner_id === identity.id
  const closeDialog = () => setDialog(null)

  return <div className="catalog-product-actions">
    {canManage && ['draft', 'observed'].includes(product.status) && <button className="text-button" type="button" onClick={onEdit}>Editar</button>}
    <button className="text-button" type="button" aria-haspopup="dialog" onClick={() => setDialog('files')}>Archivos e historial</button>
    <ProductReviewActions product={product} identity={identity} compact onChanged={onChanged} />
    {canManage && <button className="text-button" type="button" aria-haspopup="dialog" onClick={() => setDialog('publication')}>Publicación y versiones</button>}
    {dialog === 'files' && <CatalogDialog title="Archivos e historial" description={`${product.code} · ${product.title}`} dismissLabel="Cerrar" busy={busy} onClose={closeDialog}>
      <ProductEditorialPanel product={product} identity={identity} mode="files-history" onChanged={onChanged} onBusyChange={setBusy} />
    </CatalogDialog>}
    {dialog === 'publication' && <CatalogDialog title="Publicación y versiones" description={`${product.code} · ${product.title}`} dismissLabel="Cerrar" busy={busy} onClose={closeDialog}>
      <PublicationLifecycle product={product} identity={identity} onChanged={onChanged} onBusyChange={setBusy} />
    </CatalogDialog>}
  </div>
}

export function ProductCatalog({ identity, reviewOnly = false, initialCreate = false }: { identity: CatalogIdentity | StaffIdentity; reviewOnly?: boolean; initialCreate?: boolean }) {
  const administrator = identity.role === 'administrator'
  const classificationOnly = identity.role === 'administrative_staff'
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [taxonomies, setTaxonomies] = useState<TaxonomyLists>(emptyTaxonomies)
  const [meta, setMeta] = useState<CatalogMeta>({ current_page: 1, last_page: 1, per_page: 12, total: 0 })
  const [editing, setEditing] = useState<CatalogProduct | null>(null)
  const [editingTaxonomy, setEditingTaxonomy] = useState<TaxonomyEdit | null>(null)
  const [taxonomyKind, setTaxonomyKind] = useState<TaxonomyKind>('product-types')
  const [queryDraft, setQueryDraft] = useState('')
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [pageRequest, setPageRequest] = useState({ page: 1 })
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [taxonomyLoading, setTaxonomyLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [creating, setCreating] = useState(initialCreate)
  const [savedProduct, setSavedProduct] = useState<CatalogProduct | null>(null)
  const [formGeneration, setFormGeneration] = useState(0)
  const [reviewEntries, setReviewEntries] = useState<{ label: string; value: string }[]>([])
  function openProduct(product?: CatalogProduct) {
    if (product) { setEditing(product); setSavedProduct(null) }
    setCreating(true)
  }
  function refreshProducts(updated?: CatalogProduct) {
    if (updated) {
      setProducts((current) => current.map((item) => item.id === updated.id ? updated : item))
      setSavedProduct((current) => current?.id === updated.id ? updated : current)
    }
    setRefresh((value) => value + 1)
  }

  function reloadSaved(updated?: CatalogProduct) {
    refreshProducts(updated)
    if (!updated && savedProduct) {
      void api<{ data: CatalogProduct }>(`/api/catalog/products/${savedProduct.id}`)
        .then(({ data }) => setSavedProduct((current) => current?.id === data.id && current.status === savedProduct.status ? data : current))
        .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el borrador.'))
    }
  }

  useEffect(() => {
    if (classificationOnly) return
    let current = true
    const params = new URLSearchParams({ page: String(pageRequest.page), per_page: '12' })
    if (search) params.set('search', search)
    if (typeFilter) params.set('product_type_id', typeFilter)

    void api<{ data: CatalogProduct[]; meta: CatalogMeta }>(`/api/catalog/products?${params.toString()}`)
      .then((result) => {
        if (current) {
          setProducts(result.data)
          setMeta(result.meta)
          setError('')
        }
      })
      .catch((reason: unknown) => {
        if (current) setError(reason instanceof Error ? reason.message : 'No se pudo cargar el catálogo.')
      })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [classificationOnly, identity.role, pageRequest, refresh, search, typeFilter])

  const loadTaxonomies = useCallback(async () => {
    if (!administrator && !classificationOnly) return (await api<{ data: TaxonomyLists }>('/api/catalog/taxonomies')).data
    const [productTypes, researchLines, subjectAreas] = await Promise.all(
      taxonomyKinds.map(async ({ key }) => (await api<{ data: TaxonomyItem[] }>(`/api/admin/catalog/taxonomies/${key}`)).data),
    )
    return { product_types: productTypes, research_lines: researchLines, subject_areas: subjectAreas }
  }, [administrator, classificationOnly])

  useEffect(() => {
    let current = true
    void loadTaxonomies()
      .then((result) => { if (current) setTaxonomies(result) })
      .catch((reason: unknown) => { if (current) setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las clasificaciones.') })
      .finally(() => { if (current) setTaxonomyLoading(false) })
    return () => { current = false }
  }, [loadTaxonomies, refresh])

  async function reloadTaxonomies() {
    try {
      setTaxonomies(await loadTaxonomies())
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las clasificaciones.')
    }
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    const form = new FormData(event.currentTarget)
    const payload = {
      product_type_id: Number(form.get('product_type_id')),
      research_line_id: Number(form.get('research_line_id')),
      subject_area_id: Number(form.get('subject_area_id')),
      title: form.get('title'),
      authors: String(form.get('authors') ?? '').split(/\r?\n/).map((name) => name.trim()).filter(Boolean),
      career_unit: form.get('career_unit'),
      production_year: Number(form.get('production_year')),
      summary: form.get('summary'),
      keywords: String(form.get('keywords') ?? '').split(',').map((word) => word.trim()).filter(Boolean),
    }

    try {
      const target = savedProduct ?? editing
      const result = await api<{ data: CatalogProduct }>(`/api/catalog/products${target ? `/${target.id}` : ''}`, {
        method: target ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      })
      setNotice(editing ? `Se guardaron los cambios de ${result.data.code}.` : `Producto guardado como borrador con código ${result.data.code}.`)
      setSavedProduct(result.data)
      setRefresh((value) => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el producto académico.')
    } finally {
      setSaving(false)
    }
  }

  async function saveTaxonomy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    const form = new FormData(event.currentTarget)
    const payload: Record<string, unknown> = { name: form.get('name') }
    if (taxonomyKind === 'product-types') payload.group = form.get('group')
    try {
      await api(`/api/admin/catalog/taxonomies/${taxonomyKind}${editingTaxonomy ? `/${editingTaxonomy.item.id}` : ''}`, {
        method: editingTaxonomy ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      })
      setNotice(editingTaxonomy ? 'Se actualizaron los datos de la clasificación.' : 'La clasificación quedó disponible.')
      setEditingTaxonomy(null)
      await reloadTaxonomies()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar la clasificación.')
    } finally {
      setSaving(false)
    }
  }

  async function toggleTaxonomy(kind: TaxonomyKind, item: TaxonomyItem) {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await api(`/api/admin/catalog/taxonomies/${kind}/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !item.is_active }),
      })
      setNotice(item.is_active ? 'La clasificación quedó deshabilitada. Los registros existentes la conservan.' : 'La clasificación quedó habilitada.')
      await reloadTaxonomies()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cambiar el estado de la clasificación.')
    } finally {
      setSaving(false)
    }
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setPageRequest({ page: 1 })
    setSearch(queryDraft.trim())
  }

  const authorsValue = editing ? [...editing.authors].sort((a, b) => a.position - b.position).map((author) => author.name).join('\n') : ''
  const keywordsValue = editing?.keywords.join(', ') ?? ''
  const needsResearchLine = !taxonomyLoading && taxonomies.research_lines.length === 0
  const needsSubjectArea = !taxonomyLoading && taxonomies.subject_areas.length === 0

  return <section className="catalog-workspace" aria-labelledby="catalog-heading">
    <div className="page-heading"><div>{!classificationOnly && <p className="eyebrow">Producción académica / Catálogo</p>}<h1 id="catalog-heading">Catálogo académico</h1><p className="muted">{classificationOnly ? 'Administrá los tipos de producto, las líneas de investigación y las áreas temáticas.' : 'Registrá productos y sus datos de clasificación.'}</p></div>{!classificationOnly && <span className="count" aria-live="polite">{meta.total} {meta.total === 1 ? 'registro' : 'registros'}</span>}</div>
    {error && <p className="alert" role="alert">{error}</p>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {administrator && !reviewOnly && !creating && <ProductReviewQueue identity={identity} onChanged={() => setRefresh((value) => value + 1)} />}

    {reviewOnly && !classificationOnly && <ProductReviewQueue identity={identity} onChanged={() => setRefresh((value) => value + 1)} />}
    {!reviewOnly && !classificationOnly && <div className="catalog-grid">
      {!creating && <div className="creation-toolbar"><p>Abra un registro para crear o continuar su trabajo.</p><button className="primary-button" type="button" onClick={() => openProduct()}>{savedProduct || editing ? 'Continuar registro' : 'Crear o continuar producto'}</button>{(savedProduct || editing) && <button className="secondary-button" type="button" onClick={() => { setEditing(null); setSavedProduct(null); setFormGeneration((value) => value + 1); setCreating(true) }}>Crear otro producto</button>}</div>}
      <GuidedForm className="product-form" onSubmit={saveProduct} key={`${editing?.id ?? 'new'}-${formGeneration}`} active={creating && !savedProduct} busy={saving || taxonomyLoading} review={false} onCancel={() => setCreating(false)} onReview={setReviewEntries} progressTitles={['Metadatos', 'Autores', 'Documentos', 'Revisar y enviar']} steps={[
        { title: 'Metadatos', fields: ['title', 'product_type_id', 'research_line_id', 'subject_area_id', 'production_year', 'summary', 'keywords'], help: 'Describa y clasifique el producto. Todos los campos obligatorios mantienen las reglas del catálogo.' },
        { title: 'Autores', fields: ['authors', 'career_unit'], help: 'Conserve el orden de autoría. Para adjuntar documentos primero debe guardarse un borrador real con identificador.' },
      ]}>
        <div className="product-form-heading"><h2>{editing ? 'Editar producto' : 'Nuevo producto'}</h2></div>
        {editing && <p className="product-code">Código único <strong>{editing.code}</strong></p>}
        {(needsResearchLine || needsSubjectArea) && <p className="catalog-guidance" role="status">{administrator ? 'Agregá una línea de investigación y un área temática en Clasificaciones para habilitar el registro.' : 'Las clasificaciones necesarias todavía no están configuradas. Contactá a administración para poder registrar productos.'}</p>}
        <label htmlFor="product-title">Título<input id="product-title" name="title" required maxLength={255} defaultValue={editing?.title} /></label>
        <label htmlFor="product-type">Tipo de producto<select id="product-type" name="product_type_id" required defaultValue={editing?.product_type.id ?? ''} disabled={taxonomyLoading}><option value="" disabled>Seleccioná un tipo</option>{(['research', 'extension', 'academic'] as const).map((group) => <optgroup label={groupLabel[group]} key={group}>{taxonomies.product_types.filter((type) => type.group === group).map((type) => <option key={type.id} value={type.id} disabled={!type.is_active && type.id !== editing?.product_type.id}>{type.name}{type.is_active ? '' : ' (deshabilitado)'}</option>)}</optgroup>)}</select></label>
         <label htmlFor="product-authors">Autoría<textarea id="product-authors" name="authors" required rows={3} data-max-items={20} data-item-max-length={200} defaultValue={authorsValue} placeholder="Una persona por línea" /></label>
        <p className="field-hint">Ingresá un nombre por línea; el orden se conserva.</p>
        <label htmlFor="product-line">Línea de investigación<select id="product-line" name="research_line_id" required defaultValue={editing?.research_line.id ?? ''} disabled={taxonomyLoading}><option value="" disabled>Seleccioná una línea</option>{taxonomies.research_lines.map((item) => <option key={item.id} value={item.id} disabled={!item.is_active && item.id !== editing?.research_line.id}>{item.name}{item.is_active ? '' : ' (deshabilitada)'}</option>)}</select></label>
        <label htmlFor="product-area">Área temática<select id="product-area" name="subject_area_id" required defaultValue={editing?.subject_area.id ?? ''} disabled={taxonomyLoading}><option value="" disabled>Seleccioná un área</option>{taxonomies.subject_areas.map((item) => <option key={item.id} value={item.id} disabled={!item.is_active && item.id !== editing?.subject_area.id}>{item.name}{item.is_active ? '' : ' (deshabilitada)'}</option>)}</select></label>
        <label htmlFor="product-career">Carrera o unidad<input id="product-career" name="career_unit" required maxLength={200} defaultValue={editing?.career_unit} /></label>
        <label htmlFor="product-year">Año de producción<input id="product-year" name="production_year" type="number" min="1900" max={currentRepositoryYear()} required defaultValue={editing?.production_year} /></label>
        <label htmlFor="product-summary">Resumen<textarea id="product-summary" name="summary" required maxLength={5000} rows={5} defaultValue={editing?.summary} /></label>
         <label htmlFor="product-keywords">Palabras clave<input id="product-keywords" name="keywords" required data-max-items={30} data-item-max-length={80} data-item-separator="comma" defaultValue={keywordsValue} placeholder="Separadas por comas" /></label>
        <p className="field-hint">Guardar conserva un borrador. Autorizar, enviar a revisión y publicar son acciones separadas.</p>
        <button className="primary-button" type="submit" disabled={saving || taxonomyLoading} aria-busy={saving}>{saving ? 'Guardando…' : 'Guardar borrador y continuar a documentos'}</button>
      </GuidedForm>
      {creating && savedProduct && <ProductCreationStages product={savedProduct} identity={identity} entries={reviewEntries} onChanged={reloadSaved} onBack={() => { setEditing(savedProduct); setSavedProduct(null) }} onClose={() => setCreating(false)} />}

      <section className="catalog-list" aria-labelledby="catalog-list-heading" hidden={creating}>
        <div className="catalog-list-heading"><div><h2 id="catalog-list-heading">Productos registrados</h2><p className="muted">{administrator ? 'Administrás todos los registros.' : 'Solo vos podés editar los productos que registraste.'}</p></div></div>
        <form className="catalog-filters" role="search" onSubmit={submitSearch}>
          <label htmlFor="catalog-search">Buscar por título, código o autor<input id="catalog-search" type="search" value={queryDraft} onChange={(event) => setQueryDraft(event.target.value)} /></label>
          <label htmlFor="catalog-type-filter">Tipo<select id="catalog-type-filter" value={typeFilter} onChange={(event) => { setLoading(true); setPageRequest({ page: 1 }); setTypeFilter(event.target.value) }}><option value="">Todos los tipos</option>{taxonomies.product_types.filter((item) => item.is_active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <button className="secondary-button" type="submit">Buscar</button>
        </form>
        {loading ? <p className="catalog-state" role="status" aria-busy="true">Cargando productos…</p> : products.length === 0 ? <p className="catalog-state" role="status">{search || typeFilter ? 'No hay productos que coincidan con la búsqueda.' : 'Todavía no hay productos registrados.'}</p> :
          <ul className="catalog-products">{products.map((product) => <li className="catalog-product" key={product.id}>
            <div className="catalog-product-copy"><div className="catalog-product-meta"><span className="catalog-code">{product.code}</span><span className={`catalog-status ${product.status}`}>{statusLabel[product.status]}</span></div><h3>{product.title}</h3><p className="catalog-authors">{product.authors.map((author) => author.name).join(' · ')}</p><p className="catalog-detail">{product.product_type.name} · {product.production_year} · {product.career_unit}</p><p className="catalog-summary">{product.summary}</p><p className="catalog-file-count">{product.active_files_count} {product.active_files_count === 1 ? 'archivo' : 'archivos'}</p></div>
            <CatalogProductActions product={product} identity={identity} onEdit={() => openProduct(product)} onChanged={refreshProducts} />
          </li>)}</ul>
        }
        {products.length > 0 && <Pagination className="catalog-pagination" label="Páginas de productos" page={meta.current_page} lastPage={meta.last_page} busy={loading} onPageChange={(page) => { setLoading(true); setPageRequest({ page }) }} />}
      </section>
    </div>}

    {!reviewOnly && (classificationOnly || (administrator && !creating)) && <section className="taxonomy-panel" aria-labelledby="taxonomy-heading">
      <div className="taxonomy-heading"><div>{!classificationOnly && <p className="eyebrow">Administración</p>}<h2 id="taxonomy-heading">Clasificaciones</h2><p className="muted">Deshabilitar una clasificación la quita de las opciones nuevas y conserva los registros que ya la usan.</p></div></div>
      <div className="taxonomy-grid">
        <CompactReviewForm className="taxonomy-form" onSubmit={saveTaxonomy} key={`${taxonomyKind}-${editingTaxonomy?.item.id ?? 'new'}`} title="Datos de la clasificación" help="Elija la clasificación y revise el nombre. Deshabilitar conserva los registros que ya la utilizan.">
          <label htmlFor="taxonomy-kind">Clasificación<select id="taxonomy-kind" value={taxonomyKind} onChange={(event) => { setTaxonomyKind(event.target.value as TaxonomyKind); setEditingTaxonomy(null) }}>{taxonomyKinds.map((kind) => <option key={kind.key} value={kind.key}>{kind.label}</option>)}</select></label>
          <label htmlFor="taxonomy-name">Nombre<input id="taxonomy-name" name="name" required maxLength={160} defaultValue={editingTaxonomy?.item.name} /></label>
          {taxonomyKind === 'product-types' && <label htmlFor="taxonomy-group">Grupo<select id="taxonomy-group" name="group" defaultValue={editingTaxonomy?.item.group ?? 'research'} required><option value="research">Investigación</option><option value="extension">Extensión</option><option value="academic">Producción académica</option></select></label>}
          <div className="taxonomy-form-actions"><button className="primary-button" type="submit" disabled={saving}>{saving ? 'Guardando…' : editingTaxonomy ? 'Guardar cambios' : 'Agregar clasificación'}</button>{editingTaxonomy && <button className="text-button" type="button" onClick={() => setEditingTaxonomy(null)}>Cancelar</button>}</div>
        </CompactReviewForm>
        <div className="taxonomy-lists" aria-live="polite">
          {taxonomyKinds.map((kind) => <section className="taxonomy-list" key={kind.key} aria-labelledby={`taxonomy-${kind.key}`}>
            <h3 id={`taxonomy-${kind.key}`}>{kind.label}</h3>
            {taxonomyLoading ? <p className="catalog-state">Cargando clasificaciones…</p> : taxonomies[kind.listKey].length === 0 ? <p className="catalog-state">No hay clasificaciones registradas.</p> : <ul>{taxonomies[kind.listKey].map((item) => <li key={item.id}><span><strong>{item.name}</strong><small>{item.is_active ? 'Activa' : 'Deshabilitada'}{item.group ? ` · ${groupLabel[item.group]}` : ''}</small></span><div><button className="text-button" type="button" onClick={() => { setTaxonomyKind(kind.key); setEditingTaxonomy({ kind: kind.key, item }) }}>Editar</button><button className="text-button" type="button" disabled={saving} onClick={() => void toggleTaxonomy(kind.key, item)}>{item.is_active ? 'Deshabilitar' : 'Habilitar'}</button></div></li>)}</ul>}
          </section>)}
        </div>
      </div>
    </section>}
  </section>
}
