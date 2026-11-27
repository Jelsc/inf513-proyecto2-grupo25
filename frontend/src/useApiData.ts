import { useEffect, useState } from 'react'
import { api } from './api'

type LoadResult<T> = { status: 'ready'; data: T } | { status: 'error'; message: string }

export function useApiData<T>(url: string | null, fallback: string, revision: string | number = 0) {
  const [attempt, setAttempt] = useState(0)
  const key = JSON.stringify([url, revision, attempt])
  const [result, setResult] = useState<{ key: string; state: LoadResult<T> } | null>(null)

  useEffect(() => {
    if (url === null) return
    const controller = new AbortController()
    void api<{ data: T }>(url, { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setResult({ key, state: { status: 'ready', data } })
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setResult({ key, state: { status: 'error', message: reason instanceof Error ? reason.message : fallback } })
      })
    return () => controller.abort()
  }, [url, key, fallback])

  const state = result?.key === key ? result.state : { status: 'loading' } as const
  return { state, reload: () => setAttempt((value) => value + 1) }
}
