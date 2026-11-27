import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const { chromium } = createRequire(import.meta.url)('playwright')
// Run from frontend/ after building, with the isolated empty Laravel fixture running on port 18766.
// The fixture uses a freshly migrated SQLite database and one active administrative_staff account below.
const apiOrigin = 'http://127.0.0.1:18766'
const origin = 'http://127.0.0.1:18767'
const screenshots = process.env.SCREENSHOT_DIR
const title = 'Jornada de investigación'
const firstText = 'El encuentro reunió a estudiantes y docentes para compartir avances de investigación y conversar sobre el trabajo de los equipos.'
const lastText = 'Durante la tarde, los equipos presentaron materiales de sus proyectos y acordaron una próxima jornada de trabajo.'
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '18767', '--strictPort'], {
  env: { ...process.env, API_PROXY_TARGET: apiOrigin }, stdio: 'ignore',
})

let browser

async function fixtureRequest(page, [path, method, data]) {
  return page.evaluate(async ([url, verb, payload]) => {
    const headers = { Accept: 'application/json' }
    const token = document.cookie.split('; ').find((entry) => entry.startsWith('XSRF-TOKEN='))
    if (token) headers['X-XSRF-TOKEN'] = decodeURIComponent(token.slice('XSRF-TOKEN='.length))
    let body
    if (payload?.pixels) {
      body = new FormData()
      const bytes = Uint8Array.from(atob(payload.pixels), (char) => char.charCodeAt(0))
      body.set('photo', new File([bytes], 'foto-legada.png', { type: 'image/png' }))
      body.set('alt_text', 'Fotografía del archivo')
    } else if (payload) {
      headers['Content-Type'] = 'application/json'
      body = JSON.stringify(payload)
    }
    const response = await fetch(url, { method: verb, body, headers })
    return { status: response.status, payload: await response.json() }
  }, [path, method, data])
}

async function fixturePhoto(page, palette) {
  return page.evaluate(([base, contrast, detail]) => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 384
    const drawing = canvas.getContext('2d')
    const gradient = drawing.createLinearGradient(0, 0, 640, 384)
    gradient.addColorStop(0, base)
    gradient.addColorStop(1, contrast)
    drawing.fillStyle = gradient
    drawing.fillRect(0, 0, 640, 384)
    drawing.fillStyle = detail
    drawing.fillRect(100, 90, 240, 175)
    return canvas.toDataURL('image/png').split(',')[1]
  }, palette)
}

async function assertFits(page) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'The page fits the viewport')
}

