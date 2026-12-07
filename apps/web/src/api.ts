import type { ApiError, AuthResult } from '@sellerscope/shared'

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly detail?: ApiError['error'],
  ) {
    super(detail?.message ?? 'The service is unavailable. Try again.')
  }
}

export type RequestOptions = {
  method?: string
  body?: unknown
  responseType?: 'text' | 'stream'
  signal?: AbortSignal
}

export async function api<T>(
  path: string,
  options: RequestOptions & { token?: string } = {},
) {
  const headers = new Headers({
    Accept:
      options.responseType === 'stream'
        ? 'application/x-ndjson, application/json'
        : options.responseType === 'text'
          ? 'text/csv, application/json'
          : 'application/json',
  })
  const form = options.body instanceof FormData ? options.body : undefined
  if (options.body !== undefined && !form)
    headers.set('Content-Type', 'application/json')
  if (options.token) headers.set('Authorization', 'Bearer ' + options.token)
  let response
  try {
    response = await fetch('/api/v1' + path, {
      method: options.method ?? 'GET',
      headers,
      credentials: 'same-origin',
      signal: options.signal,
      body:
        form ??
        (options.body === undefined ? undefined : JSON.stringify(options.body)),
    })
  } catch {
    throw new ApiFailure(0)
  }
  if (response.status === 204) return undefined as T
  if (response.ok && options.responseType === 'text')
    return (await response.text()) as T
  if (response.ok && options.responseType === 'stream' && response.body)
    return response.body as T
  const envelope = await response.json().catch(() => null)
  if (!response.ok || !envelope || !('data' in envelope))
    throw new ApiFailure(response.status, envelope?.error)
  return envelope.data as T
}

let refreshPromise: Promise<AuthResult> | undefined
export function rotateSession(): Promise<AuthResult> {
  if (!refreshPromise) {
    const refresh = () => api<AuthResult>('/auth/refresh', { method: 'POST' })
    const serialized = async (): Promise<AuthResult> =>
      navigator.locks
        ? await navigator.locks.request('sellerscope-session', refresh)
        : refresh()
    refreshPromise = serialized().finally(() => {
      refreshPromise = undefined
    })
  }
  return refreshPromise
}
