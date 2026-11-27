import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright'

const origin = 'http://127.0.0.1:4173'
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--strictPort'], { stdio: 'ignore' })
const publicEndpoint = '/api/portal/donation-campaign'
const adminEndpoint = '/api/admin/donation-campaign'
const screenshots = process.env.SCREENSHOT_DIR
let browser
try {
  let ready = false
  for (let attempt = 0; attempt < 100 && !ready; attempt++) {
    try { ready = (await fetch(origin)).ok } catch { /* Wait for the loopback preview. */ }
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert(ready, 'Preview did not start')
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors = []
  let role
  let checkoutCount = 0
  let goalChanges = []
  let campaign = { status: 'draft', purpose: null, goal_minor: null, currency: 'usd', confirmed_minor: 0, checkout_available: false, min_minor: 100, max_minor: 50000, version: 1, read_only: false }
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route((url) => url.origin !== origin, (route) => route.abort())
  await page.route('https://checkout.stripe.com/c/pay/cs_test_OnlyFixture', (route) => route.fulfill({ body: 'Offline Stripe fixture' }))
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }))
  await page.route('**/api/**', (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const method = request.method()
    if (path === '/api/user') return role ? route.fulfill({ json: { data: { id: 2, name: 'Cuenta de prueba', role, email: 'fixture@example.test' } } }) : route.fulfill({ status: 401, json: {} })
    if (path === '/api/navigation-menu') return route.fulfill({ json: { data: [] } })
    if (path === '/api/institutional-settings') return route.fulfill({ json: { data: { version: 1, values: {} } } })
    if (path === '/api/portal/home') return route.fulfill({ json: { data: { presentation: {}, news: [] } } })
    if (path === '/api/portal/product-filters') return route.fulfill({ json: { data: { years: [], product_types: [], research_lines: [], subject_areas: [] } } })
    if (path === '/api/portal/products') return route.fulfill({ json: { data: [], total: 0, current_page: 1, last_page: 1 } })
    if (path === '/api/metrics/page-visits') return route.fulfill({ json: { count: 0 } })
    if (path === '/api/admin/reports') return route.fulfill({ json: { data: { business: { academic_products_total: 0, published_products: 0, research_projects: 0, extension_records: 0, by_status: {}, by_year: [] } } } })
    if (path === '/api/admin/catalog/review-queue') return route.fulfill({ json: { data: [] } })
    if (path === publicEndpoint) {
      const { version: _version, read_only: _readOnly, ...publicData } = campaign
      return route.fulfill({ json: { data: campaign.status === 'draft' ? null : publicData } })
    }
    if (path === `${publicEndpoint}/checkout` && method === 'POST') {
      checkoutCount++
      assert.equal(campaign.status, 'published')
      assert.deepEqual(request.postDataJSON(), { amount_minor: 1250 })
      return route.fulfill({ status: 201, json: { checkout_url: 'https://checkout.stripe.com/c/pay/cs_test_OnlyFixture' } })
    }
    if (path.startsWith(adminEndpoint)) {
      assert.equal(role, 'administrator')
      if (path.endsWith('/goal-history')) return route.fulfill({ json: { data: { entries: goalChanges, page: 1, has_more: false } } })
      if (method !== 'GET') {
        const payload = request.postDataJSON()
        assert.equal(payload.version, campaign.version)
        if (method === 'PATCH') {
          if (campaign.status === 'published') {
            assert.deepEqual(Object.keys(payload).sort(), ['goal_minor', 'version'])
            goalChanges = [{ id: 1, actor_id: 2, actor_current_name: 'Cuenta de prueba', old_goal_minor: campaign.goal_minor, new_goal_minor: payload.goal_minor, created_at: '2026-11-25T12:00:00Z' }]
          }
          campaign = { ...campaign, ...payload, version: campaign.version + 1 }
        } else {
          const publish = path.endsWith('/publish')
          campaign = { ...campaign, status: publish ? 'published' : 'closed', checkout_available: publish, version: campaign.version + 1 }
        }
      }
      return route.fulfill({ json: { data: campaign } })
    }
    return route.fulfill({ status: 404, json: {} })
  })
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  const campaignHeading = page.getByRole('heading', { name: 'Campaña de digitalización' })

  await page.goto(`${origin}/portal#repository-about`)
  await page.getByRole('link', { name: 'Campaña de digitalización' }).click()
  await campaignHeading.waitFor()
  await page.getByText('No hay una campaña publicada.').waitFor()

  role = 'administrative_staff'
  await page.goto(`${origin}/admin/donation-campaign`)
  await page.getByRole('heading', { name: 'Estado del repositorio' }).waitFor()
  assert.equal(await campaignHeading.count(), 0)

  role = 'administrator'
  await page.goto(origin)
  await page.getByRole('button', { name: 'Abrir menú de trabajo' }).click()
  await page.getByRole('dialog', { name: 'Menú de trabajo' }).getByRole('button', { name: 'Campaña de digitalización' }).click()
  await campaignHeading.waitFor()
  await page.getByLabel('Propósito de la campaña').fill('Digitalizar trabajos de grado y preservar la memoria académica.')
  await page.getByLabel('Meta en USD').fill('300,00')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await page.getByText('Se guardó el borrador.').waitFor()
  await page.getByRole('button', { name: 'Publicar campaña' }).click()
  await page.getByRole('heading', { name: 'Publicada' }).waitFor()
  await page.getByLabel('Meta en USD').fill('400,50')
  await page.getByRole('button', { name: 'Guardar meta' }).click()
  await page.getByText('Cuenta n.º 2 · Nombre actual: Cuenta de prueba', { exact: false }).waitFor()
  assert.equal(goalChanges[0].new_goal_minor, 40050)
  await page.getByRole('button', { name: 'Apariencia', exact: true }).click()
  await page.getByText('Noche', { exact: true }).click()
  await page.getByRole('button', { name: 'Cerrar preferencias de apariencia' }).click()
  assert(await noOverflow(), 'Campaign administration overflows at 390 px')
  assert.equal(await campaignHeading.evaluate((heading) => getComputedStyle(heading).color), 'rgb(209, 218, 244)')
  if (screenshots) await page.screenshot({ path: `${screenshots}/master-night-390.png`, fullPage: true })

  role = 'student'
  await page.goto(origin)
  await page.getByRole('button', { name: 'Abrir menú de trabajo' }).click()
  assert.equal(await page.getByRole('dialog').getByRole('button', { name: 'Campaña de digitalización' }).count(), 0)
  await page.getByRole('dialog').getByRole('link', { name: 'Ver portal público' }).click()
  await page.getByRole('link', { name: 'Campaña de digitalización' }).click()
  await page.getByRole('heading', { name: 'Hacer una donación de prueba' }).waitFor()
  assert(await noOverflow(), 'Public campaign overflows at 390 px')
  assert.equal(await page.locator('.appearance-controls').evaluate((element) => getComputedStyle(element).position), 'static')
  assert.equal(await page.locator('.campaign-portal .portal-wordmark span').evaluate((element) => getComputedStyle(element).color), 'rgb(209, 218, 244)')
  if (screenshots) await page.screenshot({ path: `${screenshots}/public-night-390.png`, fullPage: true })

  role = undefined
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto(`${origin}/campana`)
  const amount = page.getByLabel('Monto en USD')
  await amount.focus()
  assert(await noOverflow(), 'Public campaign overflows at 320 px')
  await page.keyboard.type('12,50')
  await page.keyboard.press('Enter')
  await page.waitForURL('https://checkout.stripe.com/c/pay/cs_test_OnlyFixture')
  assert.equal(checkoutCount, 1)

  await page.goto(`${origin}/campana?stripe=return`)
  await page.getByText('Esta pantalla no confirma su donación', { exact: false }).waitFor()
  await page.getByRole('progressbar').waitFor()
  assert.equal(await page.getByRole('progressbar').getAttribute('value'), '0')
  await page.setViewportSize({ width: 1440, height: 1000 })
  campaign = { ...campaign, confirmed_minor: 1250, checkout_available: false, status: 'closed' }
  await page.getByRole('button', { name: 'Actualizar avance' }).click()
  await page.getByText('Campaña cerrada. No se aceptan nuevas donaciones.').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Continuar a Stripe' }).count(), 0)
  assert.equal(await page.getByRole('progressbar').getAttribute('value'), '1250')
  assert(await noOverflow(), 'Closed public campaign overflows at 1440 px')
  if (screenshots) await page.screenshot({ path: `${screenshots}/public-closed-1440.png`, fullPage: true })
  assert.deepEqual(errors, [])
  console.log('PASS: published and closed public campaign, anonymous keyboard checkout, no return-side confirmation, superadmin workflow and goal history, staff denial, member navigation, and mobile night layout.')
} finally {
  await browser?.close()
  preview.kill()
}
