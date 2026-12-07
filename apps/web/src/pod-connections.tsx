import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PodConnect, PodConnectionInfo } from '@sellerscope/shared'
import { Button, Input, Notice, Select } from '@sellerscope/ui'
import { useState } from 'react'
import { useAuth } from './auth'
import { parameters } from './keyword-ui'

export function PodConnections({
  shopId,
  currency,
}: {
  shopId: string
  currency: string
}) {
  const auth = useAuth()
  const client = useQueryClient()
  const [vendor, setVendor] = useState<PodConnect['vendor']>('PRINTIFY')
  const [store, setStore] = useState('')
  const [billing, setBilling] = useState(currency)
  const [token, setToken] = useState('')
  const [status, setStatus] = useState('')
  const key = ['pod-connections', auth.user?.id, shopId]
  const data = useQuery({
    queryKey: key,
    queryFn: () =>
      auth.request<{ enabled: boolean; connections: PodConnectionInfo[] }>(
        '/pod?' + parameters({ shopId }),
      ),
    retry: false,
  })
  const action = useMutation({
    mutationFn: async (
      next:
        { action: 'connect' } | { action: 'sync' | 'disconnect'; id: string },
    ) => {
      if (next.action === 'connect') {
        await auth.request('/pod/connect', {
          method: 'POST',
          body: { shopId, vendor, store, currency: billing, token },
        })
        setToken('')
        return 'Fulfillment account connected.'
      }
      if (next.action === 'disconnect') {
        await auth.request('/pod/' + next.id, { method: 'DELETE' })
        return 'Connection removed. Previously imported costs remain in reports.'
      }
      const result = await auth.request<{
        imported: number
        unmatched: number
        hasMore: boolean
      }>('/pod/' + next.id + '/sync', { method: 'POST' })
      return (
        result.imported +
        ' charge records saved' +
        (result.unmatched
          ? ' · ' + result.unmatched + ' unmatched orders'
          : '') +
        (result.hasMore ? ' · More records available.' : '.')
      )
    },
    onMutate: () => setStatus(''),
    onSuccess: async (message) => {
      setStatus(message)
      await Promise.all([
        client.invalidateQueries({ queryKey: key }),
        client.invalidateQueries({
          queryKey: ['profit-report', auth.user?.id, shopId],
        }),
      ])
    },
  })
  return (
    <section
      className="keyword-panel finance-panel"
      aria-labelledby="pod-heading"
    >
      <header>
        <h2 id="pod-heading">Fulfillment connections</h2>
        <p className="muted">
          Import production and shipping costs from fulfilled Printify or
          Printful orders with matching Etsy order references.
        </p>
      </header>
      {data.isError && <Notice kind="alert">{data.error.message}</Notice>}
      {action.isError && <Notice kind="alert">{action.error.message}</Notice>}
      {status && <Notice>{status}</Notice>}
      {data.data?.enabled === false && (
        <p className="muted">
          A server encryption key is required to connect fulfillment accounts.
        </p>
      )}
      {data.data?.enabled && (
        <form
          className="finance-cost-form"
          onSubmit={(event) => {
            event.preventDefault()
            action.mutate({ action: 'connect' })
          }}
        >
          <div className="finance-inputs">
            <Select
              id="pod-vendor"
              label="Provider"
              value={vendor}
              onChange={(event) =>
                setVendor(
                  event.target.value === 'PRINTFUL' ? 'PRINTFUL' : 'PRINTIFY',
                )
              }
            >
              <option value="PRINTIFY">Printify</option>
              <option value="PRINTFUL">Printful</option>
            </Select>
            <Input
              id="pod-store"
              label="Provider store ID"
              inputMode="numeric"
              pattern="[1-9][0-9]{0,15}"
              required
              value={store}
              onChange={(event) => setStore(event.target.value)}
            />
            {vendor === 'PRINTIFY' && (
              <Input
                id="pod-currency"
                label="Printify billing currency"
                pattern="[A-Z]{3}"
                maxLength={3}
                required
                value={billing}
                onChange={(event) =>
                  setBilling(event.target.value.toUpperCase())
                }
              />
            )}
            <Input
              id="pod-token"
              label="Read-only API token"
              type="password"
              autoComplete="off"
              required
              minLength={12}
              maxLength={1500}
              value={token}
              onChange={(event) => setToken(event.target.value)}
            />
          </div>
          <Button type="submit" disabled={action.isPending}>
            Connect provider
          </Button>
        </form>
      )}
      {!!data.data?.connections.length && (
        <ul className="phase5-list">
          {data.data.connections.map((row) => (
            <li key={row.id}>
              <div>
                <strong>
                  {row.vendor === 'PRINTIFY' ? 'Printify' : 'Printful'} store{' '}
                  {row.store}
                </strong>
                <p className="muted">
                  {row.connected ? 'Connected' : 'Disconnected'}
                  {row.lastSyncedAt
                    ? ' · Last synced ' +
                      new Date(row.lastSyncedAt).toLocaleString()
                    : ''}
                </p>
              </div>
              {row.connected && (
                <div className="keyword-controls">
                  <Button
                    tone="outline"
                    disabled={action.isPending || !data.data.enabled}
                    onClick={() =>
                      action.mutate({ id: row.id, action: 'sync' })
                    }
                  >
                    {row.hasMore ? 'Sync next batch' : 'Sync fulfillment costs'}
                  </Button>
                  <Button
                    tone="quiet"
                    disabled={action.isPending}
                    onClick={() =>
                      action.mutate({ id: row.id, action: 'disconnect' })
                    }
                  >
                    Disconnect
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
