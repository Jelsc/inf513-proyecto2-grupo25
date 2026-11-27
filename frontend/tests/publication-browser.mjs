import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright'

// UI contract fixture only. Backend feature tests exercise the real API/database.
const origin = 'http://127.0.0.1:4193'
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4193', '--strictPort'], { stdio: 'ignore' })
let browser
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(origin)).ok) break } catch { /* Wait for the isolated preview. */ }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('pageerror', (error) => { errors.push(error.message); console.error('Browser fixture error:', error.message) })
  let identity = null
  const meta = { title: 'Publicación académica original', summary: 'Resumen académico de la publicación original.', authors: ['Autora original'], keywords: ['investigación'], career_unit: 'Administración de Empresas', production_year: 2025, product_type_id: 1, research_line_id: 1, subject_area_id: 1 }
  const taxonomy = { id: 1, name: 'Investigación', group: 'research', is_active: true }
  const product = { id: 1, code: 'AP-BROWSER-FIXTURE', owner_id: 1, product_type: taxonomy, research_line: taxonomy, subject_area: taxonomy, ...meta, authors: [{ id: 1, name: 'Autora original', position: 1 }], status: 'published', submitted_at: null, approved_at: null, published_at: '2026-11-16T12:00:00Z', active_files_count: 1, created_at: '2026-11-16T12:00:00Z', updated_at: '2026-11-16T12:00:00Z' }
  const lifecycle = { releases: [{ id: 1, number: 1, status: 'published', metadata: { ...meta }, primary_file_id: 1, access_mode: 'public', updated_at: product.updated_at }], requests: [], authorizations: [], events: [], declaration: 'Declaración provisional de autoridad de todas las personas titulares. Metadatos públicos.', declaration_version: 'provisional-v1', metadata: { ...meta }, current_release_id: 1, revision: 0, taxonomies: { product_type_id: [taxonomy], research_line_id: [taxonomy], subject_area_id: [taxonomy] } }
  const calls = []
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }))
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const method = request.method()
    const body = request.headers()['content-type']?.includes('application/json') ? request.postDataJSON() : null
    calls.push({ path, method, body })
    let result = { data: [] }
    if (path === '/api/user') {
      if (!identity) return route.fulfill({ status: 401, json: { message: 'Necesita iniciar sesión.' } })
      result = { data: identity }
    } else if (path === '/api/navigation-menu') result = { data: [{ route_key: 'catalog', label: 'Catálogo académico', sort_order: 1 }] }
    else if (path === '/api/catalog/taxonomies') result = { data: { product_types: [taxonomy], research_lines: [taxonomy], subject_areas: [taxonomy] } }
    else if (path.includes('/admin/catalog/taxonomies/')) result = { data: [taxonomy] }
    else if (path === '/api/catalog/products') result = { data: [product], meta: { current_page: 1, last_page: 1, per_page: 12, total: 1 } }
    else if (path === '/api/research/projects' || path === '/api/extension/records') result = { data: [], meta: { total: 0 } }
    else if (path === '/api/admin/reports') result = { data: { business: { academic_products_total: 1, published_products: 1, research_projects: 0, extension_records: 0, by_status: { published: 1 }, by_year: [] } } }
    else if (path.endsWith('/publication')) result = { data: lifecycle }
    else if (path.endsWith('/files') || path.endsWith('/history')) result = { data: [] }
    else if (path.endsWith('/releases') && method === 'POST') {
      lifecycle.releases.unshift({ id: 2, number: 2, status: 'draft', metadata: { ...meta }, primary_file_id: null, access_mode: 'restricted', updated_at: 'candidate-1' })
    } else if (path.endsWith('/releases/2') && method === 'PATCH') {
      Object.assign(lifecycle.releases[0].metadata, body)
      lifecycle.releases[0].updated_at = 'candidate-2'
    } else if (path.endsWith('/releases/2/file')) lifecycle.releases[0].primary_file_id = 2
    else if (path.endsWith('/authorization')) lifecycle.authorizations.push({ id: 1, actor_id: 1, access_mode: body.access_mode, declaration_version: 'provisional-v1', created_at: '2026-11-16T12:00:00Z' })
    else if (path.endsWith('/releases/2/submit')) lifecycle.releases[0].status = 'in_review'
    else if (path.endsWith('/releases/2/approve')) lifecycle.releases[0].status = 'approved'
    else if (path.endsWith('/releases/2/publish')) {
      lifecycle.releases[0].status = 'published'; lifecycle.releases[1].status = 'superseded'; lifecycle.current_release_id = 2
      product.title = lifecycle.releases[0].metadata.title
    } else if (path.endsWith('/forgot-password')) result = { message: 'Si la cuenta está habilitada, recibirá instrucciones para restablecer la contraseña.' }
    else if (path.endsWith('/reset-password')) result = { message: 'Contraseña actualizada. Inicie sesión nuevamente.' }
    else if (path.endsWith('/page-visits')) result = { count: 0 }
    await route.fulfill({ json: result })
  })

  await page.goto(`${origin}/forgot-password`)
  await page.getByLabel('Correo electrónico', { exact: true }).fill('member@example.test')
  await page.getByRole('button', { name: 'Solicitar enlace' }).click()
  await page.getByRole('status').filter({ hasText: 'Si la cuenta' }).waitFor()
  await page.screenshot({ path: '/tmp/p2-recovery-desktop.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: '/tmp/p2-recovery-mobile.png', fullPage: true })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Recovery must fit mobile width')
  await page.goto(`${origin}/reset-password?token=fixture&email=member%40example.test`)
  await page.getByLabel('Nueva contraseña', { exact: true }).fill('Strong-Password123!')
  await page.getByLabel('Confirmar contraseña').fill('Strong-Password123!')
  await page.getByRole('button', { name: 'Guardar contraseña' }).click()
  await page.getByRole('status').filter({ hasText: 'Contraseña actualizada' }).waitFor()

  identity = { id: 1, name: 'Docente de prueba', role: 'teacher', email: 'member@example.test' }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(origin)
  await page.getByRole('button', { name: 'Catálogo académico', exact: true }).click()
  await page.getByRole('button', { name: 'Publicación y versiones', exact: true }).click()
  await page.getByRole('dialog', { name: 'Publicación y versiones', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Crear nueva versión', exact: true }).click()
  const editor = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Metadatos de la versión candidata' }) })
  await editor.getByLabel('Título', { exact: true }).fill('Segunda versión académica')
  await editor.getByRole('button', { name: 'Guardar metadatos' }).click()
  await page.getByText('La operación quedó registrada.', { exact: true }).waitFor()
  await page.getByLabel('Documento de la nueva versión', { exact: true }).setInputFiles({ name: 'version.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF fixture') })
  await page.getByRole('button', { name: 'Adjuntar documento de versión' }).click()
  await page.getByText('La operación quedó registrada.', { exact: true }).waitFor()
  await page.getByLabel('Acepto esta declaración', { exact: false }).check()
  await page.getByRole('button', { name: 'Registrar autorización' }).click()
  await page.getByText('La operación quedó registrada.', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Enviar versión a revisión' }).click()
  await page.getByText('La operación quedó registrada.', { exact: true }).waitFor()
  assert.equal(lifecycle.releases[0].status, 'in_review')
  assert.equal(product.title, 'Publicación académica original', 'Candidate edits must not change the public product')
  await page.screenshot({ path: '/tmp/p2-candidate-desktop.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: '/tmp/p2-candidate-mobile.png', fullPage: true })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Candidate workspace must fit mobile width')

  identity = { id: 2, name: 'Administración de prueba', role: 'administrator', email: 'admin@example.test' }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.reload()
  await page.getByRole('button', { name: 'Catálogo académico', exact: true }).click()
  await page.getByRole('button', { name: 'Publicación y versiones', exact: true }).click()
  await page.getByRole('button', { name: 'Aprobar versión', exact: true }).click()
  await page.getByRole('button', { name: 'Publicar nueva versión', exact: true }).click()
  await page.getByText('La operación quedó registrada.', { exact: true }).waitFor()
  assert.equal(product.title, 'Segunda versión académica')
  assert.equal(lifecycle.releases[1].metadata.title, 'Publicación académica original')
  assert(calls.some((call) => call.path.endsWith('/authorization') && call.body.release_id === 2 && call.body.accepted))
  assert.equal(errors.length, 0, errors.join('\n'))
  console.log('PASS: recovery/reset, candidate edit/upload/authorization/submit, admin approve/publish, stable prior metadata, desktop/mobile overflow, no browser errors (API fixture).')
} finally {
  await browser?.close()
  server.kill()
}
