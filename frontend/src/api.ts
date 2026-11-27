import { getSubmittingForm } from './request-form-context'

export class ApiError extends Error {
  readonly status: number
  readonly fields?: Record<string, string[]>

  constructor(message: string, status: number, fields?: Record<string, string[]>) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

function xsrfToken() {
  return decodeURIComponent(document.cookie.split('; ').find((cookie) => cookie.startsWith('XSRF-TOKEN='))?.split('=').slice(1).join('=') ?? '')
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const validationForm = getSubmittingForm()
  const multipart = typeof FormData !== 'undefined' && options.body instanceof FormData
  const response = await fetch(path, {
    ...options,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(!multipart ? { 'Content-Type': 'application/json' } : {}),
      ...(options.method && options.method !== 'GET' ? { 'X-XSRF-TOKEN': xsrfToken() } : {}),
      ...options.headers,
    },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null) ?? {}
    if (body.errors && validationForm?.isConnected) validationForm.dispatchEvent(new CustomEvent('api-validation-errors', { bubbles: true, detail: body.errors }))
    const fieldMessage = Object.values(body.errors ?? {}).flat()[0]
    throw new ApiError(fieldMessage ?? body.message ?? 'No se pudo completar la solicitud.', response.status, body.errors)
  }
  return (response.status === 204 ? {} : await response.json()) as T
}
