import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chromium, devices } from 'playwright'

// Run from frontend after npm run build. All API responses are fixtures.
const origin = 'http://127.0.0.1:4181'
const timestamp = '2026-11-26T14:00:00Z'
const admin = { id: 1, name: 'Fixture administrator', role: 'administrator', email: 'admin@example.test' }
const teacher = { id: 7, name: 'Fixture teacher', role: 'teacher', email: 'teacher@example.test' }
const menu = [
  { route_key: 'backups', label: 'Copias de prueba' },
  { route_key: 'catalog', label: 'Catálogo de prueba' },
  { route_key: 'research-extension', label: 'Módulos de prueba' },
]
const taxonomy = { id: 1, name: 'Taxonomía anterior', is_active: true }
const nextTaxonomy = { ...taxonomy, id: 2, name: 'Taxonomía actual' }
const before = {
  title: 'Publicación de prueba', summary: 'Resumen anterior', authors: ['Autora anterior'], keywords: ['Anterior'],
  career_unit: 'Unidad anterior', production_year: 2025, product_type_id: 1, research_line_id: 1, subject_area_id: 1,
}
const metadata = {
  ...before, summary: 'Resumen actual', authors: ['Autora actual'], keywords: ['Actual'],
  career_unit: 'Unidad actual', production_year: 2026, product_type_id: 2, research_line_id: 2, subject_area_id: 2,
}
const product = {
  ...metadata, id: 9, code: 'QA-009', owner_id: teacher.id, status: 'published', active_files_count: 1,
  authors: [{ id: 1, name: 'Autora actual', position: 1 }], product_type: taxonomy, research_line: taxonomy, subject_area: taxonomy,
  created_at: timestamp, updated_at: timestamp, published_at: timestamp,
}
const lifecycle = {
  metadata, current_release_id: 52, revision: 3, declaration: 'Declaración de prueba', declaration_version: 'v1',
  releases: [{ id: 52, number: 2, status: 'published', metadata, primary_file_id: 7, access_mode: 'restricted', updated_at: timestamp }],
  requests: [{
    id: 5, kind: 'correction', status: 'approved', actor_id: teacher.id, reason: 'Corrección de prueba',
    before, after: metadata, proposed: { career_unit: metadata.career_unit }, created_at: timestamp,
    decided_by: admin.id, decided_at: timestamp, decision_reason: 'Decisión de prueba',
  }],
  authorizations: [{ id: 1, actor_id: teacher.id, access_mode: 'restricted', declaration_version: 'v1', created_at: timestamp }],
  events: [{ id: 1, release_id: 52, actor_id: 17, created_at: '2026-11-26 14:00:00', from_status: 'approved', to_status: 'published', note: 'Evento de versión de prueba' }],
  taxonomies: { product_type_id: [taxonomy, nextTaxonomy], research_line_id: [taxonomy, nextTaxonomy], subject_area_id: [taxonomy, nextTaxonomy] },
}
const file = { id: 7, original_name: 'fixture.pdf', size_bytes: 200, version: 1, is_primary: true, is_active: true, created_at: timestamp }
const editorialEvent = { id: 1, from_status: 'approved', to_status: 'published', actor: admin, created_at: timestamp, note: 'Nota editorial de prueba' }
const backup = (id) => ({ id, status: 'ready', driver: 'pgsql', size_bytes: 200, created_at: timestamp })
const backupEvent = (id, operation) => ({ id, operation, outcome: 'success', created_at: timestamp, verification: null })
const laravelPage = (data, current_page = 1, last_page = 1) => ({ data, current_page, last_page, per_page: 20 })
const list = (data = []) => ({ data, meta: { current_page: 1, last_page: 1, total: data.length } })
const goalHistory = (page) => ({
  page, has_more: page < 3, entries: [{ id: page, actor_id: 10 + page, created_at: timestamp, old_goal_minor: 100, new_goal_minor: 200 }],
})
const campaign = {
  status: 'published', purpose: 'Campaña de prueba', goal_minor: 50000, confirmed_minor: 0,
  currency: 'usd', checkout_available: false, version: 1, read_only: false,
}
const research = { id: 9, title: 'Proyecto de prueba', status: 'draft', summary: 'Descripción', research_line: taxonomy, researchers: [], products: [] }
const extension = { id: 9, title: 'Actividad de prueba', status: 'draft', summary: 'Descripción', type: taxonomy, participants: [] }