try {
  for (let attempt = 0; attempt < 80; attempt++) {
    try { if ((await fetch(`${origin}/up`)).ok && (await fetch(`${apiOrigin}/up`)).ok) break } catch { /* Wait for the isolated servers. */ }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const visitor = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  visitor.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${origin}/login`)
  await page.locator('#email').fill('news-composition@example.test')
  await page.locator('#password').fill('IsolatedNews-Only-2026')
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click()
  const newsNav = page.locator('.signed-in-sidebar--desktop').getByRole('button', { name: 'Noticias', exact: true })
  await newsNav.waitFor()
  const empty = await fixtureRequest(page, ['/api/admin/news', 'GET'])
  assert.equal(empty.status, 200)
  assert.deepEqual(empty.payload.data, [], 'Use a fresh disposable news database')

  const legacyPixels = await fixturePhoto(page, ['#314a67', '#ccd6d2', '#b67536'])
  const editorialPixels = await fixturePhoto(page, ['#404568', '#aa6348', '#e7ba90'])
  const coverPixels = await fixturePhoto(page, ['#315f59', '#c6d0a0', '#f5d2a4'])
  const create = await fixtureRequest(page, ['/api/admin/news', 'POST', { title, summary: 'Estudiantes y docentes compartieron sus proyectos en el encuentro de la carrera.', body: firstText }])
  assert.equal(create.status, 201)
  const { id, slug } = create.payload.data
  const editPath = `/api/admin/news/${id}`
  const detailPath = `/api/portal/news/${slug}`
  const legacyUpload = await fixtureRequest(page, [`${editPath}/photos`, 'POST', { pixels: legacyPixels }])
  assert.equal(legacyUpload.status, 201)
  const legacyId = legacyUpload.payload.data.id
  assert.equal((await visitor.request.get(`${origin}${detailPath}/photos/${legacyId}`)).status(), 404)
  assert.equal((await fixtureRequest(page, [`${editPath}/publish`, 'POST'])).status, 200)
  const bare = await fixtureRequest(page, ['/api/admin/news', 'POST', { title: 'Invitación al coloquio', summary: 'Encuentro abierto.', body: 'La actividad se realizará en el aula principal.' }])
  assert.equal(bare.status, 201)
  assert.equal((await fixtureRequest(page, [`/api/admin/news/${bare.payload.data.id}/publish`, 'POST'])).status, 200)

  await visitor.goto(`${origin}/portal#news-heading`)
  const coverCard = visitor.locator('.news-item').filter({ hasText: title })
  const textCard = visitor.locator('.news-item').filter({ hasText: 'Invitación al coloquio' })
  await coverCard.getByRole('img', { name: 'Fotografía del archivo' }).waitFor()
  await textCard.getByRole('heading').waitFor()
  assert.equal(await textCard.locator('img').count(), 0)
  await coverCard.getByRole('link', { name: 'Leer noticia' }).click()
  await visitor.getByText(firstText, { exact: true }).waitFor()
  assert.deepEqual(await visitor.locator('.news-story > *').evaluateAll((nodes) => nodes.map((node) => node.tagName)), ['DIV', 'FIGURE'])

  await newsNav.click()
  await page.locator('.news-admin-item').filter({ hasText: title }).getByRole('button', { name: 'Editar' }).click()
  await page.getByRole('button', { name: 'Agregar texto' }).click()
  await page.getByLabel('Contenido del bloque 3').fill(lastText)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'equipos.png', mimeType: 'image/png', buffer: Buffer.from(editorialPixels, 'base64') },
    { name: 'portada.png', mimeType: 'image/png', buffer: Buffer.from(coverPixels, 'base64') },
  ])
  await page.getByRole('button', { name: 'Subir bloque 4' }).click()
  const rows = page.getByRole('list', { name: 'Bloques en orden' }).getByRole('listitem')
  await rows.nth(2).getByLabel('Pie de foto (opcional)').fill('Los equipos comparten avances durante la jornada.')
  await rows.nth(2).getByLabel('Texto alternativo (opcional)').fill('Paneles de trabajo junto al patio')
  await rows.nth(4).getByLabel('Texto alternativo (opcional)').fill('Portada de la jornada')
  await rows.nth(4).getByRole('radio', { name: 'Usar como portada' }).check()
  const preview = page.locator('.news-cover-preview').getByRole('img', { name: 'Portada de la jornada' })
  await preview.waitFor()
  await page.waitForFunction(() => document.querySelector('.news-cover-preview img')?.naturalWidth === 640)
  if (screenshots) await page.screenshot({ path: join(screenshots, 'news-editor-desktop.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await assertFits(page)
  const titleBox = await page.getByLabel('Título', { exact: true }).boundingBox()
  const blocksBox = await page.locator('.news-photo-fields').boundingBox()
  assert(titleBox && blocksBox && titleBox.y < blocksBox.y, 'Metadata appears before the blocks')
  assert.equal(await rows.nth(4).locator('.news-cover-choice').evaluate((label) => getComputedStyle(label).flexDirection), 'row')
  if (screenshots) await page.screenshot({ path: join(screenshots, 'news-editor-mobile.png'), fullPage: true })

  const pendingIds = new Set()
  page.on('response', async (response) => {
    if (response.url() === `${origin}${editPath}/photos` && response.status() === 201) {
      const body = await response.json()
      if (body.pending) pendingIds.add(body.data.id)
    }
  })
  await page.route(`${origin}${editPath}`, async (route) => {
    const payload = route.request().postDataJSON()
    const wrongCover = '11111111-1111-4111-8111-111111111111'
    await route.continue({ postData: JSON.stringify({ ...payload, cover_photo_id: wrongCover }) })
  }, { times: 1 })
  await page.getByRole('button', { name: 'Continuar', exact: true }).click()
  await page.getByRole('heading', { name: 'Revisar antes de guardar' }).waitFor()
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.getByRole('alert').filter({ hasText: 'Elegí como portada' }).waitFor()
  assert.equal(pendingIds.size, 2)
  const failedSave = await (await visitor.request.get(`${origin}${detailPath}`)).json()
  assert.equal(failedSave.data.body, firstText)
  assert.deepEqual(failedSave.data.photos.map(({ id: photoId }) => photoId), [legacyId])
  for (const pendingId of pendingIds) {
    assert.equal((await visitor.request.get(`${origin}${detailPath}/photos/${pendingId}`)).status(), 404)
    assert.equal((await visitor.request.get(`${origin}${editPath}/photos/${pendingId}`)).status(), 401)
  }

  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.getByText('Los cambios de la noticia se guardaron.').waitFor()
  const committed = await (await visitor.request.get(`${origin}${detailPath}`)).json()
  assert.equal(committed.data.body, `${firstText}\n\n${lastText}`)
  assert(pendingIds.has(committed.data.cover_photo_id))
  await visitor.goto(`${origin}/portal#news-heading`)
  await visitor.getByRole('searchbox', { name: 'Buscar noticias' }).fill('tarde')
  const searchResponse = visitor.waitForResponse((response) => response.url().endsWith('/api/portal/home?search=tarde') && response.ok())
  await visitor.getByRole('button', { name: 'Buscar noticias' }).click()
  await searchResponse
  const resultCover = coverCard.getByRole('img', { name: 'Portada de la jornada' })
  await resultCover.waitFor()
  await textCard.waitFor({ state: 'detached' })
  assert.equal(await resultCover.getAttribute('src'), `${detailPath}/photos/${committed.data.cover_photo_id}`)
  assert.equal(await coverCard.locator('img').count(), 1)
  assert.equal(await textCard.count(), 0)
  await resultCover.scrollIntoViewIfNeeded()
  if (screenshots) await visitor.locator('.portal-news').screenshot({ path: join(screenshots, 'news-search-desktop.png') })
  await coverCard.getByRole('link', { name: 'Leer noticia' }).click()
  const story = visitor.locator('.news-story')
  await story.waitFor()
  assert.deepEqual(await story.locator(':scope > *').evaluateAll((nodes) => nodes.map((node) => node.tagName)), ['DIV', 'FIGURE', 'FIGURE', 'DIV', 'FIGURE'])
  const caption = story.locator('figcaption').getByText('Los equipos comparten avances durante la jornada.')
  await caption.waitFor()
  const inlineImage = story.getByRole('img', { name: 'Paneles de trabajo junto al patio' })
  await inlineImage.scrollIntoViewIfNeeded()
  assert.equal(await inlineImage.evaluate((image) => image.decode().then(() => image.naturalWidth)), 640)
  assert.equal(await visitor.locator('.repository-footer').count(), 1)
  if (screenshots) await visitor.screenshot({ path: join(screenshots, 'news-article-desktop.png'), fullPage: true })

  await visitor.setViewportSize({ width: 390, height: 844 })
  await assertFits(visitor)
  const menu = visitor.getByRole('button', { name: 'Abrir menú' })
  await menu.click()
  const nav = visitor.getByRole('navigation', { name: 'Navegación principal' })
  await nav.getByRole('link', { name: 'Explorar repositorio' }).waitFor()
  if (screenshots) await visitor.screenshot({ path: join(screenshots, 'news-article-mobile-menu.png') })
  await visitor.keyboard.press('Escape')
  assert.equal(await menu.evaluate((button) => button === document.activeElement), true)
  if (screenshots) await visitor.screenshot({ path: join(screenshots, 'news-article-mobile.png'), fullPage: true })
  await visitor.setViewportSize({ width: 320, height: 800 })
  await assertFits(visitor)
  await visitor.getByRole('link', { name: 'Volver a noticias' }).click()
  await visitor.getByRole('heading', { name: 'Noticias', exact: true }).waitFor()
  assert.equal(new URL(visitor.url()).hash, '#news-heading')
  assert.deepEqual(errors, [])
  console.log('PASS: real Laravel upload/save rejection and retry, pending binary privacy, legacy and text-only cards, chosen cover in search, ordered captions and alt, shared navigation/footer, 1440/390/320 px.')
} finally {
  await browser?.close()
  server.kill()
}
