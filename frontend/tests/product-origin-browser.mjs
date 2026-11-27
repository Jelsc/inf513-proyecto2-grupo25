import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'

// Run against a disposable API with an already-published product owned by the fixture teacher.
const url = process.env.ORIGIN_TEST_URL
const code = process.env.ORIGIN_TEST_PRODUCT
const screenshots = process.env.SCREENSHOT_DIR
assert(url && new URL(url).hostname === '127.0.0.1' && code, 'Provide a loopback fixture URL and the fixture product code.')
if (screenshots) await mkdir(screenshots, { recursive: true })

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE })
const password = 'OriginFixture123!'
const heading = 'Proyecto o actividad de origen'

async function login(page, email) {
  await page.goto(`${url}/login`)
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña').fill(password)
  const [response] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith('/api/login')),
    page.getByRole('button', { name: 'Ingresar', exact: true }).click(),
  ])
  assert(response.ok(), `Fixture login failed with HTTP ${response.status()}`)
  await page.waitForURL(`${url}/`)
}

async function verify(name, viewport) {
  const teacher = await browser.newPage({ viewport })
  const staff = await browser.newPage({ viewport })
  const guest = await browser.newPage({ viewport })
  const errors = []
  for (const page of [teacher, staff, guest]) page.on('pageerror', (error) => errors.push(error.message))
  const privateTitle = `Actividad privada ${name} ${Date.now()}`
  const privateParticipant = 'Participante confidencial'
  const privateSummary = 'Notas y detalles del registro privado.'
  const approvedName = `Actividad para difusión ${name} ${Date.now()}`
  const approvedSummary = `Resumen breve para la ficha. ${'Texto'.repeat(38)}`
  const publicUrl = `${url}/products/${code}`
  const resultHeading = guest.getByRole('heading', { name: heading })

  try {
    await login(teacher, 'origin-owner@example.test')
    await teacher.goto(`${url}/?module=extension`)
    await teacher.getByRole('button', { name: 'Crear o continuar actividad' }).click()
    await teacher.getByLabel('Tipo de actividad').selectOption({ label: 'Actividad social' })
    await teacher.getByLabel('Nombre de la actividad').fill(privateTitle)
    await teacher.getByRole('button', { name: 'Continuar' }).click()
    await teacher.getByRole('textbox', { name: 'Participantes', exact: true }).fill(privateParticipant)
    await teacher.getByRole('button', { name: 'Continuar' }).click()
    await teacher.getByLabel('Descripción', { exact: true }).fill(privateSummary)
    await teacher.getByLabel('Buscar productos del catálogo').fill(code)
    await teacher.getByRole('button', { name: 'Buscar productos', exact: true }).click()
    await teacher.getByRole('button', { name: new RegExp(`Vincular ${code}`) }).click()
    await teacher.getByRole('button', { name: 'Continuar' }).click()
    const review = teacher.locator('dl.creation-review')
    assert.match(await review.innerText(), new RegExp(`Productos vinculados[\\s\\S]*${code}`))
    await teacher.getByRole('button', { name: 'Guardar borrador' }).click()
    await teacher.getByRole('status').filter({ hasText: 'La actividad quedó guardada como borrador.' }).waitFor()
    await teacher.getByRole('listitem').filter({ has: teacher.getByRole('heading', { name: privateTitle }) }).getByRole('link', { name: 'Ver detalle' }).click()
    const sourcePath = new URL(teacher.url()).pathname
    await teacher.getByLabel('Producto vinculado', { exact: true }).selectOption({ label: `Producto para verificar difusión · ${code}` })
    await teacher.getByLabel('Nombre para difusión').fill(approvedName)
    await teacher.getByLabel(/Resumen para difusión/).fill(approvedSummary)
    if (screenshots) await teacher.screenshot({ path: join(screenshots, `origin-owner-${name}.png`), fullPage: true })
    await teacher.getByRole('button', { name: 'Enviar origen a revisión' }).click()
    await teacher.getByRole('heading', { name: /Pendiente de revisión/ }).waitFor()

    await guest.goto(publicUrl)
    await guest.getByRole('heading', { name: 'Producto para verificar difusión' }).waitFor()
    assert.equal(await resultHeading.count(), 0)
    await login(staff, 'origin-staff@example.test')
    const menuToggle = staff.getByRole('button', { name: /Abrir men. de trabajo/ })
    if (await menuToggle.isVisible()) await menuToggle.click()
    await staff.getByRole('navigation').getByRole('button', { name: 'Revisión editorial' }).click()
    await staff.getByText('Orígenes para difusión', { exact: true }).click()
    const matchingReview = staff.getByRole('listitem').filter({ has: staff.getByRole('heading', { name: approvedName }) })
    await matchingReview.waitFor()
    assert(!((await staff.locator('main').innerText()).includes(privateParticipant)))
    assert.equal(await staff.evaluate(async (path) => (await fetch(`/api${path}`, { headers: { Accept: 'application/json' } })).status, sourcePath), 403)
    if (screenshots) await staff.screenshot({ path: join(screenshots, `origin-staff-${name}.png`), fullPage: true })
    await matchingReview.getByRole('button', { name: 'Aprobar para difusión' }).click()
    await staff.getByRole('status').filter({ hasText: 'El texto quedó aprobado para difusión.' }).waitFor()

    await guest.reload()
    await resultHeading.waitFor()
    const publicSection = guest.locator('section').filter({ has: resultHeading })
    assert.match(await publicSection.innerText(), new RegExp(approvedName))
    assert((await publicSection.innerText()).includes(approvedSummary))
    assert.equal(await publicSection.getByRole('link').count(), 0)
    const publicBody = await guest.locator('main').innerText()
    for (const secret of [privateTitle, privateParticipant, privateSummary]) assert(!publicBody.includes(secret))
    assert(await guest.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} public detail overflows`)
    if (screenshots) await guest.screenshot({ path: join(screenshots, `origin-public-${name}.png`), fullPage: true })

    await teacher.getByRole('button', { name: 'Retirar texto de origen' }).click()
    await teacher.getByRole('status').filter({ hasText: 'El texto de origen fue retirado.' }).waitFor()
    await guest.reload()
    await guest.getByRole('heading', { name: 'Producto para verificar difusión' }).waitFor()
    assert.equal(await resultHeading.count(), 0)
    assert.deepEqual(errors, [])
    console.log(`${name}: linked, opted in, approved, rendered without private data, and revoked`)
  } finally {
    await Promise.all([teacher.close(), staff.close(), guest.close()])
  }
}

try {
  await verify('desktop', { width: 1440, height: 1000 })
  await verify('mobile', { width: 390, height: 844 })
} finally {
  await browser.close()
}