async function installFixture(context, state) {
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    const path = url.pathname
    if (!path.startsWith('/api/') && path !== '/sanctum/csrf-cookie') return route.continue()
    const page = Number(url.searchParams.get('page') ?? 1)
    state.calls.push({ path, page, method: route.request().method() })
    const json = (value, status = 200) => route.fulfill({ json: value, status })
    const data = (value) => json({ data: value })
    const unavailable = () => json({ message: 'Servicio de prueba no disponible.' }, 503)
    switch (path) {
      case '/sanctum/csrf-cookie': return route.fulfill({ status: 204 })
      case '/api/user': return state.identity ? data(state.identity) : route.fulfill({ status: 401 })
      case '/api/logout': {
        const status = state.logoutStatuses.shift() ?? 200
        if (status === 503) return route.fulfill({ status, contentType: 'text/plain', body: 'Unavailable' })
        if (status === 419) {
          if (state.expired) state.identity = null
          return json({ message: 'CSRF token mismatch.' }, status)
        }
        state.identity = null
        return json({ message: 'Sesión cerrada.' }, status)
      }
      case '/api/navigation-menu': return data(menu)
      case '/api/admin/backups': {
        if (page === 2 && state.backupListFails-- > 0) return unavailable()
        return json({ data: laravelPage(page === 1 ? [backup('primera'), backup('segunda')] : [backup('antigua')], page, 2), recovery_enabled: false })
      }
      case '/api/admin/backups/primera/history': {
        if (page === 2 && state.backupHistoryFails-- > 0) return unavailable()
        return data(laravelPage(page === 1 ? Array.from({ length: 20 }, (_, index) => backupEvent(index, 'download')) : [backupEvent(21, 'restore')], page, 2))
      }
      case '/api/admin/backups/segunda/history': return data(laravelPage([]))
      case '/api/admin/donation-campaign': return data(campaign)
      case '/api/admin/donation-campaign/goal-history': {
        if (page === 2 && state.goalHistoryFails-- > 0) return unavailable()
        return data(goalHistory(page))
      }
      case '/api/catalog/products': return json(list([product]))
      case '/api/catalog/taxonomies': return data({ product_types: [taxonomy], research_lines: [taxonomy], subject_areas: [taxonomy] })
      case '/api/catalog/products/9/files': return state.filesFail ? unavailable() : data([file])
      case '/api/catalog/products/9/history': return state.editorialFail ? unavailable() : data(state.editorialEmpty ? [] : [editorialEvent])
      case '/api/catalog/products/9/publication': return state.publicationFail ? unavailable() : data(lifecycle)
      case '/api/research/projects': return json(list([research]))
      case '/api/research/projects/9': return data(research)
      case '/api/extension/records': return json(list([extension]))
      case '/api/extension/records/9': return data(extension)
      case '/api/portal/home': return data({ presentation: { title: 'Portal de prueba', description: 'Descripción' }, news: [] })
      case '/api/portal/news/noticia-%C3%A1': return data({ slug: 'noticia-á', title: 'Noticia válida', summary: 'Resumen', body: 'Contenido', published_at: timestamp })
      case '/api/portal/product-filters': return data({ years: [], product_types: [], research_lines: [], subject_areas: [] })
      case '/api/portal/products': return json(laravelPage([]))
      case '/api/portal/donation-campaign': return data(null)
      case '/api/institutional-settings': return data({ values: {}, version: 1 })
      case '/api/metrics/page-visits': return json({ count: 0 })
      case '/api/admin/reports': return data({ business: { academic_products_total: 1, published_products: 1, research_projects: 1, extension_records: 1, by_status: {}, by_type: [], by_year: [] } })
      default: return data([])
    }
  })
}

