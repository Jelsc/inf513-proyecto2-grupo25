import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './api'
import { Pagination } from './Pagination'
import { GuidedForm } from './GuidedForm'
import { CompactReviewForm } from './CompactReviewForm'
import { formatCalendarDate } from './repository-dates'
import { ProductOriginEditor } from './ProductOrigin'
import { ExtensionProductPicker } from './ExtensionProductPicker'

function formatPeriod(start: string | null, end: string | null) {
  return `${start ? formatCalendarDate(start) : 'Sin fecha de inicio'} — ${end ? formatCalendarDate(end) : 'En curso'}`
}

type ModuleIdentity = { id: number; role: 'administrator' | 'administrative_staff' | 'teacher' | 'student' }
type ResearchLine = { id: number; name: string; is_active: boolean }
type ExtensionType = { id: number; name: string; is_active: boolean }
type Researcher = { id: number; name: string; career_unit: string | null; position: number }
type ProjectProduct = { id: number; code: string; title: string }
type ResearchProject = {
  id: number
  owner_id: number
  research_line: ResearchLine
  title: string
  researchers: Researcher[]
  products: ProjectProduct[]
  start_date: string | null
  end_date: string | null
  summary: string
  status: 'draft'
}
type ExtensionParticipant = { id: number; name: string; position: number }
type ExtensionRecord = {
  id: number
  owner_id: number
  type: ExtensionType
  title: string
  organization_name: string | null
  participants: ExtensionParticipant[]
  products: ProjectProduct[]
  start_date: string | null
  end_date: string | null
  summary: string
  status: 'draft'
}
type CatalogProduct = { id: number; code: string; title: string }
type PageMeta = { current_page: number; last_page: number; total: number }
type ModuleKind = 'research' | 'extension'

