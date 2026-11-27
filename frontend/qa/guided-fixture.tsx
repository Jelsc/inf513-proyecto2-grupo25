/* Development-only fixture. No production entry imports this module. All fetches are intercepted. */
import React from 'react'
import { createRoot } from 'react-dom/client'
import App, { SignedInShell } from '../src/App'
import { ProductCatalog } from '../src/ProductCatalog'
import { ResearchExtensionModules } from '../src/ResearchExtensionModules'
import { NewsAdministration } from '../src/NewsAdministration'
import { AppearancePreferences } from '../src/AppearancePreferences'
import { InstitutionalProvider } from '../src/InstitutionalContext'
import { institutionalDefaults } from '../src/institutional-store'
import '../src/form-validation'

const params = new URLSearchParams(location.search)
const role = (params.get('role') ?? 'teacher') as 'teacher' | 'student' | 'administrator'
const flow = params.get('flow') ?? 'product'
const identity = { id: 999, name: 'Isolated fixture', email: 'fixture@example.invalid', role, is_active: true }
const taxonomy = { id: 1, name: 'Gestión académica', group: 'research', is_active: true }
const lists = { product_types: [taxonomy], research_lines: [taxonomy], subject_areas: [taxonomy] }
const meta = { current_page: 1, last_page: 1, total: 0, per_page: 12 }
const products: Record<string, unknown>[] = []
const files: Record<string, unknown>[] = []
const projects: Record<string, unknown>[] = [], activities: Record<string, unknown>[] = [], news: Record<string, unknown>[] = [], accounts: Record<string, unknown>[] = []
if (flow === 'account-layout') accounts.push({ id: 501, name: 'Cuenta de prueba', email: 'fixture-member@example.invalid', role: 'student', is_active: true })
const requests: { path: string; method: string; body: unknown }[] = []
Object.assign(window, { fixtureRequests: requests, fixtureRejectNext: false, fixtureFailAuthorization: false, fixtureFailSubmission: false, fixtureDelaySubmission: false })
const fixtureWindow = window as unknown as { fixtureRejectNext: boolean; fixtureFailAuthorization: boolean; fixtureFailSubmission: boolean; fixtureDelaySubmission: boolean }
function response(data: unknown, status = 200) { return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }) }

