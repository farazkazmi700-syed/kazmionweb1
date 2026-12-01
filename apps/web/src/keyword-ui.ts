import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { KeywordLibrary } from '@sellerscope/shared'
import type { RequestOptions } from './api'
import { useAuth } from './auth'

export const numeral = (value: number | null | undefined) =>
  value == null ? '—' : new Intl.NumberFormat().format(value)
export function price(minor: number, currency: string) {
  const formatter = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
  })
  return formatter.format(
    minor / 10 ** (formatter.resolvedOptions().maximumFractionDigits ?? 2),
  )
}
export function parameters(value: object) {
  const result = new URLSearchParams()
  for (const [key, data] of Object.entries(value))
    if (data !== '' && data != null) result.set(key, String(data))
  return result
}
export function useKeywordLibrary() {
  const auth = useAuth()
  const client = useQueryClient()
  const key = ['keyword-library', auth.user?.id]
  const query = useQuery({
    queryKey: key,
    queryFn: () => auth.request<KeywordLibrary>('/keyword-library'),
  })
  const mutation = useMutation({
    mutationFn: ({
      path,
      options,
    }: {
      path: string
      options: RequestOptions
    }) => auth.request(path, options),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  })
  return { query, mutation }
}
