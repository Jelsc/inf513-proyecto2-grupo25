import { formatCampaignAmount } from './donation-campaign'
import { formatAccountReference } from './admin-references'

export type AuditEntry = {
  id: number
  actor_id: number | null
  actor_current_name?: string | null
  action: string
  target_type: string
  target_id: string | null
  target_current_label?: string | null
  outcome: string
  before?: string
  after?: string
  created_at: string | null
}

const targets = new Map(Object.entries({
  users: 'Cuenta institucional', academic_products: 'Producto académico',
  academic_product_files: 'Documento académico', news: 'Noticia', research_projects: 'Proyecto de investigación',
  extension_records: 'Actividad de extensión', extension_types: 'Tipo de actividad de extensión',
  product_types: 'Tipo de producto', research_lines: 'Línea de investigación', subject_areas: 'Área temática',
  navigation_items: 'Elemento del menú', institutional_settings: 'Configuración institucional',
  product_releases: 'Versión de publicación', publication_requests: 'Solicitud de publicación',
  backup_endpoint: 'Copia de seguridad', backup_runs: 'Copia de seguridad', donation_campaigns: 'Campaña de digitalización',
}))

// The route audit records templates, not request paths or bodies.
const actions = new Map<string, [string, string]>(Object.entries({
  'POST api/admin/users': ['Creó una cuenta', 'Cuenta institucional'],
  'PUT api/admin/users/{user}': ['Actualizó una cuenta', 'Cuenta institucional'],
  'POST api/admin/news': ['Creó una noticia', 'Noticia'],
  'PUT api/admin/news/{newsItem}': ['Actualizó una noticia', 'Noticia'],
  'POST api/admin/news/{newsItem}/publish': ['Publicó una noticia', 'Noticia'],
  'PUT api/admin/navigation/{item}': ['Actualizó el menú', 'Elemento del menú'],
  'PUT api/admin/institutional-settings': ['Actualizó la configuración institucional', 'Configuración institucional'],
  'GET api/admin/reports/products.csv': ['Exportó el informe de productos', 'Informe de productos'],
  'POST api/catalog/products': ['Registró un producto académico', 'Producto académico'],
  'PUT api/catalog/products/{product}': ['Actualizó un producto académico', 'Producto académico'],
  'POST api/catalog/products/{product}/files': ['Adjuntó un documento', 'Producto académico'],
  'PUT api/catalog/products/{product}/files/{fileId}/primary': ['Marcó un documento como principal', 'Producto académico'],
  'POST api/catalog/products/{product}/files/{fileId}/archive': ['Archivó un documento', 'Producto académico'],
  'POST api/catalog/products/{product}/submit': ['Envió un producto a revisión', 'Producto académico'],
  'POST api/catalog/products/{product}/revise': ['Devolvió un producto a borrador', 'Producto académico'],
  'POST api/admin/catalog/products/{product}/observe': ['Dejó observaciones en un producto', 'Producto académico'],
  'POST api/admin/catalog/products/{product}/reject': ['Rechazó un producto académico', 'Producto académico'],
  'POST api/admin/catalog/products/{product}/approve': ['Aprobó un producto académico', 'Producto académico'],
  'POST api/admin/catalog/products/{product}/publish': ['Publicó un producto académico', 'Producto académico'],
  'POST api/catalog/products/{product}/authorization': ['Registró una autorización de publicación', 'Producto académico'],
  'POST api/catalog/products/{product}/releases': ['Creó una versión de publicación', 'Producto académico'],
  'PUT api/catalog/products/{product}/releases/{release}': ['Actualizó una versión de publicación', 'Producto académico'],
  'POST api/catalog/products/{product}/releases/{release}/file': ['Adjuntó un documento a una versión', 'Producto académico'],
  'POST api/catalog/products/{product}/releases/{release}/{action}': ['Registró una acción editorial sobre una versión', 'Producto académico'],
  'POST api/admin/catalog/products/{product}/releases/{release}/review/{action}': ['Registró una decisión editorial sobre una versión', 'Producto académico'],
  'POST api/admin/catalog/products/{product}/releases/{release}/review/publish': ['Publicó una nueva versión', 'Producto académico'],
  'POST api/catalog/products/{product}/publication-requests': ['Solicitó un cambio de publicación', 'Producto académico'],
  'POST api/catalog/products/{product}/publication-requests/{changeRequest}/decision': ['Registró una decisión sobre una solicitud', 'Producto académico'],
  'POST api/catalog/products/{product}/withdraw': ['Retiró un producto de la publicación', 'Producto académico'],
  'POST api/research/projects': ['Registró un proyecto de investigación', 'Proyecto de investigación'],
  'PUT api/research/projects/{project}': ['Actualizó un proyecto de investigación', 'Proyecto de investigación'],
  'POST api/extension/records': ['Registró una actividad de extensión', 'Actividad de extensión'],
  'PUT api/extension/records/{record}': ['Actualizó una actividad de extensión', 'Actividad de extensión'],
  'POST api/admin/extension/types': ['Creó un tipo de actividad de extensión', 'Tipo de actividad de extensión'],
  'PUT api/admin/extension/types/{extensionType}': ['Actualizó un tipo de actividad de extensión', 'Tipo de actividad de extensión'],
  'POST api/admin/catalog/taxonomies/{taxonomy}': ['Creó una clasificación', 'Clasificación del catálogo'],
  'PUT api/admin/catalog/taxonomies/{taxonomy}/{taxonomyId}': ['Actualizó una clasificación', 'Clasificación del catálogo'],
  'POST api/admin/reauthenticate': ['Confirmó su identidad', 'Copias de seguridad'],
  'POST api/admin/backups': ['Creó una copia de seguridad', 'Copia de seguridad'],
  'POST api/admin/backups/{backup}/restore': ['Recuperó una copia de seguridad', 'Copia de seguridad'],
  'backup.create': ['Creó una copia de seguridad', 'Copia de seguridad'],
  'backup.restore': ['Recuperó una copia de seguridad', 'Copia de seguridad'],
  'backup.download': ['Descargó una copia de seguridad', 'Copia de seguridad'],
  'backup.request': ['Solicitó una operación de respaldo', 'Copia de seguridad'],
  'campaign.goal_changed': ['Actualizó la meta de la campaña', 'Campaña de digitalización'],
  'campaign.publish': ['Publicó la campaña', 'Campaña de digitalización'],
  'campaign.close': ['Cerró la campaña', 'Campaña de digitalización'],
  'PUT api/admin/donation-campaign': ['Guardó datos de la campaña', 'Campaña de digitalización'],
  'POST api/admin/donation-campaign/{action}': ['Cambió el estado de la campaña', 'Campaña de digitalización'],
  'product.created': ['Registró un producto académico', 'Producto académico'],
  'product.updated': ['Actualizó un producto académico', 'Producto académico'],
  'product.submitted': ['Envió un producto a revisión', 'Producto académico'],
  'product.observed': ['Dejó observaciones en un producto', 'Producto académico'],
  'product.rejected': ['Rechazó un producto académico', 'Producto académico'],
  'product.approved': ['Aprobó un producto académico', 'Producto académico'],
  'product.published': ['Publicó un producto académico', 'Producto académico'],
  'user.created': ['Creó una cuenta', 'Cuenta institucional'],
  'user.updated': ['Actualizó una cuenta', 'Cuenta institucional'],
  'user.activated': ['Habilitó una cuenta', 'Cuenta institucional'],
  'user.deactivated': ['Deshabilitó una cuenta', 'Cuenta institucional'],
  'news.created': ['Creó una noticia', 'Noticia'],
  'news.updated': ['Actualizó una noticia', 'Noticia'],
  'news.published': ['Publicó una noticia', 'Noticia'],
}))