const callsFor = (state, path) => state.calls.filter((call) => call.path === path)
const pagesFor = (state, path) => callsFor(state, path).map((call) => call.page)
const visible = (locator) => locator.waitFor({ state: 'visible' })
const hidden = (locator) => locator.waitFor({ state: 'hidden' })
const fitViewport = async (page) => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
const named = (element, name) => element.getByRole('button', { name, exact: true })

async function navigate(page, name) {
  await visible(page.locator('.signed-in-shell'))
  const drawer = page.getByRole('button', { name: 'Abrir menú de trabajo' })
  if (await drawer.isVisible()) await drawer.click()
  await named(page.getByRole('navigation', { name: 'Navegación de trabajo' }), name).click()
}

async function verifyBackupHistory(page, state) {
  await navigate(page, 'Copias de prueba')
  const article = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Copia primera' }) })
  await named(article, 'Ver historial').click()
  const history = page.getByRole('region', { name: 'Historial de primera', exact: true })
  const pager = history.getByRole('navigation')
  await visible(pager.getByText('Página 1 de 2'))
  assert.equal(await history.getByText(/Descarga · Correcta/).count(), 20)

  await named(pager, 'Siguiente').click()
  await visible(history.getByRole('alert'))
  await visible(pager.getByText('Página 1 de 2'))
  assert.equal(await history.getByText(/Descarga · Correcta/).count(), 20)
  await named(history, 'Reintentar historial').click()
  await visible(pager.getByText('Página 2 de 2'))
  await visible(history.getByText(/Recuperación · Correcta/))
  assert(await named(pager, 'Siguiente').isDisabled())
  await named(pager, 'Anterior').click()
  await visible(pager.getByText('Página 1 de 2'))
  assert.deepEqual(pagesFor(state, '/api/admin/backups/primera/history'), [1, 2, 2, 1])

  const second = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Copia segunda' }) })
  await named(second, 'Ver historial').click()
  await visible(page.getByRole('region', { name: 'Historial de segunda' }).getByText('No hay eventos registrados para esta copia.'))
  assert.deepEqual(pagesFor(state, '/api/admin/backups/segunda/history'), [1])
  await hidden(history)

  const copiesPager = page.getByRole('navigation', { name: 'Páginas de copias', exact: true })
  await named(copiesPager, 'Siguiente').click()
  await visible(page.getByRole('button', { name: 'Reintentar copias' }))
  await visible(copiesPager.getByText('Página 1 de 2'))
  await named(page, 'Reintentar copias').click()
  await visible(copiesPager.getByText('Página 2 de 2'))
  await visible(page.getByRole('heading', { name: 'Copia antigua' }))
  assert.deepEqual(pagesFor(state, '/api/admin/backups'), [1, 2, 2])
  await fitViewport(page)
}

async function verifyGoalHistory(page, state) {
  await navigate(page, 'Campaña de digitalización')
  const history = page.getByRole('region', { name: 'Historial de cambios de meta' })
  const pager = history.getByRole('navigation')
  await named(pager, 'Siguiente').click()
  await visible(history.getByRole('alert').filter({ hasText: 'página 2' }))
  await visible(history.getByText('Cuenta n.º 11', { exact: false }))
  assert(await named(pager, 'Anterior').isDisabled())
  await named(history, 'Reintentar historial').click()
  await visible(pager.getByText('Página 2'))
  await visible(history.getByText('Cuenta n.º 12', { exact: false }))
  await named(pager, 'Siguiente').click()
  await visible(pager.getByText('Página 3'))
  assert(await named(pager, 'Siguiente').isDisabled())
  assert.deepEqual(pagesFor(state, '/api/admin/donation-campaign/goal-history'), [1, 2, 2, 3])
  await fitViewport(page)
}

