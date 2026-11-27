import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { chromium } from 'playwright'

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--strictPort'], { stdio: 'ignore' })
const origin = 'http://127.0.0.1:4173'
const screenshots = process.env.SCREENSHOT_DIR
let browser
try {
  for (let attempt = 0; attempt < 100; attempt++) {
    try { if ((await fetch(origin)).ok) break } catch { /* Wait for isolated preview. */ }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
  const errors = []
  const calls = []
  page.on('pageerror', (error) => errors.push(error.message))
  const master = { id: 1, name: 'Titular del sistema', role: 'administrator', email: 'master@example.test', is_active: true }
  const staff = { id: 2, name: 'Personal de prueba', role: 'administrative_staff', email: 'staff@example.test', is_active: true }
  const teacher = { id: 3, name: 'Docente de prueba', role: 'teacher', email: 'teacher@example.test', is_active: true }
  const student = { id: 4, name: 'Estudiante de prueba', role: 'student', email: 'student@example.test', is_active: true }
  const queueItem = { id: 10, code: 'AP-FIXTURE', title: 'Versión enviada', authors: ['Autora de prueba'], status: 'in_review', submitted_at: null, review_release_id: 14 }
  const initialItem = { ...queueItem, id: 11, code: 'AP-INITIAL', title: 'Primer producto aprobado', status: 'approved', review_release_id: null }
  let queue = [queueItem, initialItem]
  let initialAuthorized = false
  let current = staff
  let menuAvailable = true
  let auditAvailable = false
  let versionPublished = false
  let extensionTypeActive = true
  // Include every privileged destination to prove UI authorization is independent of configuration.
  const menu = ['users', 'reports', 'audit', 'catalog', 'news-admin', 'research-extension', 'settings', 'backups']
    .map((route_key, index) => ({ route_key, sort_order: index, label: ['Cuentas de usuario', 'Informes', 'Bitácora', 'Catálogo académico', 'Noticias', 'Investigación y extensión', 'Configuración', 'Respaldos'][index] }))
  const aggregate = { business: { academic_products_total: 1, published_products: 1, research_projects: 0, extension_records: 0, by_status: { published: 1 }, by_type: [], by_year: [] }, access: { accepted_logins: 4, failed_logins: 2, page_visits: {}, most_viewed_products: [], most_downloaded_products: [] } }
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }))
  await page.route('**/api/**', (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const method = request.method()
    calls.push({ path, method, role: current.role })
    if (path === '/api/user') return current.is_active ? route.fulfill({ json: { data: current } }) : route.fulfill({ status: 401 })
    if (path === '/api/navigation-menu') return menuAvailable ? route.fulfill({ json: { data: menu } }) : route.fulfill({ status: 503 })
    if (path === '/api/admin/reports') return route.fulfill({ json: { data: aggregate } })
    if (path === '/api/admin/news' && method === 'GET') return route.fulfill({ json: { data: [] } })
    if (path === '/api/admin/users') return route.fulfill({ json: { data: [master, staff, teacher] } })
    if (path === '/api/admin/catalog/review-queue') return route.fulfill({ json: { data: queue, meta: { current_page: 1, last_page: 1, total: queue.length } } })
    const evidence = path.match(/^\/api\/admin\/catalog\/products\/(10|11)\/review-evidence$/)
    if (evidence) {
      const product = queue.find(({ id }) => id === Number(evidence[1]))
      assert(product)
      return route.fulfill({ json: { data: {
        metadata: { title: product.title, summary: 'Resumen enviado para evaluación.', authors: product.authors, career_unit: 'Administración de Empresas', production_year: 2025, keywords: ['evaluación'] },
        file: { id: product.id === 10 ? 17 : 18, original_name: product.id === 10 ? 'version-revisada.pdf' : 'producto-inicial.pdf', size_bytes: 1000 },
        authorization: product.id === 10 || initialAuthorized ? { access_mode: 'restricted', declaration_version: 'provisional-v1' } : null,
      } } })
    }
    if (path === '/api/admin/catalog/products/10/review-evidence/17/download') return route.fulfill({ body: 'fixture', headers: { 'Content-Disposition': 'attachment; filename=version-revisada.pdf' } })
    if (path === '/api/admin/catalog/products/10/releases/14/review/approve' && method === 'POST') {
      assert.equal(request.postDataJSON().note, 'Revisión completada')
      queue = [{ ...queueItem, status: 'approved' }, initialItem]
      return route.fulfill({ json: { data: { id: 14, status: 'approved' } } })
    }
    if (method === 'POST' && path === '/api/admin/catalog/products/10/releases/14/review/publish') {
      assert.equal(queue.find(({ id }) => id === 10)?.status, 'approved')
      queue = queue.filter(({ id }) => id !== 10)
      versionPublished = true
      return route.fulfill({ json: { data: { id: 14, status: 'published' } } })
    }
    if (method === 'POST' && path === '/api/admin/catalog/products/11/publish') {
      assert(initialAuthorized)
      queue = queue.filter(({ id }) => id !== 11)
      return route.fulfill({ json: { data: { id: 11, status: 'published' } } })
    }
    if (path === '/api/admin/action-audits') {
      if (!auditAvailable) {
        auditAvailable = true
        return route.fulfill({ status: 503 })
      }
      return route.fulfill({ json: { data: { data: [
        ...(versionPublished ? [{ id: 9, action: 'POST api/admin/catalog/products/{product}/releases/{release}/review/publish', actor_id: staff.id, target_id: '10', target_type: 'academic_products', outcome: 'success', created_at: '2026-11-25T12:00:00Z' }] : []),
        { id: 8, action: 'POST api/admin/catalog/products/{product}/approve', actor_id: staff.id, target_id: '10', target_type: 'academic_products', outcome: 'success', created_at: null },
        { id: 7, action: 'PATCH api/admin/users/{user}', actor_id: staff.id, actor_current_name: staff.name, target_id: '3', target_current_label: teacher.name, target_type: 'users', outcome: 'success', created_at: '2026-11-25T12:00:00Z' },
      ], last_page: 1 }, retention_days: 365 } })
    }
    if (path === '/api/admin/catalog/taxonomies/product-types') return route.fulfill({ json: { data: [{ id: 1, name: 'Artículo académico', group: 'academic', is_active: true }] } })
    if (path === '/api/admin/catalog/taxonomies/research-lines') return route.fulfill({ json: { data: [{ id: 2, name: 'Transformación digital', is_active: true }] } })
    if (path === '/api/admin/catalog/taxonomies/subject-areas') return route.fulfill({ json: { data: [{ id: 3, name: 'Finanzas y contabilidad', is_active: true }] } })
    if (path === '/api/admin/extension/types/4' && method === 'PATCH') {
      extensionTypeActive = request.postDataJSON().is_active
      return route.fulfill({ json: { data: { id: 4, name: 'Consultoría', is_active: extensionTypeActive } } })
    }
    if (path === '/api/admin/extension/types') return route.fulfill({ json: { data: [{ id: 4, name: 'Consultoría', is_active: extensionTypeActive }] } })
    if (path === '/api/institutional-settings') return route.fulfill({ json: { data: { version: 1, values: {} } } })
    if (path === '/api/metrics/page-visits') return route.fulfill({ json: { count: 0 } })
    return route.fulfill({ status: 403, json: { message: 'No autorizado.' } })
  })

  const nav = page.locator('.signed-in-sidebar--desktop').getByRole('navigation', { name: 'Navegación de trabajo' })
  const dashboard = page.getByRole('heading', { name: 'Estado del repositorio' })
  await page.goto(origin)
  await dashboard.waitFor()
  await nav.getByRole('button', { name: 'Informes', exact: true }).waitFor()
  assert.equal(await nav.getByRole('button').count(), 8)
  assert.equal(await page.getByRole('button', { name: /Configuración|Respaldos|Campaña de digitalización/ }).count(), 0)
  await nav.getByRole('button', { name: 'Catálogo académico' }).click()
  await page.getByText('Transformación digital', { exact: true }).waitFor()
  await page.getByText('Finanzas y contabilidad', { exact: true }).waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Productos registrados' }).count(), 0)
  if (screenshots) await page.screenshot({ path: join(screenshots, 'p2-staff-catalog.png'), fullPage: true })
  await nav.getByRole('button', { name: 'Investigación y extensión' }).click()
  await page.getByRole('heading', { name: 'Tipos de extensión y vinculación' }).waitFor()
  await page.getByText('Consultoría', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Deshabilitar', exact: true }).click()
  await page.getByText('Deshabilitado', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: /Crear o continuar actividad|Crear o continuar proyecto/ }).count(), 0)
  if (screenshots) await page.screenshot({ path: join(screenshots, 'p2-staff-extension.png'), fullPage: true })
  const newsResponse = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/admin/news' && response.ok())
  await nav.getByRole('button', { name: 'Noticias', exact: true }).click()
  await page.getByRole('heading', { name: 'Noticias', exact: true }).waitFor()
  await newsResponse
  await nav.getByRole('button', { name: 'Panel general', exact: true }).click()
  await page.getByRole('button', { name: 'Ver informes' }).click()
  await page.getByRole('heading', { name: 'Accesos institucionales' }).waitFor()
  assert.equal(await page.getByText(/Dirección IP|Bitácora de inicios|Exportar CSV/).count(), 0)
  await nav.getByRole('button', { name: 'Bitácora' }).click()
  await page.getByRole('heading', { name: 'Bitácora de acciones' }).waitFor()
  await page.getByRole('button', { name: 'Reintentar bitácora' }).click()
  await page.getByText('Fecha no disponible').waitFor()
  await page.getByText(`Cuenta n.º ${staff.id}`, { exact: true }).waitFor()
  await page.getByText(/Cuenta institucional n.º 3 · Nombre o título actual: Docente de prueba/).waitFor()
  assert.equal(await page.getByText(master.name).count(), 0)
  assert(await page.getByLabel('Código de acción (opcional)').isVisible())
  await page.reload()
  await page.getByText('Fecha no disponible').waitFor()
  if (screenshots) await page.screenshot({ path: join(screenshots, 'p2-staff-audit.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Audit should fit the mobile viewport')
  if (screenshots) await page.screenshot({ path: join(screenshots, 'p2-staff-audit-mobile.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 1000 })

  await nav.getByRole('button', { name: 'Cuentas de usuario' }).click()
  const teacherRow = page.getByRole('row', { name: /Docente de prueba/ })
  await teacherRow.waitFor()
  assert.equal(await page.getByRole('row', { name: /Titular del sistema|Personal de prueba/ }).count(), 0)
  await teacherRow.getByRole('button', { name: 'Editar' }).click()
  assert.equal(await page.getByLabel('Correo electrónico', { exact: true }).getAttribute('readonly'), '')
  assert.equal(await page.getByLabel('Nueva contraseña (opcional)', { exact: true }).count(), 0)
  await page.getByRole('button', { name: 'Volver al listado' }).click()
  await page.getByRole('button', { name: 'Crear o continuar cuenta' }).click()
  assert.deepEqual(await page.getByLabel('Perfil', { exact: true }).locator('option').evaluateAll((options) => options.map((option) => option.value)), ['student', 'teacher'])

  await nav.getByRole('button', { name: 'Revisión editorial' }).click()
  const reviewRow = (title) => page.locator('.review-queue-list > li').filter({ has: page.getByRole('heading', { name: title }) })
  const versionRow = reviewRow(queueItem.title)
  const initialRow = reviewRow(initialItem.title)
  await versionRow.getByRole('button', { name: 'Ver evidencia' }).click()
  await page.getByText('Autorización registrada: acceso restringido.').waitFor()
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Descargar documento' }).click()
  assert.equal((await download).suggestedFilename(), 'version-revisada.pdf')
  assert.equal(await page.getByRole('button', { name: /Publicar|Retirar|Adjuntar|Enviar a revisión/ }).count(), 0)
  if (screenshots) await page.screenshot({ path: join(screenshots, 'p2-role-review-desktop.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Review evidence should fit the mobile viewport')
  await page.getByRole('button', { name: 'Apariencia', exact: true }).click()
  await page.getByText('Noche', { exact: true }).click()
  await page.getByRole('button', { name: 'Cerrar preferencias de apariencia' }).click()
  if (screenshots) await page.screenshot({ path: join(screenshots, 'p2-role-review-mobile.png'), fullPage: true })
  await page.getByRole('button', { name: 'Abrir menú de trabajo' }).click()
  const drawer = page.getByRole('dialog', { name: 'Menú de trabajo' })
  await drawer.getByRole('button', { name: 'Revisión editorial' }).waitFor()
  assert.equal(await drawer.getByRole('button', { name: /Configuración|Respaldos/ }).count(), 0)
  await page.keyboard.press('Escape')
  await page.getByLabel('Observación o nota').fill('Revisión completada')
  await page.getByRole('button', { name: 'Aprobar' }).click()
  await page.getByText('El envío quedó aprobado y pendiente de publicación.').waitFor()
  await versionRow.getByText('Aprobado · Pendiente de publicación').waitFor()
  assert.equal(await versionRow.getByRole('button', { name: /Observar|Rechazar|Aprobar|Retirar/ }).count(), 0)
  await versionRow.getByRole('button', { name: 'Ver evidencia' }).click()
  await versionRow.getByText('Autorización registrada: acceso restringido.').waitFor()
  assert.equal(await versionRow.getByRole('link', { name: 'Descargar documento' }).count(), 0)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Publication controls should fit the mobile viewport')
  if (screenshots) await page.screenshot({ path: join(screenshots, 'staff-approved-version-mobile.png'), fullPage: true })
  await versionRow.getByRole('button', { name: 'Publicar nueva versión' }).click()
  await page.getByRole('status').filter({ hasText: 'La nueva versión quedó publicada.' }).waitFor()
  await versionRow.waitFor({ state: 'hidden' })

  await page.setViewportSize({ width: 1440, height: 1000 })
  await initialRow.getByRole('button', { name: 'Ver evidencia' }).click()
  await initialRow.getByText('No consta una autorización vigente', { exact: false }).waitFor()
  const publishInitial = initialRow.getByRole('button', { name: 'Publicar producto' })
  assert(await publishInitial.isDisabled())
  initialAuthorized = true
  await initialRow.getByRole('button', { name: 'Cerrar evidencia' }).click()
  await initialRow.getByRole('button', { name: 'Ver evidencia' }).click()
  await initialRow.getByText('Autorización registrada: acceso restringido.').waitFor()
  if (screenshots) await page.screenshot({ path: join(screenshots, 'staff-approved-product-desktop.png'), fullPage: true })
  await publishInitial.click()
  await page.getByRole('status').filter({ hasText: 'El producto quedó publicado.' }).waitFor()
  await initialRow.waitFor({ state: 'hidden' })

  for (const path of ['/research/projects/17', '/extension/records/17', '/admin/backups', '/admin/settings', '/admin/catalog', '/admin/donation-campaign']) {
    await page.goto(`${origin}${path}`)
    await dashboard.waitFor()
  }
  menuAvailable = false
  await page.reload()
  await dashboard.waitFor()
  assert.equal(await nav.getByRole('button').count(), 2)
  await page.goto(`${origin}/admin/audit`)
  await page.getByRole('row', { name: /Publicó una nueva versión/ }).waitFor()
  const staffAllowed = /^\/api\/(?:user|navigation-menu|institutional-settings|metrics\/page-visits|admin\/(?:news|reports|users|action-audits|extension\/types(?:\/4)?|catalog\/(?:taxonomies\/(?:product-types|research-lines|subject-areas)|review-queue|products\/(?:10\/(?:review-evidence(?:\/17\/download)?|releases\/14\/review\/(?:approve|publish))|11\/(?:review-evidence|publish)))))$/
  assert.deepEqual(calls.filter(({ path, role }) => role === 'administrative_staff' && !staffAllowed.test(path)), [], 'Staff must not call privileged APIs')

  current = master
  menuAvailable = true
  await page.goto(origin)
  await nav.getByRole('button', { name: 'Configuración', exact: true }).waitFor()
  await nav.getByRole('button', { name: 'Respaldos', exact: true }).waitFor()
  await nav.getByRole('button', { name: 'Campaña de digitalización', exact: true }).waitFor()
  await nav.getByRole('button', { name: 'Cuentas de usuario' }).click()
  const masterRow = page.getByRole('row', { name: /Titular del sistema/ })
  await masterRow.getByText('Superadministrador').waitFor()
  assert.equal(await masterRow.getByRole('button').count(), 0)
  await page.getByRole('button', { name: 'Crear o continuar cuenta' }).click()
  assert.deepEqual(await page.getByLabel('Perfil', { exact: true }).locator('option').evaluateAll((options) => options.map((option) => option.value)), ['student', 'teacher', 'administrative_staff'])
  for (const identity of [student, { ...staff, is_active: false }]) {
    current = identity
    const requestsBefore = calls.length
    const session = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/user')
    await page.goto(origin)
    assert.equal((await session).status(), identity.is_active ? 200 : 401)
    await page.getByRole('heading', { name: identity.is_active ? 'Hola, Estudiante.' : 'Investigación que transforma nuestro entorno.' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Revisión editorial' }).count(), 0)
    assert.equal(await page.getByRole('heading', { name: 'Cola de revisión' }).count(), 0)
    assert.equal(await page.getByRole('button', { name: /Publicar/ }).count(), 0)
    assert(!calls.slice(requestsBefore).some(({ path }) => path.startsWith('/api/admin/catalog/')))
  }
  assert.deepEqual(errors, [])
  console.log('PASS: staff classification-only workspaces, campaign denial, news, accounts, aggregate reports, audit retry and reload, scoped editorial evidence, approval and both publication flows; student/inactive denial; master navigation and accounts; desktop and mobile.')
} finally {
  await browser?.close()
  server.kill()
}