window.fetch = async (input, options = {}) => {
  const path = String(input), method = options.method ?? 'GET'
  if (path === '/api/metrics/page-visits') return response({ count: 0 })
  if (method !== 'GET') {
    const body = options.body instanceof FormData ? Object.fromEntries([...options.body].map(([key, value]) => [key, value instanceof File ? value.name : value])) : options.body ? JSON.parse(String(options.body)) : {}
    requests.push({ path, method, body })
    if (fixtureWindow.fixtureRejectNext) {
      fixtureWindow.fixtureRejectNext = false
      return response({ message: 'Fixture validation error', errors: { [path === '/api/admin/users' ? 'name' : 'title']: ['Revise este dato (prueba aislada).'] } }, 422)
    }
    if (/\/api\/catalog\/products(?:\/\d+)?$/.test(path)) {
      const product = { ...body, id: 501, owner_id: 999, code: 'FIXTURE-501', status: 'draft', product_type: taxonomy, research_line: taxonomy, subject_area: taxonomy, authors: body.authors.map((name: string, position: number) => ({ id: position + 1, name, position })), active_files_count: files.length, updated_at: '2026-11-24', files_count: files.length }
      products.splice(0, products.length, product)
      return response({ data: product })
    }
    if (path.endsWith('/files')) {
      const file = { id: files.length + 1, original_name: body.file, size_bytes: 100, version: 1, is_active: true, is_primary: body.is_primary === '1', created_at: '2026-11-24' }
      files.push(file)
      products[0].active_files_count = files.length
      return response({ data: file })
    }
    if (path.endsWith('/authorization') && fixtureWindow.fixtureFailAuthorization) {
      fixtureWindow.fixtureFailAuthorization = false
      return response({ message: 'No se guardó la autorización de prueba.' }, 422)
    }
    if (path.endsWith('/submit')) {
      if (fixtureWindow.fixtureDelaySubmission) await new Promise((resolve) => setTimeout(resolve, 500))
      if (fixtureWindow.fixtureFailSubmission) {
        fixtureWindow.fixtureFailSubmission = false
        return response({ message: 'No se completó el envío de prueba.' }, 503)
      }
      products[0] = { ...products[0], status: 'in_review' }
      return response({ data: products[0] })
    }
    if (path.startsWith('/api/research/projects')) {
      const project = { ...body, id: 501, owner_id: 999, research_line: taxonomy, researchers: body.researchers.map((person: { name: string }, position: number) => ({ ...person, id: position + 1, position })), products: [], status: 'draft' }
      projects.splice(0, projects.length, project); return response({ data: project })
    }
    if (path.startsWith('/api/extension/records')) {
      const activity = { ...body, id: 501, owner_id: 999, type: taxonomy, participants: body.participants.map((name: string, position: number) => ({ name, id: position + 1, position })), status: 'draft' }
      activities.splice(0, activities.length, activity); return response({ data: activity })
    }
    if (path.startsWith('/api/admin/news')) {
      const text = body.composition?.blocks.filter((block: { type: string }) => block.type === 'text').map((block: { text: string }) => block.text).join('\n\n')
      const item = { ...news[0], ...body, body: text ?? body.body, id: 501, status: 'draft' }
      news.splice(0, news.length, item)
      return response({ data: item }, method === 'POST' ? 201 : 200)
    }
    if (path.startsWith('/api/admin/users')) { const account = { id: 501, name: body.name, email: body.email, role: body.role, is_active: true }; accounts.splice(0, accounts.length, account); return response({ data: account }) }
    return response({ data: { id: 501, ...body }, message: 'Fixture saved' })
  }
  if (path === '/api/user') return response({ data: identity })
  if (path === '/api/institutional-settings') return response({ data: { values: institutionalDefaults, version: 1 } })
  if (path === '/api/navigation-menu') return response({ data: [
    { route_key: 'catalog', label: 'Mis productos', sort_order: 1 },
    { route_key: 'research-extension', label: 'Investigación y extensión', sort_order: 2 },
    ...(role === 'administrator' ? [{ route_key: 'users', label: 'Usuarios', sort_order: 3 }, { route_key: 'news-admin', label: 'Noticias', sort_order: 4 }, { route_key: 'reports', label: 'Reportes', sort_order: 5 }, { route_key: 'audit', label: 'Auditoría', sort_order: 6 }, { route_key: 'backups', label: 'Respaldos', sort_order: 7 }] : []),
  ] })
  if (path === '/api/admin/reports' && role === 'administrator') return response({ data: { business: { academic_products_total: 0, published_products: 0, research_projects: 0, extension_records: 0, by_status: {}, by_year: [] } } })
  if (path === '/api/admin/users') return response({ data: accounts })
  if (path.startsWith('/api/admin/action-audits?') && role === 'administrator') {
    const page = Number(new URL(path, location.origin).searchParams.get('page'))
    if (page > 1) await new Promise((resolve) => setTimeout(resolve, 1600))
    const common = { target_id: '501', actor_id: 999, outcome: 'success', created_at: '2026-11-24T12:00:00Z', target_type: 'users' }
    const data = page === 1
      ? [{ ...common, id: 1, action: 'PUT api/admin/users/{user}', before: '[]', after: '[]' }, { ...common, id: 2, action: 'updated', before: '{"role":"student","is_active":true}', after: '{"role":"teacher","is_active":false}' }]
      : [{ ...common, id: 3, action: 'PUT api/admin/users/{user}', actor_id: null, target_id: null, target_type: 'endpoint', outcome: 'failed', before: '[]', after: '{"http_status":422}' }]
    return response({ data: { data, current_page: page, last_page: 2 }, retention_days: 180 })
  }
  if (path === '/api/catalog/taxonomies') return response({ data: lists })
  if (path.includes('/api/admin/catalog/taxonomies/')) return response({ data: [taxonomy] })
  if (path === '/api/extension/types') return response({ data: [taxonomy] })
  if (path.endsWith('/files')) return response({ data: files })
  if (path.endsWith('/history')) return response({ data: [] })
  if (path.endsWith('/publication')) return response({ data: { releases: [], requests: [], authorizations: [], events: [], declaration: 'Declaración aislada para este documento y metadatos.', declaration_version: '1', metadata: {}, current_release_id: null, revision: 1, taxonomies: {} } })
  if (/\/api\/catalog\/products\/\d+$/.test(path)) return response({ data: products[0] })
  if (path.startsWith('/api/catalog/products')) return response({ data: products, meta: { ...meta, total: products.length } })
  if (path.includes('/api/research/projects')) return response({ data: projects, meta: { ...meta, total: projects.length } })
  if (path.includes('/api/extension/records')) return response({ data: activities, meta: { ...meta, total: activities.length } })
  if (path.includes('/api/admin/news')) return response({ data: news })
  if (path.includes('/review-queue')) return response({ data: [] })
  if (path.startsWith('/api/visits')) return response({ data: { count: 0 } })
  if (path === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
  return response({ message: 'No fixture projection for this endpoint.' }, 503)
}

const content = flow === 'product' ? <ProductCatalog identity={identity} /> : flow === 'news' ? <NewsAdministration /> : <ResearchExtensionModules identity={identity} />
const logout = { run: () => undefined, pending: false, failed: false }
createRoot(document.getElementById('root')!).render(<InstitutionalProvider><p role="note">ISOLATED FIXTURE · Synthetic {role} · All network requests intercepted · No database writes</p>{['users', 'dashboard', 'account-layout'].includes(flow) ? <App /> : <SignedInShell identity={identity} subtitle="Prueba aislada" page="fixture" logout={logout} navigation={<a href={location.href}>Prueba de creación</a>}>{content}</SignedInShell>}<AppearancePreferences /></InstitutionalProvider>)
