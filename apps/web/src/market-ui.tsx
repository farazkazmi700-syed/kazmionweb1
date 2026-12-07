import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { Button, Dialog, Notice } from '@sellerscope/ui'
import type {
  MarketImage,
  MarketLibrary,
  MarketMoney,
  MarketProduct,
} from '@sellerscope/shared'
import { Bell, Bookmark, ImageOff } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { RequestOptions } from './api'
import { useAuth } from './auth'
import { price } from './keyword-ui'

export const shownPrice = (value: MarketMoney | null) =>
  value ? price(value.minor, value.currency) : '—'
export function age(value: string | null) {
  if (!value) return '—'
  const months = Math.max(
    0,
    Math.floor((Date.now() - Date.parse(value)) / (30.4375 * 86400000)),
  )
  return months >= 12
    ? `${Math.floor(months / 12)}y ${months % 12}m`
    : months
      ? months + 'm'
      : '<1m'
}
export function MarketThumbnail({
  image,
  large = false,
}: {
  image: MarketImage | null
  large?: boolean
}) {
  const className = 'market-thumb' + (large ? ' market-thumb--large' : '')
  if (image?.demoTile !== undefined)
    return (
      <span
        className={className + ' market-thumb--demo'}
        aria-hidden
        style={{
          backgroundPosition:
            (image.demoTile % 3) * 50 +
            '% ' +
            Math.floor(image.demoTile / 3) * 100 +
            '%',
        }}
      />
    )
  if (image?.url)
    return (
      <img
        className={className}
        src={image.url}
        loading="lazy"
        decoding="async"
        alt=""
        referrerPolicy="no-referrer"
      />
    )
  return (
    <span className={className} aria-hidden>
      <ImageOff size={large ? 34 : 18} />
    </span>
  )
}
export function useMarketLibrary() {
  const auth = useAuth()
  const client = useQueryClient()
  const queryKey = ['market-library', auth.user?.id]
  return {
    query: useQuery({
      queryKey,
      queryFn: () => auth.request<MarketLibrary>('/market/library'),
    }),
    write: async (path: string, options: RequestOptions) => {
      const response = await auth.request(path, options)
      await Promise.all([
        client.invalidateQueries({ queryKey }),
        client.invalidateQueries({ queryKey: ['watch-items', auth.user?.id] }),
        client.invalidateQueries({ queryKey: ['watch-feed', auth.user?.id] }),
        client.invalidateQueries({ queryKey: ['watch-alerts', auth.user?.id] }),
      ])
      return response
    },
  }
}
export function WatchButton({ id, name }: { id: string; name: string }) {
  const { query, write } = useMarketLibrary()
  const saved = query.data?.watch.some((shop) => shop.id === id) ?? false
  const mutation = useMutation({
    mutationFn: () =>
      write('/market/watch/' + id, { method: saved ? 'DELETE' : 'POST' }),
  })
  return (
    <>
      <Button
        tone="outline"
        disabled={query.isPending || mutation.isPending}
        aria-label={(saved ? 'Unwatch ' : 'Watch ') + name}
        onClick={() => mutation.mutate()}
      >
        <Bell size={16} aria-hidden />
        {saved ? 'Unwatch' : 'Watch'}
      </Button>
      {mutation.isError && (
        <Notice kind="alert">{mutation.error.message}</Notice>
      )}
    </>
  )
}
export function SaveProductDialog({
  product,
  onClose,
}: {
  product: MarketProduct | null
  onClose: () => void
}) {
  const { query, write } = useMarketLibrary()
  const [list, setList] = useState('')
  const [name, setName] = useState('')
  const [saved, setSaved] = useState(false)
  const lists = query.data?.lists ?? []
  useEffect(() => {
    setList('')
    setName('')
    setSaved(false)
  }, [product?.id])
  const destination = list || lists[0]?.id || 'new'
  const mutation = useMutation({
    mutationFn: async () => {
      if (!product) return
      let id = destination
      if (id === 'new') {
        const value = (await write('/product-lists', {
          method: 'POST',
          body: { name },
        })) as { id: string }
        id = value.id
        setList(id)
      }
      await write('/product-lists/' + id + '/items', {
        method: 'POST',
        body: { productId: product.id },
      })
    },
    onSuccess: () => setSaved(true),
  })
  const close = () => {
    if (mutation.isPending) return
    mutation.reset()
    onClose()
  }
  return (
    <Dialog
      open={Boolean(product)}
      onOpenChange={(open) => {
        if (!open) close()
      }}
      title="Save product"
      description={product?.title ?? ''}
    >
      {saved ? (
        <>
          <Notice>Product saved.</Notice>
          <div className="dialog-actions">
            <Button onClick={close}>Done</Button>
          </div>
        </>
      ) : (
        <>
          <label className="keyword-dialog-label">
            Product list
            <select
              value={destination}
              disabled={query.isPending}
              onChange={(event) => setList(event.target.value)}
            >
              {lists.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
              <option value="new">Create a new list</option>
            </select>
          </label>
          {destination === 'new' && (
            <label className="keyword-dialog-label">
              List name
              <input
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
          )}
          {mutation.isError && (
            <Notice kind="alert">{mutation.error.message}</Notice>
          )}
          <div className="dialog-actions">
            <Button
              tone="outline"
              disabled={mutation.isPending}
              onClick={close}
            >
              Cancel
            </Button>
            <Button
              disabled={
                query.isPending ||
                mutation.isPending ||
                (destination === 'new' && !name.trim())
              }
              onClick={() => mutation.mutate()}
            >
              <Bookmark size={16} aria-hidden /> Save product
            </Button>
          </div>
        </>
      )}
    </Dialog>
  )
}

export function MarketTable<T extends { id: string }>({
  headers,
  rows,
  label,
  render,
}: {
  headers: string[]
  rows: T[]
  label: string
  render: (row: T) => ReactNode[]
}) {
  const columns = useMemo(
    () => headers.map((header, index) => ({ id: String(index), header })),
    [headers],
  )
  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
  })
  const model = table.getRowModel().rows
  const scroll = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({
    count: model.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 68,
    overscan: 5,
    getItemKey: (index) => model[index].id,
  })
  const visible = virtual.getVirtualItems()
  const before = visible[0]?.start ?? 0
  const after = visible.length
    ? virtual.getTotalSize() - visible[visible.length - 1].end
    : 0
  const spacer = (height: number) => (
    <tr aria-hidden>
      <td colSpan={headers.length} style={{ height, padding: 0, border: 0 }} />
    </tr>
  )
  return (
    <div
      ref={scroll}
      className="market-table-scroll"
      tabIndex={0}
      role="region"
      aria-label={label}
    >
      <table className="ss-table market-table" aria-rowcount={rows.length + 1}>
        <caption className="sr-only">{label}</caption>
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => (
                <th key={header.id} scope="col">
                  {flexRender(
                    header.column.columnDef.header,
                    header.getContext(),
                  )}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {before > 0 && spacer(before)}
          {visible.map((item) => (
            <tr
              key={item.key}
              data-index={item.index}
              ref={virtual.measureElement}
              aria-rowindex={item.index + 2}
            >
              {render(model[item.index].original).map((cell, index) => (
                <td key={headers[index]}>{cell}</td>
              ))}
            </tr>
          ))}
          {after > 0 && spacer(after)}
        </tbody>
      </table>
    </div>
  )
}
export function MarketLocked({ count }: { count: number }) {
  return count > 0 ? (
    <div className="keyword-locked">
      <div className="keyword-locked-preview" aria-hidden>
        {Array.from({ length: Math.min(count, 3) }, (_, i) => (
          <div key={i}>
            <i />
            <i />
            <i />
            <i />
          </div>
        ))}
      </div>
      <p>Upgrade to view {count.toLocaleString()} more results.</p>
    </div>
  ) : null
}