export function ResearchExtensionModules({ identity, detailRoute, initialModule = 'research' }: { identity: ModuleIdentity; detailRoute?: string; initialModule?: ModuleKind }) {
  const administrator = identity.role === 'administrator'
  const classificationOnly = identity.role === 'administrative_staff'
  const [module, setModule] = useState<ModuleKind>(initialModule)
  const [projects, setProjects] = useState<ResearchProject[]>([])
  const [activities, setActivities] = useState<ExtensionRecord[]>([])
  const [researchLines, setResearchLines] = useState<ResearchLine[]>([])
  const [extensionTypes, setExtensionTypes] = useState<ExtensionType[]>([])
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [projectMeta, setProjectMeta] = useState<PageMeta>({ current_page: 1, last_page: 1, total: 0 })
  const [activityMeta, setActivityMeta] = useState<PageMeta>({ current_page: 1, last_page: 1, total: 0 })
  const [projectPageRequest, setProjectPageRequest] = useState({ page: 1 })
  const [activityPageRequest, setActivityPageRequest] = useState({ page: 1 })
  const [editingProject, setEditingProject] = useState<ResearchProject | null>(null)
  const [editingActivity, setEditingActivity] = useState<ExtensionRecord | null>(null)
  const [editingType, setEditingType] = useState<ExtensionType | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [projectLoading, setProjectLoading] = useState(true)
  const [activityLoading, setActivityLoading] = useState(true)
  const [lookupLoading, setLookupLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editorOpen, setEditorOpen] = useState(false)
  const [formGeneration, setFormGeneration] = useState(0)
  const [detail, setDetail] = useState<ResearchProject | ExtensionRecord | null>(null)
  const [detailLoading, setDetailLoading] = useState(Boolean(detailRoute))
  const [detailError, setDetailError] = useState('')

  useEffect(() => {
    if (!detailRoute || classificationOnly) return
    const research = detailRoute.startsWith('/research/projects/')
    const id = detailRoute.split('/').pop()
    const controller = new AbortController()
    void api<{ data: ResearchProject | ExtensionRecord }>(`/api/${research ? 'research/projects' : 'extension/records'}/${encodeURIComponent(id ?? '')}`, { signal: controller.signal })
        .then((result) => { if (!controller.signal.aborted) setDetail(result.data) })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setDetailError(reason instanceof Error ? reason.message : 'No se pudo cargar el registro.') })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(false) })
    return () => controller.abort()
  }, [classificationOnly, detailRoute])

  useEffect(() => {
    if (classificationOnly) return
    let current = true
    const params = new URLSearchParams({ page: String(projectPageRequest.page), per_page: '10' })
    void api<{ data: ResearchProject[]; meta: PageMeta }>(`/api/research/projects?${params}`)
      .then((result) => {
        if (current) {
          setProjects(result.data)
          setProjectMeta(result.meta)
          setError('')
        }
      })
      .catch((reason: unknown) => { if (current) setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los proyectos de investigación.') })
      .finally(() => { if (current) setProjectLoading(false) })
    return () => { current = false }
  }, [classificationOnly, identity.role, projectPageRequest, refresh])

  useEffect(() => {
    if (classificationOnly) return
    let current = true
    const params = new URLSearchParams({ page: String(activityPageRequest.page), per_page: '10' })
    void api<{ data: ExtensionRecord[]; meta: PageMeta }>(`/api/extension/records?${params}`)
      .then((result) => {
        if (current) {
          setActivities(result.data)
          setActivityMeta(result.meta)
          setError('')
        }
      })
      .catch((reason: unknown) => { if (current) setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los registros de extensión y vinculación.') })
      .finally(() => { if (current) setActivityLoading(false) })
    return () => { current = false }
  }, [activityPageRequest, classificationOnly, identity.role, refresh])

  const loadLookups = useCallback(async () => {
    if (classificationOnly) {
      const result = await api<{ data: ExtensionType[] }>('/api/admin/extension/types')
      return { lines: [], types: result.data, products: [] }
    }
    const [catalog, types, productsResult] = await Promise.all([
      api<{ data: { research_lines: ResearchLine[] } }>('/api/catalog/taxonomies'),
      api<{ data: ExtensionType[] }>('/api/extension/types'),
      api<{ data: CatalogProduct[] }>('/api/catalog/products?per_page=50'),
    ])
    return { lines: catalog.data.research_lines, types: types.data, products: productsResult.data }
  }, [classificationOnly])

  useEffect(() => {
    let current = true
    void loadLookups()
      .then((lookups) => {
        if (current) {
          setResearchLines(lookups.lines)
          setExtensionTypes(lookups.types)
          setProducts(lookups.products)
        }
      })
      .catch((reason: unknown) => { if (current) setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las opciones del módulo.') })
      .finally(() => { if (current) setLookupLoading(false) })
    return () => { current = false }
  }, [loadLookups, refresh])

  async function reloadLookups() {
    try {
      const lookups = await loadLookups()
      setResearchLines(lookups.lines)
      setExtensionTypes(lookups.types)
      setProducts(lookups.products)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las opciones del módulo.')
    }
  }

  async function saveResearchProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    setSaving(true)
    setError('')
    setNotice('')
    const form = new FormData(event.currentTarget)
    const researchers = String(form.get('researchers') ?? '').split(/\r?\n/).map((name) => name.trim()).filter(Boolean).map((name) => ({ name }))
    const payload = {
      research_line_id: Number(form.get('research_line_id')),
      title: form.get('title'),
      researchers,
      product_ids: form.getAll('product_ids').map(Number),
      start_date: form.get('start_date') || null,
      end_date: form.get('end_date') || null,
      summary: form.get('summary'),
    }
    try {
      await api<{ data: ResearchProject }>(`/api/research/projects${editingProject ? `/${editingProject.id}` : ''}`, {
        method: editingProject ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      })
      setNotice(editingProject ? 'Se actualizaron los datos del proyecto.' : 'El proyecto de investigación quedó guardado como borrador.')
      setEditingProject(null)
      formElement.reset()
      setEditorOpen(false)
      setFormGeneration((value) => value + 1)
      setRefresh((value) => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el proyecto de investigación.')
    } finally {
      setSaving(false)
    }
  }

  async function saveExtensionRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    setSaving(true)
    setError('')
    setNotice('')
    const form = new FormData(event.currentTarget)
    const payload = {
      extension_type_id: Number(form.get('extension_type_id')),
      title: form.get('title'),
      organization_name: form.get('organization_name') || null,
      participants: String(form.get('participants') ?? '').split(/\r?\n/).map((name) => name.trim()).filter(Boolean),
      product_ids: form.getAll('product_ids').map(Number),
      start_date: form.get('start_date') || null,
      end_date: form.get('end_date') || null,
      summary: form.get('summary'),
    }
    try {
      await api(`/api/extension/records${editingActivity ? `/${editingActivity.id}` : ''}`, {
        method: editingActivity ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      })
      setNotice(editingActivity ? 'Se actualizaron los datos de la actividad.' : 'La actividad quedó guardada como borrador.')
      setEditingActivity(null)
      formElement.reset()
      setEditorOpen(false)
      setFormGeneration((value) => value + 1)
      setRefresh((value) => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el registro de extensión y vinculación.')
    } finally {
      setSaving(false)
    }
  }

  async function saveExtensionType(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    const form = new FormData(event.currentTarget)
    try {
      await api(`/api/admin/extension/types${editingType ? `/${editingType.id}` : ''}`, {
        method: editingType ? 'PUT' : 'POST',
        body: JSON.stringify({ name: form.get('name') }),
      })
      setNotice(editingType ? 'Se actualizó el tipo de actividad.' : 'Se agregó el tipo de actividad.')
      setEditingType(null)
      await reloadLookups()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el tipo de actividad.')
    } finally {
      setSaving(false)
    }
  }

  async function toggleExtensionType(type: ExtensionType) {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await api(`/api/admin/extension/types/${type.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !type.is_active }),
      })
      setNotice(type.is_active ? 'El tipo quedó deshabilitado; los registros existentes lo conservan.' : 'El tipo quedó habilitado.')
      await reloadLookups()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cambiar el estado del tipo.')
    } finally {
      setSaving(false)
    }
  }

  const projectResearcherNames = editingProject ? [...editingProject.researchers].sort((a, b) => a.position - b.position).map((researcher) => researcher.name).join('\n') : ''
  const extensionParticipantNames = editingActivity ? [...editingActivity.participants].sort((a, b) => a.position - b.position).map((participant) => participant.name).join('\n') : ''
  const selectedProductIds = editingProject?.products.map((product) => String(product.id)) ?? []
  const availableProducts = [...products]
  editingProject?.products.forEach((product) => {
    if (!availableProducts.some((available) => available.id === product.id)) availableProducts.push(product)
  })

  const typeAdministration = <section className="extension-types-panel" aria-labelledby="extension-types-heading">
    <div><h2 id="extension-types-heading">Tipos de extensión y vinculación</h2><p className="muted">Deshabilitar un tipo lo quita de las opciones nuevas y conserva los registros que ya lo usan.</p></div>
    <div className="extension-types-grid">
      <CompactReviewForm className="extension-type-form" onSubmit={saveExtensionType} key={editingType?.id ?? 'new-type'} title="Tipo de actividad" help="Revise el nombre antes de guardar.">
        <label htmlFor="extension-type-name">Nombre del tipo<input id="extension-type-name" name="name" required maxLength={160} defaultValue={editingType?.name} /></label>
        <div className="taxonomy-form-actions"><button className="primary-button" type="submit" disabled={saving}>{saving ? 'Guardando…' : editingType ? 'Guardar cambios' : 'Agregar tipo'}</button>{editingType && <button className="text-button" type="button" onClick={() => setEditingType(null)}>Cancelar</button>}</div>
      </CompactReviewForm>
      {lookupLoading ? <p role="status">Cargando tipos…</p> : extensionTypes.length === 0 ? <p>No hay tipos de extensión registrados.</p> : <ul className="extension-type-list">{extensionTypes.map((type) => <li key={type.id}><span><strong>{type.name}</strong><small>{type.is_active ? 'Activo' : 'Deshabilitado'}</small></span><div><button className="text-button" type="button" onClick={() => setEditingType(type)}>Editar</button><button className="text-button" type="button" disabled={saving} onClick={() => void toggleExtensionType(type)}>{type.is_active ? 'Deshabilitar' : 'Habilitar'}</button></div></li>)}</ul>}
    </div>
  </section>

  if (classificationOnly) return <section className="research-extension-workspace" aria-labelledby="modules-heading">
    <div className="page-heading"><div><h1 id="modules-heading">Investigación y extensión</h1><p className="muted">Administrá los tipos de actividad. Las líneas de investigación y las áreas temáticas se administran desde el catálogo.</p></div></div>
    {error && <p className="alert" role="alert">{error}</p>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {typeAdministration}
  </section>

  return <section className="research-extension-workspace" aria-labelledby="modules-heading">
    {detailRoute ? <section className="module-detail-page" aria-labelledby="module-detail-title">
      <nav className="news-breadcrumb" aria-label="Ruta de navegación"><a href="/">Inicio</a><span>/</span><span>{detailRoute.startsWith('/research/projects/') ? 'Investigación' : 'Extensión y vinculación'}</span><span>/</span><span aria-current="page">Detalle</span></nav>
      <a className="public-back-link" href={`/?module=${detailRoute.startsWith('/research/projects/') ? 'research' : 'extension'}`}>Volver a módulos académicos</a>
      {detailLoading ? <p className="module-state" role="status" aria-busy="true">Cargando registro…</p> : detailError || !detail ? <section className="public-not-found"><h1>Registro no disponible</h1><p>{detailError || 'No se encontró el registro solicitado.'}</p></section> : <article className="module-detail-record">
        <p className="eyebrow">{detailRoute.startsWith('/research/projects/') ? 'Proyecto de investigación' : 'Extensión y vinculación'} · {detail.status === 'draft' ? 'Borrador' : detail.status}</p>
        <h1 id="module-detail-title">{detail.title}</h1>
        <dl className="public-metadata"><div><dt>Responsabilidad</dt><dd>{administrator ? 'Administración' : 'Espacio de autoría'}</dd></div>{detailRoute.startsWith('/research/projects/') ? <div><dt>Línea de investigación</dt><dd>{(detail as ResearchProject).research_line.name}</dd></div> : <div><dt>Tipo de actividad</dt><dd>{(detail as ExtensionRecord).type.name}</dd></div>}
          {('organization_name' in detail) && detail.organization_name && <div><dt>Organización contraparte</dt><dd>{detail.organization_name}</dd></div>}
          {(detail.start_date || detail.end_date) && <div><dt>Período</dt><dd>{formatPeriod(detail.start_date, detail.end_date)}</dd></div>}
        </dl>
        <section className="public-description"><h2>Descripción</h2><p>{detail.summary}</p></section>
        <section className="public-description"><h2>{detailRoute.startsWith('/research/projects/') ? 'Investigadores' : 'Participantes'}</h2><ul>{(detailRoute.startsWith('/research/projects/') ? (detail as ResearchProject).researchers : (detail as ExtensionRecord).participants).map((person) => <li key={person.id}>{person.name}</li>)}</ul></section>
        {detail.products?.length > 0 && <section className="public-description"><h2>Productos vinculados</h2><ul>{detail.products.map((product) => <li key={product.id}>{product.code} · {product.title}</li>)}</ul></section>}
        {detail.owner_id === identity.id && detail.products?.length > 0 && <ProductOriginEditor key={detailRoute} sourcePath={detailRoute} products={detail.products} />}
      </article>}
    </section> : <>
    <div className="page-heading"><div><p className="eyebrow">Investigación / Extensión / Vinculación</p><h1 id="modules-heading">Módulos académicos</h1><p className="muted">Organizá proyectos, equipos y actividades de vinculación.</p></div></div>
    <div className="module-tabs" role="group" aria-label="Módulo de gestión" hidden={editorOpen}>
      <button type="button" className={module === 'research' ? 'module-tab is-active' : 'module-tab'} aria-pressed={module === 'research'} onClick={() => setModule('research')}>Investigación</button>
      <button type="button" className={module === 'extension' ? 'module-tab is-active' : 'module-tab'} aria-pressed={module === 'extension'} onClick={() => setModule('extension')}>Extensión y vinculación</button>
    </div>
    {error && <p className="alert" role="alert">{error}</p>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {!editorOpen && <div className="creation-toolbar"><p>El listado y la edición se presentan por separado.</p><button type="button" className="primary-button" onClick={() => setEditorOpen(true)}>{module === 'research' ? 'Crear o continuar proyecto' : 'Crear o continuar actividad'}</button></div>}

    {module === 'research' ? <div className="module-grid">
      <GuidedForm className="module-form" onSubmit={saveResearchProject} key={`${editingProject?.id ?? 'new-research'}-${formGeneration}`} active={editorOpen} onCancel={() => setEditorOpen(false)} busy={saving || lookupLoading} steps={[
        { title: 'Proyecto y clasificación', fields: ['title', 'research_line_id', 'summary'], help: 'Identifique el proyecto, su línea y su descripción. El registro permanece privado como borrador.' },
        { title: 'Equipo y productos', fields: ['researchers', 'product_ids'], help: 'Ingrese investigadores en orden y vincule únicamente los productos disponibles para su cuenta.' },
        { title: 'Fechas', fields: ['start_date', 'end_date'], help: 'Las fechas son opcionales; si completa ambas, la finalización no puede ser anterior al inicio.' },
      ]}>
        <div className="module-form-heading"><h2>{editingProject ? 'Editar proyecto' : 'Nuevo proyecto de investigación'}</h2></div>
        <label htmlFor="research-title">Nombre del proyecto<input id="research-title" name="title" required maxLength={255} defaultValue={editingProject?.title} /></label>
        <label htmlFor="research-line">Línea de investigación<select id="research-line" name="research_line_id" required defaultValue={editingProject?.research_line.id ?? ''} disabled={lookupLoading}><option value="" disabled>Seleccioná una línea</option>{researchLines.map((line) => <option key={line.id} value={line.id} disabled={!line.is_active && line.id !== editingProject?.research_line.id}>{line.name}{line.is_active ? '' : ' (deshabilitada)'}</option>)}</select></label>
        {!lookupLoading && researchLines.length === 0 && <p className="module-hint" role="status">No hay líneas de investigación activas. Administración puede agregarlas desde el catálogo.</p>}
         <label htmlFor="researchers">Investigadores<textarea id="researchers" name="researchers" rows={4} required data-max-items={30} data-item-max-length={200} defaultValue={projectResearcherNames} placeholder="Una persona por línea" /></label>
        <p className="module-hint">El orden ingresado se conserva. Los nombres no requieren cuentas de acceso.</p>
         <label htmlFor="research-products">Productos generados<select id="research-products" name="product_ids" multiple size={5} data-max-items={50} defaultValue={selectedProductIds} disabled={lookupLoading}><option value="" disabled>Seleccioná productos propios del catálogo</option>{availableProducts.map((product) => <option key={product.id} value={product.id}>{product.code} · {product.title}</option>)}</select></label>
        <p className="module-hint">Mantené presionada la tecla Ctrl o Command para seleccionar varios productos.</p>
        <div className="module-date-fields"><label htmlFor="research-start">Fecha de inicio<input id="research-start" name="start_date" type="date" defaultValue={editingProject?.start_date ?? ''} /></label><label htmlFor="research-end">Fecha de finalización<input id="research-end" name="end_date" type="date" defaultValue={editingProject?.end_date ?? ''} /></label></div>
        <label htmlFor="research-summary">Descripción<textarea id="research-summary" name="summary" rows={4} required maxLength={5000} defaultValue={editingProject?.summary} /></label>
        <p className="module-hint">El proyecto se guarda como borrador; no se publica en el portal.</p>
        <button className="primary-button" type="submit" disabled={saving || lookupLoading} aria-busy={saving}>{saving ? 'Guardando…' : editingProject ? 'Guardar cambios' : 'Guardar borrador'}</button>
      </GuidedForm>
      <section className="module-list" aria-labelledby="research-list-heading" hidden={editorOpen}>
        <div className="module-list-heading"><div><h2 id="research-list-heading">Proyectos de investigación</h2><p className="muted">{administrator ? 'Administrás todos los proyectos.' : 'Solo vos podés modificar tus proyectos.'}</p></div><span className="count">{projectMeta.total} {projectMeta.total === 1 ? 'proyecto' : 'proyectos'}</span></div>
        {projectLoading ? <p className="module-state" role="status" aria-busy="true">Cargando proyectos…</p> : projects.length === 0 ? <p className="module-state" role="status">Todavía no hay proyectos de investigación registrados.</p> : <ul className="module-records">{projects.map((project) => <li className="module-record" key={project.id}>
          <div><span className="module-status">Borrador</span><h3>{project.title}</h3><p className="module-meta">{project.research_line.name} · {project.researchers.map((researcher) => researcher.name).join(' · ')}</p><p>{project.summary}</p>{project.products.length > 0 && <p className="module-meta">Productos: {project.products.map((product) => product.code).join(' · ')}</p>}{(project.start_date || project.end_date) && <p className="module-meta">{formatPeriod(project.start_date, project.end_date)}</p>}</div>
          <div className="module-record-actions"><a className="text-button" href={`/research/projects/${project.id}`}>Ver detalle</a>{(administrator || project.owner_id === identity.id) && <button className="text-button" type="button" onClick={() => { setEditingProject(project); setEditorOpen(true) }}>Editar</button>}</div>
        </li>)}</ul>}
         <Pagination className="module-pagination" label="Páginas de proyectos" page={projectMeta.current_page} lastPage={projectMeta.last_page} busy={projectLoading} onPageChange={(page) => { setProjectLoading(true); setProjectPageRequest({ page }) }} />
      </section>
    </div> : <div className="module-grid">
      <GuidedForm className="module-form" onSubmit={saveExtensionRecord} key={`${editingActivity?.id ?? 'new-extension'}-${formGeneration}`} active={editorOpen} onCancel={() => setEditorOpen(false)} busy={saving || lookupLoading} steps={[
        { title: 'Actividad y contraparte', fields: ['extension_type_id', 'title', 'organization_name'], help: 'Seleccione el tipo de actividad e identifique la organización contraparte, si corresponde.' },
        { title: 'Participantes y fechas', fields: ['participants', 'start_date', 'end_date'], help: 'Conserve el orden de participantes y revise el período opcional de la actividad.' },
        { title: 'Descripción y productos', fields: ['summary', 'product_ids'], help: 'Describa la actividad y vincule productos del catálogo si corresponde. Guardar no publica el registro.' },
      ]}>
        <div className="module-form-heading"><h2>{editingActivity ? 'Editar actividad' : 'Nueva actividad'}</h2></div>
        <label htmlFor="extension-type">Tipo de actividad<select id="extension-type" name="extension_type_id" required defaultValue={editingActivity?.type.id ?? ''} disabled={lookupLoading}><option value="" disabled>Seleccioná un tipo</option>{extensionTypes.map((type) => <option key={type.id} value={type.id} disabled={!type.is_active && type.id !== editingActivity?.type.id}>{type.name}{type.is_active ? '' : ' (deshabilitado)'}</option>)}</select></label>
        {!lookupLoading && extensionTypes.length === 0 && <p className="module-hint" role="status">No hay tipos activos. Administración puede habilitar o agregar tipos en esta sección.</p>}
        <label htmlFor="extension-title">Nombre de la actividad<input id="extension-title" name="title" required maxLength={255} defaultValue={editingActivity?.title} /></label>
        <label htmlFor="extension-organization">Organización contraparte<input id="extension-organization" name="organization_name" maxLength={255} defaultValue={editingActivity?.organization_name ?? ''} /></label>
        <p className="module-hint">Podés indicar una contraparte existente o ingresar otro nombre. Empresa Junior INNOVA figura como ejemplo en el alcance.</p>
         <label htmlFor="extension-participants">Participantes<textarea id="extension-participants" name="participants" rows={4} data-max-items={50} data-item-max-length={200} defaultValue={extensionParticipantNames} placeholder="Una persona por línea" /></label>
        <p className="module-hint">Ingresá los nombres en el orden que quieras conservar.</p>
        <div className="module-date-fields"><label htmlFor="extension-start">Fecha de inicio<input id="extension-start" name="start_date" type="date" defaultValue={editingActivity?.start_date ?? ''} /></label><label htmlFor="extension-end">Fecha de finalización<input id="extension-end" name="end_date" type="date" defaultValue={editingActivity?.end_date ?? ''} /></label></div>
        <label htmlFor="extension-summary">Descripción<textarea id="extension-summary" name="summary" rows={4} required maxLength={5000} defaultValue={editingActivity?.summary} /></label>
        <ExtensionProductPicker name="product_ids" recordId={editingActivity?.id} initial={editingActivity?.products ?? []} active={editorOpen} />
        <p className="module-hint">El registro se guarda como borrador y solo es visible para sus responsables y administración.</p>
        <button className="primary-button" type="submit" disabled={saving || lookupLoading} aria-busy={saving}>{saving ? 'Guardando…' : editingActivity ? 'Guardar cambios' : 'Guardar borrador'}</button>
      </GuidedForm>
      <section className="module-list" aria-labelledby="extension-list-heading" hidden={editorOpen}>
        <div className="module-list-heading"><div><h2 id="extension-list-heading">Extensión y vinculación</h2><p className="muted">Convenios, pasantías, consultorías, proyectos y actividades.</p></div><span className="count">{activityMeta.total} {activityMeta.total === 1 ? 'registro' : 'registros'}</span></div>
        {activityLoading ? <p className="module-state" role="status" aria-busy="true">Cargando actividades…</p> : activities.length === 0 ? <p className="module-state" role="status">Todavía no hay actividades registradas.</p> : <ul className="module-records">{activities.map((record) => <li className="module-record" key={record.id}>
          <div><span className="module-status">Borrador</span><h3>{record.title}</h3><p className="module-meta">{record.type.name}{record.organization_name ? ` · ${record.organization_name}` : ''}</p>{record.participants.length > 0 && <p className="module-meta">{record.participants.map((participant) => participant.name).join(' · ')}</p>}<p>{record.summary}</p>{record.products?.length > 0 && <p className="module-meta">Productos: {record.products.map((product) => product.code).join(' · ')}</p>}{(record.start_date || record.end_date) && <p className="module-meta">{formatPeriod(record.start_date, record.end_date)}</p>}</div>
          <div className="module-record-actions"><a className="text-button" href={`/extension/records/${record.id}`}>Ver detalle</a>{(administrator || record.owner_id === identity.id) && <button className="text-button" type="button" onClick={() => { setEditingActivity(record); setEditorOpen(true) }}>Editar</button>}</div>
        </li>)}</ul>}
         <Pagination className="module-pagination" label="Páginas de actividades" page={activityMeta.current_page} lastPage={activityMeta.last_page} busy={activityLoading} onPageChange={(page) => { setActivityLoading(true); setActivityPageRequest({ page }) }} />
      </section>
    </div>}

    {administrator && !editorOpen && typeAdministration}
    </>}
  </section>
}
