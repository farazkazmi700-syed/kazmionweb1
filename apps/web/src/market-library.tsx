import { useMutation, useQuery } from '@tanstack/react-query'
import { Button, Dialog, EmptyState, Notice, Skeleton } from '@sellerscope/ui'
import type { MarketOpportunity } from '@sellerscope/shared'
import { ArrowLeft, Bookmark, ChartNoAxesCombined } from 'lucide-react'
import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { useAuth } from './auth'
import { numeral, parameters } from './keyword-ui'
import { useMarketLibrary } from './market-ui'

export function MarketLibraryPage() {
  const { query, write } = useMarketLibrary()
  const [name, setName] = useState('')
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<{
    path: string
    label: string
  } | null>(null)
  const mutation = useMutation({
    mutationFn: ({
      path,
      method,
      body,
    }: {
      path: string
      method: string
      body?: unknown
    }) => write(path, { method, body }),
  })
  const askDelete = (path: string, label: string) => {
    mutation.reset()
    setRemoving({ path, label })
  }
  return (
    <div className="keyword-workspace market-workspace">
      <Link to="/app/products" className="back-link">
        <ArrowLeft size={16} aria-hidden /> Back to Product Finder
      </Link>
      <div className="keyword-page-heading">
        <div>
          <p className="eyebrow">Research</p>
          <h1>Research library</h1>
          <p className="muted">
            Review saved products and shops you want to follow.
          </p>
        </div>
        <Button
          onClick={() => {
            setName('')
            mutation.reset()
            setAdding(true)
          }}
        >
          <Bookmark size={16} aria-hidden /> New product list
        </Button>
      </div>
      {query.isPending && <Skeleton label="Loading research library" />}
      {query.isError && <Notice kind="alert">{query.error.message}</Notice>}
      {mutation.isError && !adding && !removing && (
        <Notice kind="alert">{mutation.error.message}</Notice>
      )}
      {query.data && (
        <>
          <section className="keyword-results keyword-panel">
            <h2>Product lists</h2>
            {!query.data.lists.length && (
              <EmptyState title="No product lists yet">
                Save a listing or create a list to organize your research.
              </EmptyState>
            )}
            {query.data.lists.map((list) => (
              <article className="keyword-list-card" key={list.id}>
                <div className="keyword-table-heading">
                  <h3>{list.name}</h3>
                  <Button
                    tone="quiet"
                    aria-label={'Delete ' + list.name}
                    onClick={() =>
                      askDelete('/product-lists/' + list.id, list.name)
                    }
                  >
                    Delete list
                  </Button>
                </div>
                {!list.items.length && (
                  <p className="muted">No products saved.</p>
                )}
                <ul className="keyword-items">
                  {list.items.map((item) => (
                    <li key={item.id}>
                      <Link to={'/app/products/' + item.id}>{item.title}</Link>
                      <Button
                        tone="quiet"
                        aria-label={'Remove ' + item.title}
                        disabled={mutation.isPending}
                        onClick={() =>
                          mutation.mutate({
                            path:
                              '/product-lists/' + list.id + '/items/' + item.id,
                            method: 'DELETE',
                          })
                        }
                      >
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </section>
          <section className="keyword-results keyword-panel">
            <h2>Competitor watchlist</h2>
            {!query.data.watch.length && (
              <EmptyState title="No shops watched">
                Add a shop from Product Finder or Shop Finder.
              </EmptyState>
            )}
            <ul className="keyword-items">
              {query.data.watch.map((item) => (
                <li key={item.id}>
                  <Link to={'/app/market-shops/' + item.id}>{item.name}</Link>
                  <Button
                    tone="quiet"
                    disabled={mutation.isPending}
                    aria-label={'Stop watching ' + item.name}
                    onClick={() =>
                      mutation.mutate({
                        path: '/market/watch/' + item.id,
                        method: 'DELETE',
                      })
                    }
                  >
                    Stop watching
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      <Dialog
        open={adding}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setAdding(false)
        }}
        title="New product list"
        description="Name the list so you can find it later."
      >
        <label className="keyword-dialog-label">
          List name
          <input
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {mutation.isError && (
          <Notice kind="alert">{mutation.error.message}</Notice>
        )}
        <div className="dialog-actions">
          <Button tone="outline" onClick={() => setAdding(false)}>
            Cancel
          </Button>
          <Button
            disabled={!name.trim() || mutation.isPending}
            onClick={() =>
              mutation.mutate(
                { path: '/product-lists', method: 'POST', body: { name } },
                { onSuccess: () => setAdding(false) },
              )
            }
          >
            Create list
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setRemoving(null)
        }}
        title="Delete product list?"
        description={removing?.label ?? ''}
      >
        {mutation.isError && (
          <Notice kind="alert">{mutation.error.message}</Notice>
        )}
        <div className="dialog-actions">
          <Button tone="outline" onClick={() => setRemoving(null)}>
            Cancel
          </Button>
          <Button
            disabled={mutation.isPending}
            onClick={() =>
              removing &&
              mutation.mutate(
                { path: removing.path, method: 'DELETE' },
                { onSuccess: () => setRemoving(null) },
              )
            }
          >
            Delete list
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
export function ProductOpportunities() {
  const auth = useAuth()
  const { selected } = useOutletContext<{
    selected?: { id: string; name: string }
  }>()
  const query = useQuery({
    queryKey: ['market-opportunities', auth.user?.id, selected?.id],
    queryFn: () =>
      auth.request<MarketOpportunity[]>(
        '/products/opportunities?' + parameters({ shopId: selected?.id }),
      ),
    enabled: Boolean(selected),
    retry: false,
  })
  return (
    <div className="keyword-workspace market-workspace">
      <Link to="/app/products" className="back-link">
        <ArrowLeft size={16} aria-hidden /> Back to Product Finder
      </Link>
      <div className="keyword-page-heading">
        <div>
          <p className="eyebrow">Research</p>
          <h1>What should I sell next?</h1>
          <p className="muted">
            {selected
              ? 'Category signals for ' + selected.name + '.'
              : 'Choose an active shop to find related categories.'}
          </p>
        </div>
      </div>
      {!selected && (
        <section className="keyword-results keyword-panel">
          <EmptyState title="Connect a shop first">
            Sync a shop with listings to find related niches.
          </EmptyState>
          <Link to="/app/shops" className="ss-button ss-button--outline">
            Connected shops
          </Link>
        </section>
      )}
      {selected && query.isPending && (
        <Skeleton label="Loading niche opportunities" />
      )}
      {query.isError && <Notice kind="alert">{query.error.message}</Notice>}
      {query.data && !query.data.length && (
        <section className="keyword-results keyword-panel">
          <EmptyState title="No category observations yet">
            Sync shop listings and collect keyword history for related
            categories.
          </EmptyState>
        </section>
      )}
      {!!query.data?.length && (
        <div className="market-opportunities">
          {query.data.map((entry) => (
            <article
              key={entry.category}
              className="keyword-results keyword-panel"
            >
              <span className="market-shop-icon">
                <ChartNoAxesCombined size={20} aria-hidden />
              </span>
              <h2>{entry.label}</h2>
              <dl>
                <div>
                  <dt>Est. demand growth</dt>
                  <dd>
                    {entry.growth === null
                      ? '—'
                      : (entry.growth > 0 ? '+' : '') + entry.growth + '%'}
                  </dd>
                </div>
                <div>
                  <dt>Competition score</dt>
                  <dd>{numeral(entry.competition)}</dd>
                </div>
                <div>
                  <dt>Observed sample</dt>
                  <dd>{numeral(entry.sampleSize)}</dd>
                </div>
              </dl>
              <Link
                className="ss-button ss-button--outline"
                to={'/app/products?' + parameters({ category: entry.category })}
              >
                View products
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