const infinitives = new Map(Object.entries({
  Creó: 'crear', Actualizó: 'actualizar', Publicó: 'publicar', Exportó: 'exportar', Registró: 'registrar',
  Adjuntó: 'adjuntar', Marcó: 'marcar', Archivó: 'archivar', Envió: 'enviar', Devolvió: 'devolver',
  Dejó: 'dejar', Rechazó: 'rechazar', Aprobó: 'aprobar', Solicitó: 'solicitar', Retiró: 'retirar',
  Confirmó: 'confirmar', Recuperó: 'recuperar', Descargó: 'descargar', Habilitó: 'habilitar', Deshabilitó: 'deshabilitar',
  Cerró: 'cerrar', Guardó: 'guardar', Cambió: 'cambiar',
}))

function describeAttempt(action: string | undefined) {
  if (!action) return 'Operación administrativa'
  const split = action.indexOf(' ')
  const verb = infinitives.get(action.slice(0, split))
  return verb ? `Intentó ${verb}${action.slice(split)}` : 'Operación administrativa'
}

export function auditSummary(entry: AuditEntry) {
  const actionKey = entry.action.replace(/^(PUT|PATCH)\s+/, 'PUT ').replace(/^([A-Z]+)\s+\//, '$1 ')
  const action = actions.get(actionKey)
  const target = targets.get(entry.target_type) ?? action?.[1]
  const outcome = entry.outcome === 'success' ? 'Completada' : entry.outcome === 'failed' ? 'No completada' : 'Resultado no disponible'
  const targetId = entry.target_id ?? ''
  const targetNumber = /^[1-9]\d*$/.test(targetId) ? ` n.º ${targetId}` : ''
  const backupId = entry.target_type === 'backup_runs' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(targetId) ? ` · ${targetId}` : ''
  const currentLabel = targetNumber && entry.target_current_label?.trim() ? ` · Nombre o título actual: ${entry.target_current_label.trim()}` : ''
  return {
    action: entry.outcome !== 'success' ? describeAttempt(action?.[0])
      : action?.[0] ?? (entry.action === 'created' ? 'Creó un registro' : entry.action === 'updated' ? 'Actualizó un registro' : 'Registró una operación'),
    target: target ? `${target}${targetNumber}${backupId}${currentLabel}` : 'Sin registro identificado',
    actor: formatAccountReference(entry.actor_id, entry.actor_current_name),
    outcome,
    changes: auditChanges(entry.before, entry.after, entry.action === 'campaign.goal_changed' && entry.target_type === 'donation_campaigns'),
  }
}

const fields = [
  ['status', 'Estado', { draft: 'Borrador', in_review: 'En revisión', observed: 'Con observaciones', rejected: 'Rechazado', approved: 'Aprobado', published: 'Publicado', withdrawn: 'Retirado', pending: 'Pendiente', accepted: 'Aceptado', closed: 'Cerrada' }],
  ['is_active', 'Estado de la cuenta', { true: 'Activa', false: 'Deshabilitada', '1': 'Activa', '0': 'Deshabilitada' }],
  ['role', 'Perfil', { teacher: 'Docente', student: 'Estudiante', administrator: 'Superadministrador', administrative_staff: 'Personal administrativo' }],
  ['is_visible', 'Visibilidad', { true: 'Visible', false: 'Oculto', '1': 'Visible', '0': 'Oculto' }],
  ['access_mode', 'Nivel de acceso', { public: 'Público', restricted: 'Restringido' }],
  ['version', 'Número de versión', null],
  ['sort_order', 'Orden de presentación', null],
  ['metadata_revision', 'Número de revisión de los datos', null],
] as const

function parseEvidence(value?: string): Record<string, unknown> | undefined {
  if (value === undefined) return
  try {
    const parsed: unknown = JSON.parse(value)
    if (Array.isArray(parsed) && parsed.length === 0) return {}
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>
  } catch {
    // Historical or unreadable evidence is not displayed verbatim.
  }
}

function formatValue(value: unknown, labels: Readonly<Record<string, string>> | null): string | undefined {
  if (value === null) return 'Sin dato'
  if (!labels) return typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : undefined
  const key = typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number' ? String(value) : undefined
  return key && Object.hasOwn(labels, key) ? labels[key] : undefined
}

function auditChanges(before?: string, after?: string, includeGoal = false): string[] {
  const previous = parseEvidence(before)
  const next = parseEvidence(after)
  if (!previous || !next) return []
  if (includeGoal && typeof previous.goal_minor === 'number' && typeof next.goal_minor === 'number'
    && Number.isSafeInteger(previous.goal_minor) && Number.isSafeInteger(next.goal_minor)) {
    return [`Meta: de «${formatCampaignAmount(previous.goal_minor)}» a «${formatCampaignAmount(next.goal_minor)}».`]
  }
  return fields.flatMap(([key, label, labels]) => {
    if (previous[key] === next[key]) return []
    const from = formatValue(previous[key], labels)
    const to = formatValue(next[key], labels)
    if ((Object.hasOwn(previous, key) && from === undefined) || (Object.hasOwn(next, key) && to === undefined)) return []
    if (from === to) return []
    if (from && to) return [`${label}: de «${from}» a «${to}».`]
    if (to) return [`${label}: «${to}».`]
    return from ? [`${label}: se quitó el valor «${from}».`] : []
  })
}
