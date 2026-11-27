/* Run only from guided-fixture.html. Every API request there is intercepted before rendering. */
function setFixtureValue(field, value) {
  if (field instanceof HTMLTextAreaElement && field.name === 'body') {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, value)
  } else field.value = value
}

export async function runCreationChecks() {
  if (!location.pathname.endsWith('/qa/guided-fixture.html')) throw new Error('Fixture-only test')
  const flow = new URLSearchParams(location.search).get('flow') ?? 'product'
  const results = []
  const tick = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const check = (condition, label) => { if (!condition) throw new Error(label); results.push(label) }
  const visible = (selector) => [...document.querySelectorAll(selector)].find((element) => element.checkVisibility())
  const press = async (selector) => { const control = visible(selector); if (!control) throw new Error(`Missing ${selector}`); control.click(); await tick() }
  if (flow === 'users') { [...document.querySelectorAll('.signed-in-sidebar--desktop button')].find((element) => element.textContent === 'Usuarios').click(); await tick() }
  if (flow === 'extension') { const control = [...document.querySelectorAll('.module-tab')].find((element) => element.textContent.includes('Extensión')); control.click(); await tick() }
  await press('.creation-toolbar button')
  const form = visible('.guided-form')
  const stageHeading = () => form.querySelector('h3').textContent
  const firstStage = stageHeading()
  await press('.guided-form .creation-actions button.primary-button')
  check(stageHeading() === firstStage && form.querySelector('[aria-invalid="true"]'), 'Required stage fields block progression')
  check(form.contains(document.activeElement) && document.activeElement.getAttribute('aria-invalid') === 'true', 'First invalid field receives focus')

  const values = {
    title: 'Registro de prueba aislada', summary: 'Descripción de prueba preservada entre etapas.', keywords: 'gestión, prueba',
    authors: 'Ana Pérez\nLuis Rojas', career_unit: 'Administración', production_year: '2026',
    researchers: 'Ana Pérez\nLuis Rojas', participants: 'Ana Pérez\nLuis Rojas', organization_name: 'Organización de prueba',
    start_date: '2026-01-01', end_date: '2026-02-01', body: 'Contenido completo de prueba aislada.',
    name: 'Persona de prueba', email: 'fixture@example.invalid', password: 'fixture-only-password',
  }
  const fill = () => {
    for (const element of form.elements) {
      if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) || !element.name) continue
      if (element instanceof HTMLSelectElement) {
        const option = [...element.options].find((candidate) => candidate.value && !candidate.disabled)
        if (option) option.selected = true
      } else if (values[element.name] !== undefined) setFixtureValue(element, values[element.name])
      element.dispatchEvent(new Event('input', { bubbles: true }))
      element.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }
  fill()
  const snapshot = () => JSON.stringify([...new FormData(form)].map(([key, value]) => [key, String(value)]))
  const before = snapshot()
  await press('.guided-form .creation-actions button.primary-button')
  check(document.activeElement === form.querySelector('h3'), 'Stage heading receives focus')
  await press('.guided-form .creation-actions button.secondary-button')
  check(snapshot() === before, 'Previous/next preserves every field')
  await press('.guided-form .creation-actions button.text-button')
  check(!form.checkVisibility(), 'List and editor are separate')
  await press('.creation-toolbar button')
  check(form.checkVisibility() && snapshot() === before, 'Return to list and resume preserves in-memory draft')
  async function toFinal() {
    for (let i = 0; i < 5; i++) {
      const next = [...form.querySelectorAll('.creation-actions > button')].find((element) => element.type === 'button' && element.classList.contains('primary-button') && element.checkVisibility())
      if (!next) break
      next.click(); await tick()
    }
  }
  await toFinal()
  check(!document.querySelector('.creation-review')?.textContent.includes(values.password), 'Review never exposes a password')
  const repeated = form.querySelector('[data-max-items]:not(select)')
  if (repeated) {
    const original = repeated.value
    const separator = repeated.dataset.itemSeparator === 'comma' ? ',' : '\n'
    repeated.value = Array(Number(repeated.dataset.maxItems) + 1).fill('Elemento').join(separator)
    form.requestSubmit(); await tick()
    check(document.activeElement === repeated && repeated.getAttribute('aria-invalid') === 'true', 'Existing maximum-item validation reveals the correct stage')
    repeated.value = original
    repeated.dispatchEvent(new Event('input', { bubbles: true }))
    await toFinal()
  }
  const end = form.querySelector('[name=end_date]')
  if (end) {
    end.value = '2025-01-01'
    form.requestSubmit(); await tick()
    check(document.activeElement === end && end.getAttribute('aria-invalid') === 'true', 'Date order validation blocks save and focuses the dates stage')
    end.value = values.end_date
    end.dispatchEvent(new Event('input', { bubbles: true }))
    await toFinal()
  }
  window.fixtureRejectNext = true
  form.requestSubmit(); await tick()
  check(snapshot() === before, 'API submission failure preserves the complete draft')
  check(document.activeElement.getAttribute('aria-invalid') === 'true' || flow === 'users', 'API error reveals and focuses its field stage')
  await toFinal()
  form.requestSubmit(); await tick()
  const writes = window.fixtureRequests.filter((request) => !request.path.includes('/metrics/'))
  check(writes.length === 2, 'Only explicit save attempts call the creation API')
  const body = writes.at(-1).body
  if (flow === 'product') {
    check(JSON.stringify(Object.keys(body).sort()) === JSON.stringify(['product_type_id', 'research_line_id', 'subject_area_id', 'title', 'authors', 'career_unit', 'production_year', 'summary', 'keywords'].sort()), 'Product API field set is unchanged')
    check(body.authors.length === 2 && body.keywords.length === 2 && body.production_year === 2026, 'Product payload retains array and numeric normalization')
    check(document.querySelector('.persisted-product-flow')?.textContent.includes('ID 501'), 'Real draft identifier is retained before documents')
    check(!visible('.persisted-product-flow button.primary-button')?.textContent.includes('Enviar a revisión'), 'Document stage does not expose review submission')
    const input = document.querySelector('.product-file-form input[type=file]')
    const transfer = new DataTransfer()
    transfer.items.add(new File(['%PDF-fixture'], 'fixture-document.pdf', { type: 'application/pdf' }))
    input.files = transfer.files
    await press('.persisted-product-flow > .creation-actions button.primary-button')
    await press('.persisted-product-flow > .creation-actions button.secondary-button')
    check(input.files[0]?.name === 'fixture-document.pdf', 'Selected document survives previous/next before upload')
    input.form.requestSubmit(); await tick()
    const upload = window.fixtureRequests.at(-1)
    check(upload.path === '/api/catalog/products/501/files' && upload.body.is_primary === '0', 'Document upload uses saved identifier and boolean contract')
    await press('.persisted-product-flow > .creation-actions button.primary-button')
    check(visible('.persisted-product-flow .product-editorial-panel button.primary-button')?.textContent === 'Enviar a revisión', 'Final review exposes the existing send action separately')
    await press('.persisted-product-flow > .creation-actions button.text-button')
    await press('.creation-toolbar button')
    check(document.querySelector('.persisted-product-flow')?.textContent.includes('ID 501'), 'Cancel/resume retains saved draft without deletion or recreation')
  } else {
    const expected = flow === 'research' ? ['research_line_id', 'title', 'researchers', 'product_ids', 'start_date', 'end_date', 'summary'] : flow === 'extension' ? ['extension_type_id', 'title', 'organization_name', 'participants', 'start_date', 'end_date', 'summary'] : flow === 'news' ? ['title', 'summary', 'body', 'composition', 'cover_photo_id', 'edit_token'] : ['name', 'email', 'role', 'password']
    check(JSON.stringify(Object.keys(body).sort()) === JSON.stringify(expected.sort()), 'API payload matches the creation contract')
    if (flow === 'news') check(body.composition.version === 1 && body.composition.blocks[0].text === body.body && body.cover_photo_id === null, 'Text-only news composes one block without a cover')
    check(!visible('.guided-form'), 'Successful save returns to the list')
    await press('.creation-toolbar button')
    const fresh = visible('.guided-form')
    check(!fresh.querySelector('.creation-review') && !fresh.querySelector('[name=title],[name=name]').value, 'A new record starts at its first stage without stale review data')
  }
  return { flow, passed: results.length, results, endpoint: writes.at(-1).path, method: writes.at(-1).method, payloadFields: Object.keys(body).sort() }
}

