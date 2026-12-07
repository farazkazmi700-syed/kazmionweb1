import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { WatchItem, WatchTarget } from '@sellerscope/shared'
import { Button, Notice } from '@sellerscope/ui'
import { Bell } from 'lucide-react'
import type { RequestOptions } from './api'
import { useAuth } from './auth'

export function useWatch() {
  const auth = useAuth()
  const queries = useQueryClient()
  const queryKey = ['watch-items', auth.user?.id]
  const items = useQuery({
    queryKey,
    queryFn: () => auth.request<WatchItem[]>('/watch/items'),
  })
  const update = async (path: string, options: RequestOptions) => {
    await auth.request(path, options)
    await Promise.all([
      queries.invalidateQueries({ queryKey }),
      queries.invalidateQueries({ queryKey: ['watch-feed', auth.user?.id] }),
      queries.invalidateQueries({ queryKey: ['watch-alerts', auth.user?.id] }),
      queries.invalidateQueries({ queryKey: ['watch-trend', auth.user?.id] }),
      queries.invalidateQueries({
        queryKey: ['market-library', auth.user?.id],
      }),
    ])
  }
  return { items, update }
}

export function WatchTargetButton({
  kind,
  id,
  name,
}: {
  kind: Exclude<WatchTarget, 'SHOP'>
  id: string
  name: string
}) {
  const { items, update } = useWatch()
  const saved = items.data?.find(
    (item) => item.kind === kind && item.targetId === id,
  )
  const mutation = useMutation({
    mutationFn: () =>
      saved
        ? update('/watch/items/' + saved.id, { method: 'DELETE' })
        : update('/watch/items', {
            method: 'POST',
            body: { kind, targetId: id },
          }),
  })
  return (
    <>
      <Button
        tone="outline"
        disabled={!items.data || mutation.isPending}
        aria-label={(saved ? 'Unwatch ' : 'Watch ') + name}
        onClick={() => mutation.mutate()}
      >
        <Bell size={16} aria-hidden /> {saved ? 'Unwatch' : 'Watch'}
      </Button>
      {(mutation.isError || items.isError) && (
        <Notice kind="alert">{(mutation.error ?? items.error)?.message}</Notice>
      )}
    </>
  )
}
