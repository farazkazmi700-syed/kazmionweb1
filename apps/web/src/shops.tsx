import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ConnectedShop, ShopsResult } from '@sellerscope/shared'
import { Button, Dialog, EmptyState, Notice, Skeleton } from '@sellerscope/ui'
import { ArrowLeft, RefreshCw, Store, Unplug } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import { useAuth } from './auth'

const activeSync = (shop: ConnectedShop) =>
  shop.sync.status === 'QUEUED' || shop.sync.status === 'RUNNING'
const labels = {
  ACTIVE: 'Connected',
  NEEDS_REAUTH: 'Reconnect required',
  DISCONNECTED: 'Disconnected',
}
const errors: Record<string, string> = {
  ETSY_STATE:
    'The connection expired or your sign-in session changed. Start the Etsy connection again.',
  ETSY_AUTH: 'Etsy authorization failed. Start the connection again.',
  ETSY_NO_SHOP: 'Etsy did not return a shop owned by this account.',
  ETSY_EMAIL_EXISTS:
    'Sign in to your existing SellerScope account, then connect Etsy from Connected shops.',
  ETSY_CONFLICT:
    'This Etsy identity is already in use. Sign in to the account it is connected to.',
  SHOP_LIMIT: 'Your plan has reached its connected shop limit.',
  ETSY_RATE:
    'Etsy is receiving too many requests. Wait a moment and try again.',
}

export function useShopWorkspace() {
  const auth = useAuth()
  const id = auth.user?.id
  const storageKey = 'sellerscope-shop:' + id
  const [choice, setChoice] = useState(
    () => localStorage.getItem(storageKey) ?? '',
  )
  const [params, setParams] = useSearchParams()
  const queryKey = ['shops', id]
  const query = useQuery({
    queryKey,
    queryFn: () => auth.request<ShopsResult>('/shops'),
    enabled: Boolean(id),
    staleTime: 1000,
    refetchInterval: (current) =>
      current.state.data?.shops.some(activeSync) ? 1250 : 30_000,
  })
  const shops = query.data?.shops ?? []
  const requested = params.get('connected')
  const selectable = shops.filter((shop) => shop.status === 'ACTIVE')
  const selected =
    selectable.find((shop) => shop.id === choice) ?? selectable[0]
  const choose = (value: string) => {
    setChoice(value)
    localStorage.setItem(storageKey, value)
  }
  useEffect(() => {
    if (
      requested &&
      query.data?.shops.some(
        (shop) => shop.id === requested && shop.status === 'ACTIVE',
      )
    ) {
      setChoice(requested)
      localStorage.setItem(storageKey, requested)
      const next = new URLSearchParams(params)
      next.delete('connected')
      setParams(next, { replace: true })
    }
  }, [requested, query.data, storageKey, params, setParams])
  return { query, queryKey, shops, selectable, selected, choose }
}
type ShopWorkspace = ReturnType<typeof useShopWorkspace>

export function ShopSwitcher({ workspace }: { workspace: ShopWorkspace }) {
  if (!workspace.selected)
    return (
      <Link to="/app/shops" className="shop-indicator">
        <Store size={17} aria-hidden /> Connect a shop
      </Link>
    )
  return (
    <label className="shop-switcher">
      <Store size={16} aria-hidden />
      <span className="sr-only">Active shop</span>
      <select
        aria-label="Active shop"
        value={workspace.selected.id}
        onChange={(event) => workspace.choose(event.target.value)}
      >
        {workspace.selectable.map((shop) => (
          <option key={shop.id} value={shop.id}>
            {shop.name}
          </option>
        ))}
      </select>
    </label>
  )
}

