import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright'

const server = spawn('npm', ['run', 'preview', '--', '--host', '127.0.0.1'], { stdio: 'ignore' })
const origin = 'http://127.0.0.1:4173'
let browser
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(origin)).ok) break } catch { /* Wait for isolated preview. */ }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const settings = { version: 1, values: { name: 'Universidad de prueba', faculty: 'Facultad de prueba', career: 'Carrera de prueba', description: 'Repositorio institucional de prueba.', address: 'Dirección verificada', phone: '123456', email: '', website: 'https://example.test', public_policy: '' } }
  const menu = [{ id: 1, route_key: 'audit', label: 'Bitácora de acciones', sort_order: 10, is_visible: true, roles: ['administrator'] }, { id: 2, route_key: 'backups', label: 'Copias y recuperación', sort_order: 20, is_visible: true, roles: ['administrator'] }]
  const backups = []
  const id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
  const calls = []
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }))
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    const body = request.postData() ? request.postDataJSON() : null
    calls.push({ path, body, query: url.search })
    let result = { data: [] }
    if (path === '/api/user') result = { data: { id: 1, name: 'Administración de prueba', role: 'administrator', email: 'admin@example.test' } }
    else if (path === '/api/navigation-menu') result = { data: menu.filter((item) => item.is_visible) }
    else if (path === '/api/admin/reports') result = { data: { business: { academic_products_total: 0, published_products: 0, research_projects: 0, extension_records: 0, by_status: {}, by_year: [] } } }
    else if (path === '/api/institutional-settings' || path === '/api/admin/institutional-settings') {
      if (request.method() === 'PATCH') { Object.assign(settings.values, body.values); settings.version++ }
      result = { data: settings }
    } else if (path === '/api/admin/navigation') result = { data: menu, protected_entry: 'settings' }
    else if (path === '/api/admin/navigation/1') { Object.assign(menu[0], body); result = { data: menu[0] } }
    else if (path === '/api/admin/action-audits') result = { data: { data: [{ id: 1, actor_id: 1, action: 'updated', target_type: 'institutional_settings', target_id: '1', outcome: 'success', correlation_id: id, before: '{"version":1}', after: '{"version":2}', created_at: '2026-11-17T12:00:00Z' }], last_page: 1 }, retention_days: 365 }
    else if (path === '/api/admin/reauthenticate') result = { message: 'Contraseña confirmada durante cinco minutos.' }
    else if (path === '/api/admin/backups') {
      if (request.method() === 'POST') backups.unshift({ id, status: 'ready', driver: 'pgsql', size_bytes: 1024, created_at: '2026-11-17T12:00:00Z' })
      result = { data: { data: backups, last_page: 1 }, recovery_enabled: true }
    } else if (path.endsWith('/restore')) {
      assert.equal(body.confirmation, `RECUPERAR ${id}`)
      result = { data: { target: 'p2_recovery_fixture', isolated: true, accounts_disabled: true, files_verified: 1, rows: { academic_products: 1 }, operation_id: id } }
    } else if (path.endsWith('/download')) return route.fulfill({ body: 'encrypted-fixture', headers: { 'Content-Type': 'application/octet-stream' } })
    else if (path.endsWith('/history')) result = { data: { data: [{ id: 1, operation: 'restore', outcome: 'success', created_at: '2026-11-17T12:00:00Z', verification: null }] } }
    else if (path.endsWith('/page-visits')) result = { count: 0 }
    await route.fulfill({ json: result })
  })
  await page.goto(origin)
  const nav = page.locator('.signed-in-sidebar--desktop').getByRole('navigation', { name: 'Navegación de trabajo' })
  await nav.getByRole('button', { name: 'Configuración', exact: true }).click()
  await page.getByLabel('Nombre institucional', { exact: true }).fill('Institución actualizada')
  await page.getByLabel('Carrera', { exact: true }).fill('Carrera actualizada')
  await page.getByRole('button', { name: 'Guardar datos institucionales' }).click()
  await page.getByText('Datos institucionales actualizados.', { exact: true }).waitFor()
  await page.getByRole('img', { name: 'Logo de Carrera actualizada' }).waitFor()
  await page.getByRole('tab', { name: 'Menú por perfiles' }).click()
  const menuRow = page.locator('form').filter({ has: page.getByRole('heading', { name: 'audit', exact: true }) })
  await menuRow.getByLabel('Etiqueta', { exact: true }).fill('Acciones verificadas')
  await menuRow.getByRole('button', { name: 'Guardar entrada audit' }).click()
  await nav.getByRole('button', { name: 'Acciones verificadas', exact: true }).waitFor()
  await page.screenshot({ path: '/tmp/p2-settings-desktop.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Settings must fit mobile width')
  await page.screenshot({ path: '/tmp/p2-settings-mobile.png', fullPage: true })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await nav.getByRole('button', { name: 'Acciones verificadas', exact: true }).click()
  await page.getByLabel('Número de cuenta que realizó la acción').fill('1')
  await page.getByRole('button', { name: 'Filtrar bitácora' }).click()
  await page.getByRole('cell', { name: 'Completada', exact: true }).waitFor()
  assert(calls.some((call) => call.path === '/api/admin/action-audits' && call.query.includes('actor_id=1')))
  await nav.getByRole('button', { name: 'Copias y recuperación', exact: true }).click()
  await page.getByLabel('Contraseña actual', { exact: true }).fill('Fixture-only-password')
  await page.getByRole('button', { name: 'Confirmar contraseña', exact: true }).click()
  await page.getByText('Contraseña confirmada durante cinco minutos.', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Crear copia cifrada', exact: true }).click()
  await page.getByText('Copia cifrada creada y verificada.', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Elegir para recuperación', exact: true }).click()
  await page.getByLabel(`Escriba RECUPERAR ${id}`, { exact: true }).fill(`RECUPERAR ${id}`)
  await page.getByRole('button', { name: 'Iniciar validación aislada', exact: true }).click()
  await page.getByRole('heading', { name: 'Resultado de validación', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Ver historial', exact: true }).click()
  await page.getByText(/Recuperación · Correcta/).first().waitFor()
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar copia cifrada', exact: true }).click()
  assert.equal((await downloadEvent).suggestedFilename(), `${id}.p2backup`)
  await page.screenshot({ path: '/tmp/p2-backups-desktop.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Backup workflow must fit mobile width')
  await page.screenshot({ path: '/tmp/p2-backups-mobile.png', fullPage: true })
  assert.equal(errors.length, 0, errors.join('\n'))
  console.log('PASS: institutional update/provider refresh, menu edit/cache invalidation/fixed settings entry, audit filters, backup reauthentication/create/download/typed isolated recovery/history, desktop/mobile overflow; mocked API fixture.')
} finally {
  await browser?.close()
  server.kill()
}
