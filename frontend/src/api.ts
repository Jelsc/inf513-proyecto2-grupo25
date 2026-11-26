import { getSubmittingForm } from './request-form-context'

export type ApiError = Error & { fields?: Record<string, string[]> }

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
  const body = response.status === 204 ? {} : await response.json()
  if (!response.ok) {
    if (body.errors && validationForm?.isConnected) validationForm.dispatchEvent(new CustomEvent('api-validation-errors', { bubbles: true, detail: body.errors }))
    const fieldMessage = Object.values(body.errors ?? {}).flat()[0]
    const error = new Error(fieldMessage ?? body.message ?? 'No se pudo completar la solicitud.') as ApiError
    error.fields = body.errors
    throw error
  }
  return body as T
}