export function ShopConnections() {
  const auth = useAuth()
  const queries = useQueryClient()
  const { query, queryKey, shops, selected, choose } =
    useOutletContext<ShopWorkspace>()
  const [disconnecting, setDisconnecting] = useState<ConnectedShop | null>(null)
  const [deleteData, setDeleteData] = useState(false)
  const mutation = useMutation({
    mutationFn: async (action: {
      type: 'etsy' | 'demo' | 'sync' | 'disconnect'
      id?: string
      deleteData?: boolean
    }) => {
      if (action.type === 'etsy') {
        const result = await auth.request<{ authorizeUrl: string }>(
          '/shops/connect/etsy',
          { method: 'POST' },
        )
        window.location.assign(result.authorizeUrl)
        return
      }
      if (action.type === 'demo') {
        const shop = await auth.request<ConnectedShop>('/shops/connect/demo', {
          method: 'POST',
        })
        choose(shop.id)
      } else {
        await auth.request('/shops/' + action.id + '/' + action.type, {
          method: 'POST',
          body:
            action.type === 'disconnect'
              ? { deleteData: action.deleteData }
              : undefined,
        })
      }
    },
    onSuccess: (_result, action) => {
      if (action.type === 'disconnect') setDisconnecting(null)
      void queries.invalidateQueries({ queryKey })
    },
  })
  const options = query.data
  const connectedCount = shops.filter(
    (shop) => shop.status !== 'DISCONNECTED',
  ).length
  const limitReached = options?.limit != null && connectedCount >= options.limit
  return (
    <>
      <div className="shops-heading">
        <div>
          <p className="eyebrow">Workspace</p>
          <h1>Connected shops</h1>
          <p className="muted">Manage shop access and see what has synced.</p>
        </div>
        {options?.etsy && (
          <Button
            disabled={mutation.isPending || limitReached}
            onClick={() => mutation.mutate({ type: 'etsy' })}
          >
            <Store size={16} aria-hidden /> Connect Etsy shop
          </Button>
        )}
        {options?.demo && !limitReached && (
          <Button
            disabled={mutation.isPending}
            onClick={() => mutation.mutate({ type: 'demo' })}
          >
            <Store size={16} aria-hidden /> Connect demo shop
          </Button>
        )}
      </div>
      {options && (
        <p className="shop-limit">
          {options.limit == null
            ? connectedCount + ' connected'
            : connectedCount + ' of ' + options.limit + ' connected shops'}
        </p>
      )}
      {query.isPending && <Skeleton label="Loading shops" />}
      {query.isError && <Notice kind="alert">{query.error.message}</Notice>}
      {mutation.isError && !disconnecting && (
        <Notice kind="alert">{mutation.error.message}</Notice>
      )}
      {options && !shops.length && (
        <div className="settings-card">
          <EmptyState title="No shops connected">
            {options.demo
              ? 'Connect the demo shop to try syncing with sample data.'
              : 'Connect an Etsy shop to import listings, orders, fees, and reviews.'}
          </EmptyState>
        </div>
      )}
      <div className="shop-list">
        {shops.map((shop) => (
          <article key={shop.id} className="settings-card shop-card">
            <div className="shop-card-top">
              <span className="feature-icon">
                <Store size={20} aria-hidden />
              </span>
              <div className="shop-name">
                <h2>{shop.name}</h2>
                <p>
                  {shop.provider === 'DEMO' ? 'Demo shop' : 'Etsy shop'} ·{' '}
                  {shop.currency}
                </p>
              </div>
              <span
                className={
                  'shop-status shop-status--' + shop.status.toLowerCase()
                }
              >
                {labels[shop.status]}
              </span>
            </div>
            {shop.status === 'DISCONNECTED' && shop.provider === 'ETSY' && (
              <p className="muted">
                Manage app permissions from your{' '}
                <a
                  href="https://www.etsy.com/your/account"
                  target="_blank"
                  rel="noreferrer"
                >
                  Etsy account
                </a>
                .
              </p>
            )}
            {shop.status === 'NEEDS_REAUTH' && (
              <Notice kind="alert">
                Reconnect this shop to resume syncing.
              </Notice>
            )}
            <dl className="shop-counts">
              {Object.entries(shop.counts).map(([key, value]) => (
                <div key={key}>
                  <dt>{key === 'ledgerEntries' ? 'Fees and ledger' : key}</dt>
                  <dd>{value.toLocaleString()}</dd>
                </div>
              ))}
            </dl>
            {activeSync(shop) && (
              <div className="shop-progress" role="status">
                <label htmlFor={'sync-' + shop.id}>
                  {shop.sync.status === 'QUEUED'
                    ? 'Sync queued'
                    : 'Syncing ' + shop.sync.step?.toLowerCase()}{' '}
                  · {shop.sync.percent}%
                </label>
                <progress
                  id={'sync-' + shop.id}
                  value={shop.sync.percent}
                  max={100}
                />
              </div>
            )}
            {shop.sync.status === 'FAILED' && shop.status === 'ACTIVE' && (
              <Notice kind="alert">
                Sync paused after repeated errors. Choose Sync now to retry.
              </Notice>
            )}
            <p className="muted shop-details">
              {shop.lastSyncedAt
                ? 'Last synced ' + new Date(shop.lastSyncedAt).toLocaleString()
                : 'Waiting for first sync'}
              {shop.scopes.length > 0 && (
                <span>Read permissions · {shop.scopes.join(', ')}</span>
              )}
            </p>
            <div className="shop-card-actions">
              {shop.status === 'ACTIVE' && shop.id !== selected?.id && (
                <Button tone="outline" onClick={() => choose(shop.id)}>
                  Use this shop
                </Button>
              )}
              {shop.status === 'ACTIVE' && (
                <Button
                  tone="outline"
                  disabled={mutation.isPending || activeSync(shop)}
                  onClick={() => mutation.mutate({ type: 'sync', id: shop.id })}
                >
                  <RefreshCw size={15} aria-hidden /> Sync now
                </Button>
              )}
              {shop.status !== 'ACTIVE' &&
                shop.provider === 'ETSY' &&
                options?.etsy && (
                  <Button
                    tone="outline"
                    disabled={
                      mutation.isPending ||
                      (shop.status === 'DISCONNECTED' && limitReached)
                    }
                    onClick={() => mutation.mutate({ type: 'etsy' })}
                  >
                    Reconnect Etsy
                  </Button>
                )}
              {shop.status === 'DISCONNECTED' &&
                shop.provider === 'DEMO' &&
                options?.demo && (
                  <Button
                    tone="outline"
                    disabled={mutation.isPending || limitReached}
                    onClick={() => mutation.mutate({ type: 'demo' })}
                  >
                    Reconnect demo
                  </Button>
                )}
              <Button
                tone="quiet"
                disabled={mutation.isPending}
                onClick={() => {
                  mutation.reset()
                  setDeleteData(shop.status === 'DISCONNECTED')
                  setDisconnecting(shop)
                }}
              >
                <Unplug size={15} aria-hidden />{' '}
                {shop.status === 'DISCONNECTED'
                  ? 'Delete retained data'
                  : 'Disconnect'}
              </Button>
            </div>
          </article>
        ))}
      </div>
      <Dialog
        open={disconnecting !== null}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setDisconnecting(null)
        }}
        title={
          disconnecting?.status === 'DISCONNECTED'
            ? 'Delete retained shop data?'
            : 'Disconnect shop?'
        }
        description={
          disconnecting?.status === 'DISCONNECTED'
            ? 'This deletes the synced copy of the shop data from SellerScope.'
            : 'Sync will stop. You can keep the synced copy or delete it from SellerScope.'
        }
      >
        {disconnecting?.status !== 'DISCONNECTED' && (
          <label className="delete-shop-checkbox">
            <input
              type="checkbox"
              checked={deleteData}
              onChange={(event) => setDeleteData(event.target.checked)}
            />{' '}
            Delete synced data
          </label>
        )}
        {mutation.isError && (
          <Notice kind="alert">{mutation.error.message}</Notice>
        )}
        <div className="dialog-actions">
          <Button
            tone="outline"
            disabled={mutation.isPending}
            onClick={() => setDisconnecting(null)}
          >
            Cancel
          </Button>
          <Button
            disabled={mutation.isPending}
            onClick={() =>
              disconnecting &&
              mutation.mutate({
                type: 'disconnect',
                id: disconnecting.id,
                deleteData,
              })
            }
          >
            {disconnecting?.status === 'DISCONNECTED'
              ? 'Delete data'
              : 'Disconnect shop'}
          </Button>
        </div>
      </Dialog>
    </>
  )
}

export function EtsyResult() {
  const auth = useAuth()
  const [params] = useSearchParams()
  return (
    <main className="etsy-result">
      <div className="auth-card">
        <h1>Etsy connection ended</h1>
        <p>
          {errors[params.get('code') ?? ''] ??
            'Etsy could not complete the connection. Try again.'}
        </p>
        <Link to={auth.user ? '/app/shops' : '/login'} className="back-link">
          <ArrowLeft size={16} aria-hidden />{' '}
          {auth.user ? 'Connected shops' : 'Back to sign in'}
        </Link>
      </div>
    </main>
  )
}
