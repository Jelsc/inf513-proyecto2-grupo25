import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright'

// Run from frontend. The guided fixture intercepts all API calls.
const origin = 'http://127.0.0.1:4192'
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '4192', '--strictPort'], { stdio: 'ignore' })
const fixture = `${origin}/qa/guided-fixture.html?role=student`
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const focused = (locator) => locator.evaluate((element) => document.activeElement === element)
const writes = (page) => page.evaluate(() => window.fixtureRequests.filter(({ path }) => /\/(authorization|submit)$/.test(path)))

async function startDraft(page) {
  await page.goto(fixture)
  await button(page, 'Crear o continuar producto').click()
  await page.getByLabel('Título', { exact: true }).fill('Trabajo académico de prueba')
  await page.getByLabel('Tipo de producto').selectOption('1')
  await page.getByLabel('Línea de investigación').selectOption('1')
  await page.getByLabel('Área temática').selectOption('1')
  await page.getByLabel('Año de producción').fill('2026')
  await page.getByLabel('Resumen', { exact: true }).fill('Resumen de la prueba aislada.')
  await page.getByLabel('Palabras clave').fill('prueba, revisión')
  await button(page, 'Continuar').click()
  await page.getByLabel('Autoría', { exact: true }).fill('Autora de prueba')
  await page.getByLabel('Carrera o unidad').fill('Unidad de prueba')
  await button(page, 'Guardar borrador y continuar a documentos').click()
  await page.getByRole('heading', { name: 'Documentos del producto' }).waitFor()
}

async function openConfirmation(page) {
  const trigger = button(page, 'Enviar a revisión')
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Enviar a revisión' })
  await dialog.waitFor()
  assert(await focused(dialog.getByRole('heading', { name: 'Enviar a revisión' })))
  return { dialog, trigger }
}

let browser
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(fixture)).ok) break } catch { /* Wait for Vite. */ }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await startDraft(page)
  await page.getByLabel('Adjuntar documento', { exact: false }).setInputFiles({ name: 'trabajo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF fixture') })
  await page.getByLabel('Establecer como documento principal').check()
  await button(page, 'Adjuntar archivo').click()
  await page.getByText('El documento quedó guardado de forma privada.').waitFor()
  await button(page, 'Continuar a revisión').click()
  let { dialog, trigger } = await openConfirmation(page)
  await dialog.getByText('trabajo.pdf').waitFor()
  await dialog.getByText('Trabajo académico de prueba').waitFor()
  await dialog.getByText('Declaración aislada', { exact: false }).waitFor()
  assert.equal(await dialog.getByText('Publicación y versiones').count(), 0)
  assert.equal(await dialog.getByText('Historial editorial').count(), 0)
  await page.keyboard.press('Shift+Tab')
  assert(await focused(button(dialog, 'Confirmar envío')))
  await page.keyboard.press('Tab')
  assert(await focused(dialog.getByLabel('Modalidad de acceso')))
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert(await focused(trigger))
  assert.deepEqual(await writes(page), [])

  ;({ dialog, trigger } = await openConfirmation(page))
  await dialog.getByLabel('Modalidad de acceso').selectOption('public')
  await dialog.getByLabel('Acepto esta declaración', { exact: false }).check()
  await button(dialog, 'Cancelar').click()
  await dialog.waitFor({ state: 'hidden' })
  assert(await focused(trigger))
  assert.deepEqual(await writes(page), [])

  ;({ dialog } = await openConfirmation(page))
  await dialog.getByLabel('Modalidad de acceso').selectOption('public')
  await dialog.getByLabel('Acepto esta declaración', { exact: false }).check()
  await page.evaluate(() => { window.fixtureFailAuthorization = true; window.fixtureFailSubmission = true })
  await button(dialog, 'Autorizar y enviar a revisión').click()
  await dialog.getByRole('alert').filter({ hasText: 'no se intentó el envío' }).waitFor()
  assert.deepEqual((await writes(page)).map(({ path }) => path.split('/').at(-1)), ['authorization'])
  await button(dialog, 'Autorizar y enviar a revisión').click()
  await dialog.getByRole('alert').filter({ hasText: 'No se pudo confirmar el envío' }).waitFor()
  await dialog.getByRole('status').filter({ hasText: 'Autorización registrada: acceso público.' }).waitFor()
  assert.deepEqual((await writes(page)).map(({ path }) => path.split('/').at(-1)), ['authorization', 'authorization', 'submit'])
  assert.deepEqual((await writes(page))[1].body, { accepted: true, declaration_version: '1', access_mode: 'public' })
  await button(dialog, 'Cancelar').click()
  await dialog.waitFor({ state: 'hidden' })
  ;({ dialog } = await openConfirmation(page))
  await dialog.getByRole('status').filter({ hasText: 'Autorización registrada: acceso público.' }).waitFor()
  await page.evaluate(() => { window.fixtureDelaySubmission = true })
  await button(dialog, 'Confirmar envío').click()
  await dialog.getByRole('status').filter({ hasText: 'Enviando a revisión…' }).waitFor()
  assert(await button(dialog, 'Cancelar').isDisabled())
  await page.keyboard.press('Escape')
  assert(await dialog.isVisible())
  await dialog.waitFor({ state: 'hidden' })
  const sent = page.getByRole('status').filter({ hasText: 'El producto se envió a revisión.' })
  await sent.waitFor()
  assert(await focused(sent))
  assert.deepEqual((await writes(page)).map(({ path }) => path.split('/').at(-1)), ['authorization', 'authorization', 'submit', 'submit'])

  await page.setViewportSize({ width: 390, height: 740 })
  await startDraft(page)
  await button(page, 'Continuar a revisión').click()
  ;({ dialog } = await openConfirmation(page))
  await dialog.getByText('Sin documento principal activo', { exact: true }).waitFor()
  assert.equal(await dialog.getByLabel('Acepto esta declaración', { exact: false }).count(), 0)
  assert(await dialog.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    return bounds.left >= 0 && bounds.right <= innerWidth && bounds.height <= innerHeight && element.scrollWidth <= element.clientWidth
  }))
  await button(dialog, 'Confirmar envío').click()
  await page.getByRole('status').filter({ hasText: 'El producto se envió a revisión.' }).waitFor()
  assert.deepEqual((await writes(page)).map(({ path }) => path.split('/').at(-1)), ['submit'])
  assert.deepEqual(errors, [])
  console.log('PASS: student review dialog and keyboard behavior, cancel without writes, authorization/submission order, partial failure recovery, and file-free submission at mobile width.')
} finally {
  await browser?.close()
  server.kill()
}