export async function runEditChecks() {
  if (!location.pathname.endsWith('/qa/guided-fixture.html')) throw new Error('Fixture-only test')
  const flow = new URLSearchParams(location.search).get('flow') ?? 'product'
  const tick = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const visible = (selector) => [...document.querySelectorAll(selector)].find((element) => element.checkVisibility())
  if (flow === 'product') {
    visible('.persisted-product-flow > .creation-actions .secondary-button').click()
    await tick()
  } else {
    visible('.guided-form .creation-actions .text-button').click()
    await tick()
    const selector = flow === 'users' ? '.row-actions button' : flow === 'news' ? '.news-admin-actions button' : '.module-record-actions button'
    visible(selector).click(); await tick()
  }
  const form = visible('.guided-form')
  const identityField = form.querySelector(flow === 'users' ? '[name=name]' : '[name=title]')
  if (!identityField.value) throw new Error('Edit did not load saved fields')
  const beforeCount = window.fixtureRequests.length
  for (let index = 0; index < 5; index++) {
    const next = [...form.querySelectorAll('.creation-actions > button')].find((element) => element.type === 'button' && element.classList.contains('primary-button') && element.checkVisibility())
    if (!next) break
    next.click(); await tick()
  }
  form.requestSubmit(); await tick()
  const request = window.fixtureRequests.at(-1)
  if (request.method !== 'PUT' || !request.path.endsWith('/501') || window.fixtureRequests.length !== beforeCount + 1) throw new Error('Edit did not preserve endpoint, identifier and explicit save')
  if (flow === 'users' && Object.hasOwn(request.body, 'password')) throw new Error('Blank optional password was sent during edit')
  return { flow, passed: 3, endpoint: request.path, method: request.method, payloadFields: Object.keys(request.body).sort(), identityPreserved: true }
}

