import { documentFileError } from './document-upload'

const feedbackIds = new WeakMap<Element, string>()
let feedbackSequence = 0
function feedbackId(field: Element) {
  if (!feedbackIds.has(field)) feedbackIds.set(field, `field-feedback-${++feedbackSequence}`)
  return feedbackIds.get(field)!
}

const messages: Record<string, string> = {
  valueMissing: 'Completá este campo.',
  typeMismatch: 'Ingresá un valor con el formato solicitado.',
  patternMismatch: 'Revisá el formato indicado para este campo.',
  tooShort: 'El valor ingresado es demasiado corto.',
  tooLong: 'El valor ingresado supera la longitud permitida.',
  rangeUnderflow: 'El valor es menor al mínimo permitido.',
  rangeOverflow: 'El valor supera el máximo permitido.',
  stepMismatch: 'Ingresá un valor permitido para este campo.',
  badInput: 'Ingresá un valor válido.',
}

function showFieldError(field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, message: string) {
  const id = feedbackId(field)
  let feedback = field.form?.querySelector<HTMLElement>(`#${CSS.escape(id)}`)
  if (!feedback) {
    feedback = document.createElement('span')
    feedback.id = id
    feedback.className = 'field-error'
    feedback.setAttribute('role', 'alert')
    field.insertAdjacentElement('afterend', feedback)
  }
  feedback.textContent = message
  field.setAttribute('aria-invalid', 'true')
  const descriptions = new Set((field.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean))
  descriptions.add(id)
  field.setAttribute('aria-describedby', [...descriptions].join(' '))
}

function clearFieldError(field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) {
  const id = feedbackId(field)
  field.form?.querySelector(`#${CSS.escape(id)}`)?.remove()
  field.removeAttribute('aria-invalid')
  const descriptions = (field.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((description) => description !== id)
  if (descriptions.length) field.setAttribute('aria-describedby', descriptions.join(' '))
  else field.removeAttribute('aria-describedby')
}

export function checkAdditionalConstraints(form: HTMLFormElement, root: ParentNode = form): HTMLElement | null {
  for (const field of root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[data-max-items]')) {
    const maxItems = Number(field.dataset.maxItems)
    const maxLength = Number(field.dataset.itemMaxLength)
    const separator = field.dataset.itemSeparator === 'comma' ? ',' : '\n'
    const values = field instanceof HTMLSelectElement && field.multiple
      ? [...field.selectedOptions].map((option) => option.value)
      : field.value.split(separator).map((value) => value.trim()).filter(Boolean)
    const tooMany = values.length > maxItems
    const tooLong = maxLength > 0 && values.some((value) => value.length > maxLength)
    if (tooMany || tooLong) {
      showFieldError(field, tooMany ? `Ingresá como máximo ${maxItems} elementos.` : `Cada elemento debe tener como máximo ${maxLength} caracteres.`)
      return field
    }
    clearFieldError(field)
  }

  const start = root.querySelector<HTMLInputElement>('input[name="start_date"]')
  const end = root.querySelector<HTMLInputElement>('input[name="end_date"]')
  if (start?.value && end?.value && end.value < start.value) {
    showFieldError(end, 'La fecha de finalización debe ser igual o posterior a la fecha de inicio.')
    return end
  }
  if (end) clearFieldError(end)

  return null
}

document.addEventListener('invalid', (event) => {
  const field = event.target
  if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement)) return
  event.preventDefault()
  const validity = field.validity
  const key = Object.keys(messages).find((candidate) => validity[candidate as keyof ValidityState])
  const message = key === 'typeMismatch' && field.type === 'email'
    ? 'Ingresá un correo electrónico válido.'
    : key === 'typeMismatch' && field.type === 'url'
      ? 'Ingresá una dirección web válida.'
      : key ? messages[key] : 'Revisá el valor de este campo.'
  showFieldError(field, message)
}, true)

document.addEventListener('input', (event) => {
  const field = event.target
  if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) {
    if (field.validity.valid) clearFieldError(field)
  }
}, true)

document.addEventListener('change', (event) => {
  const field = event.target
  if (field instanceof HTMLInputElement && field.type === 'file' && field.files?.length) {
    const maxBytes = Number(field.dataset.maxBytes)
    const file = field.files[0]
    const error = field.hasAttribute('data-document-upload') ? documentFileError(file, maxBytes) : maxBytes > 0 && file.size > maxBytes ? `El archivo no debe superar ${Math.floor(maxBytes / 1024 / 1024)} MB.` : null
    if (error) showFieldError(field, error)
    else clearFieldError(field)
  }
}, true)

document.addEventListener('submit', (event) => {
  const form = event.target
  if (!(form instanceof HTMLFormElement)) return
  if (form.hasAttribute('data-guided-form')) return
  const invalidCustomField = checkAdditionalConstraints(form)
  if (invalidCustomField) {
    event.preventDefault()
    event.stopImmediatePropagation()
    invalidCustomField.focus()
    return
  }
  const fileError = (field: HTMLInputElement) => {
    const file = field.files?.[0]
    if (!file) return null
    const maxBytes = Number(field.dataset.maxBytes)
    return field.hasAttribute('data-document-upload') ? documentFileError(file, maxBytes) : file.size > maxBytes ? `El archivo no debe superar ${Math.floor(maxBytes / 1024 / 1024)} MB.` : null
  }
  const oversizedFile = [...form.querySelectorAll<HTMLInputElement>('input[type="file"][data-max-bytes]')].find((field) => fileError(field))
  if (oversizedFile) {
    event.preventDefault()
    event.stopImmediatePropagation()
    showFieldError(oversizedFile, fileError(oversizedFile)!)
    oversizedFile.focus()
  }
}, true)

document.addEventListener('input', (event) => {
  const field = event.target
  if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) {
    if (field.form) checkAdditionalConstraints(field.form)
  }
}, true)

document.addEventListener('change', (event) => {
  const field = event.target
  if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) {
    if (field.form) checkAdditionalConstraints(field.form)
  }
}, true)

document.addEventListener('api-validation-errors', (event) => {
  const form = event.target
  if (!(form instanceof HTMLFormElement)) return
  const errors = (event as CustomEvent<Record<string, string[]>>).detail
  for (const [name, messagesForField] of Object.entries(errors)) {
    const field = [...form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[name]')]
    .find((candidate) => candidate.name === name || candidate.name === name.split('.')[0])
    if (field && messagesForField[0]) showFieldError(field, messagesForField[0])
  }
})