async function verifyEditorialAndPublication(page, state) {
  await navigate(page, 'Catálogo de prueba')
  const priorCalls = state.calls.length
  const filesTrigger = named(page, 'Archivos e historial')
  await filesTrigger.click()
  const filesDialog = page.getByRole('dialog', { name: 'Archivos e historial' })
  const editorial = filesDialog.getByRole('region', { name: 'Documentos e historial de QA-009' })
  assert(await filesDialog.getByRole('heading', { name: 'Archivos e historial' }).evaluate((heading) => heading === document.activeElement))
  assert.equal(await named(filesDialog, 'Enviar a revisión').count(), 0)
  assert.equal(callsFor(state, '/api/catalog/products/9/publication').length, 0)
  await visible(editorial.getByText('Nota editorial de prueba'))
  await visible(named(editorial, 'Reintentar documentos'))
  await hidden(editorial.getByText('No hay documentos adjuntos.'))
  await fitViewport(page)

  state.filesFail = false
  await named(editorial, 'Reintentar documentos').click()
  await visible(editorial.getByText('fixture.pdf'))
  assert.equal(callsFor(state, '/api/catalog/products/9/history').length, 1, 'File retry must leave editorial history alone')
  await page.keyboard.press('Escape')
  await hidden(filesDialog)
  assert(await filesTrigger.evaluate((button) => button === document.activeElement))
  assert.deepEqual(state.calls.slice(priorCalls).filter(({ path, method }) => path.startsWith('/api/catalog/products/') && method !== 'GET'), [])

  await named(page, 'Publicación y versiones').click()
  const publicationDialog = page.getByRole('dialog', { name: 'Publicación y versiones' })
  const publication = publicationDialog.getByRole('region', { name: 'Publicación y versiones de QA-009' })
  await visible(publication.getByRole('alert'))
  await hidden(publication.getByText('Cargando publicación…'))
  state.publicationFail = false
  await named(publication, 'Reintentar publicación').click()
  await publication.getByText('Antes y después', { exact: true }).click()
  const comparison = publication.locator('details').filter({ has: page.getByText('Antes y después', { exact: true }) })
  for (const field of ['Carrera o unidad', 'Autoría', 'Año de producción', 'Resumen', 'Palabras clave', 'Tipo de producto', 'Línea de investigación', 'Área temática']) {
    await visible(comparison.getByText(field, { exact: true }))
  }
  await visible(comparison.getByText('Antes: Unidad anterior', { exact: true }))
  await visible(comparison.getByText('Después: Unidad actual', { exact: true }))
  assert.equal(await comparison.getByText('Título', { exact: true }).count(), 0)
  await publication.getByText('Evidencias de autorización (1) e historial de versiones').click()
  const event = publication.getByText(/Versión 2: Aprobado → Publicado · Cuenta #17/)
  await visible(event)
  assert.equal(await event.locator('time').getAttribute('datetime'), timestamp)
  assert.equal(await publication.getByText(/Versión #52/).count(), 0)
  await fitViewport(page)

  state.editorialFail = true
  await named(publicationDialog, 'Cerrar').click()
  await filesTrigger.click()
  await visible(editorial.getByText('fixture.pdf'))
  await visible(named(editorial, 'Reintentar historial editorial'))
  await hidden(editorial.getByText('Todavía no hay movimientos editoriales.'))
  state.editorialFail = false
  state.editorialEmpty = true
  await named(editorial, 'Reintentar historial editorial').click()
  await visible(editorial.getByText('Todavía no hay movimientos editoriales.'))
  await named(filesDialog, 'Cerrar').click()
  await hidden(filesDialog)
}

async function verifySignout(page, state) {
  const open = async () => {
    const menuToggle = page.getByRole('button', { name: 'Abrir menú de trabajo' })
    if (await menuToggle.isVisible()) await menuToggle.click()
    await named(page, 'Cerrar sesión').click()
  }
  state.logoutStatuses = [503, 419, 200]
  await open()
  const alert = page.getByRole('alert').filter({ hasText: 'No se pudo confirmar el cierre de sesión.' })
  await visible(alert)
  await visible(page.locator('.signed-in-shell'))
  if (await named(page, 'Cerrar menú').isVisible()) {
    await named(page, 'Cerrar menú').click()
    await visible(alert)
    await fitViewport(page)
  }
  await named(page, 'Reintentar cierre de sesión').click()
  await visible(alert)
  assert.equal(callsFor(state, '/api/logout').length, 2)
  assert.equal(callsFor(state, '/api/user').length, 2, 'A 419 alone cannot establish expiry')
  await named(page, 'Reintentar cierre de sesión').click()
  await visible(page.locator('.portal-shell'))
  assert.equal(callsFor(state, '/api/logout').length, 3)
  assert.equal(callsFor(state, '/sanctum/csrf-cookie').length, 2, 'Retry after a stale CSRF token must refresh it')
}

async function verifyDirectReturn(page, state) {
  state.identity = teacher
  for (const [url, title, tab] of [
    ['/research/projects/9', research.title, 'Investigación'],
    ['/extension/records/9', extension.title, 'Extensión y vinculación'],
  ]) {
    await page.goto(`${origin}/portal`)
    await page.goto(`${origin}${url}`)
    await visible(page.getByRole('heading', { name: title, exact: true }))
    await page.getByRole('link', { name: 'Volver a módulos académicos' }).click()
    await visible(page.getByRole('button', { name: tab, exact: true, pressed: true }))
    await visible(page.getByRole('heading', { name: title, exact: true }))
    await fitViewport(page)
  }
}

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4181', '--strictPort'], { stdio: 'ignore' })
let browser
try {
  for (let attempt = 0; attempt < 100; attempt++) {
    assert.equal(server.exitCode, null, 'Isolated preview exited before becoming ready')
    try { if ((await fetch(origin)).ok) break } catch { /* Wait for the isolated preview. */ }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE })
  for (const viewport of [{ viewport: { width: 1440, height: 960 } }, { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }]) {
    const context = await browser.newContext({ ...viewport, serviceWorkers: 'block' })
    const page = await context.newPage()
    page.setDefaultTimeout(6000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const state = {
      identity: admin, calls: [], logoutStatuses: [], backupListFails: 1, backupHistoryFails: 1,
      goalHistoryFails: 1, filesFail: true, publicationFail: true,
    }
    await installFixture(context, state)
    await page.goto(origin)
    await verifyBackupHistory(page, state)
    await verifyGoalHistory(page, state)
    await verifyEditorialAndPublication(page, state)
    await verifySignout(page, state)
    state.calls = []
    assert((await page.goto(`${origin}/news/%ZZ`)).ok(), 'Vite must serve the SPA for a malformed news slug')
    await visible(page.getByRole('heading', { name: 'Noticia no disponible' }))
    await visible(page.getByRole('link', { name: 'Volver al portal' }))
    assert(!state.calls.some(({ path }) => path.startsWith('/api/portal/news/')), 'Malformed slug must not reach the news API')
    await page.goto(`${origin}/news/noticia-%C3%A1`)
    await visible(page.getByRole('heading', { name: 'Noticia válida' }))
    await verifyDirectReturn(page, state)
    state.logoutStatuses = [419]
    state.expired = true
    const drawer = page.getByRole('button', { name: 'Abrir menú de trabajo' })
    if (await drawer.isVisible()) await drawer.click()
    await named(page, 'Cerrar sesión').click()
    await visible(page.locator('.portal-shell'))
    assert.deepEqual(errors, [], 'No uncaught browser errors')
    console.log(`PASS: all eight recovery regressions at ${JSON.stringify(page.viewportSize())}`)
    await context.close()
  }
} finally {
  await browser?.close()
  server.kill()
}