export async function prepareReview() {
  if (!location.pathname.endsWith('/qa/guided-fixture.html')) throw new Error('Fixture-only test')
  const tick = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const visible = (selector) => [...document.querySelectorAll(selector)].find((element) => element.checkVisibility())
  const persisted = visible('.persisted-product-flow')
  if (persisted) {
    const next = visible('.persisted-product-flow > .creation-actions .primary-button')
    if (next) { next.click(); await tick() }
    return
  }
  if (!visible('.guided-form')) { visible('.creation-toolbar button').click(); await tick() }
  const form = visible('.guided-form')
  const values = { title: 'Registro de prueba aislada', summary: 'Descripción de prueba preservada entre etapas.', body: 'Contenido de prueba aislada.', researchers: 'Ana Pérez\nLuis Rojas', participants: 'Ana Pérez\nLuis Rojas', organization_name: 'Organización de prueba', start_date: '2026-01-01', end_date: '2026-02-01', name: 'Persona de prueba', email: 'fixture@example.invalid', password: 'fixture-only-password' }
  for (const field of form.elements) {
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) || !field.name) continue
    if (field instanceof HTMLSelectElement) {
      const option = [...field.options].find((candidate) => candidate.value && !candidate.disabled)
      if (option) option.selected = true
    } else if (values[field.name] !== undefined) setFixtureValue(field, values[field.name])
    field.dispatchEvent(new Event('input', { bubbles: true }))
    field.dispatchEvent(new Event('change', { bubbles: true }))
  }
  for (let index = 0; index < 5; index++) {
    const next = [...form.querySelectorAll('.creation-actions > button')].find((element) => element.type === 'button' && element.classList.contains('primary-button') && element.checkVisibility())
    if (!next) break
    next.click(); await tick()
  }
}
