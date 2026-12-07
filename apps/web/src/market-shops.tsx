import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Button, EmptyState, Notice, Skeleton } from '@sellerscope/ui'
import { shopSearch } from '@sellerscope/shared'
import type {
  MarketOptions,
  MarketPage,
  MarketProduct,
  MarketShopDetail,
  MarketShopSummary,
} from '@sellerscope/shared'
import { ArrowLeft, ExternalLink, Search, Store } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from './auth'
import { numeral, parameters, price } from './keyword-ui'
import {
  age,
  MarketLocked,
  MarketTable,
  MarketThumbnail,
  shownPrice,
  WatchButton,
} from './market-ui'

const Chart = lazy(async () => ({
  default: (await import('@sellerscope/ui/charts')).SeriesChart,
}))
const sorts = {
  relevance: 'Relevance',
  sales: 'Est. monthly sales',
  revenue: 'Est. monthly revenue',
  reviews: 'Reviews',
  newest: 'Newest',
}
export function ShopFinder() {
  const auth = useAuth()
  const [params, setParams] = useSearchParams()
  const serialized = params.toString()
  const [draft, setDraft] = useState(() => Object.fromEntries(params))
  const parsed = shopSearch.safeParse(Object.fromEntries(params))
  const filter = parsed.success ? parsed.data : undefined
  const [error, setError] = useState('')
  useEffect(
    () => setDraft(Object.fromEntries(new URLSearchParams(serialized))),
    [serialized],
  )
  const options = useQuery({
    queryKey: ['market-options', auth.user?.id],
    queryFn: () => auth.request<MarketOptions>('/market/options'),
  })
  const result = useInfiniteQuery({
    queryKey: ['market-shops', auth.user?.id, serialized],
    queryFn: ({ pageParam }) =>
      auth.request<MarketPage<MarketShopSummary>>(
        '/market-shops/search?' + parameters({ ...filter, cursor: pageParam }),
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: Boolean(filter),
    retry: false,
  })
  const page = result.data?.pages[0]
  const rows = result.data?.pages.flatMap((entry) => entry.rows) ?? []
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next = shopSearch.safeParse(Object.fromEntries(parameters(draft)))
    if (!next.success) {
      setError(next.error.issues[0].message)
      return
    }
    setError('')
    setParams(parameters(next.data))
  }
  const detailPath = (id: string) =>
    '/app/market-shops/' + id + (serialized ? '?' + serialized : '')
  return (
    <div className="keyword-workspace market-workspace">
      <div className="keyword-page-heading">
        <div>
          <p className="eyebrow">Research</p>
          <h1>Shop Finder</h1>
          <p className="muted">
            Find shops by name or niche and review their catalog.
          </p>
        </div>
        <Link to="/app/market-library" className="ss-button ss-button--outline">
          Research library
        </Link>
      </div>
      <form className="keyword-search-card" onSubmit={submit}>
        <div className="market-search-row market-search-row--shops">
          <label>
            Shop search
            <input
              placeholder={
                draft.mode === 'niche'
                  ? 'e.g. stationery'
                  : 'e.g. Juniper Studio'
              }
              value={draft.q ?? ''}
              maxLength={100}
              onChange={(event) =>
                setDraft({ ...draft, q: event.target.value })
              }
            />
          </label>
          <label>
            Search by
            <select
              value={draft.mode ?? 'name'}
              onChange={(event) =>
                setDraft({ ...draft, mode: event.target.value })
              }
            >
              <option value="name">Shop name</option>
              <option value="niche">Keyword niche</option>
            </select>
          </label>
          <Button type="submit">
            <Search size={16} aria-hidden /> Search shops
          </Button>
        </div>
        {options.data && (
          <span className="keyword-source market-source">
            {options.data.source === 'DEMO' ? 'Demo data' : 'Etsy Open API'}
          </span>
        )}
        {(error || !parsed.success) && (
          <Notice kind="alert">
            {error || 'These search filters are invalid.'}
          </Notice>
        )}
      </form>
      {result.isPending && filter && <Skeleton label="Loading shops" />}
      {result.isError && <Notice kind="alert">{result.error.message}</Notice>}
      {page && (
        <section className="keyword-results">
          <div className="keyword-table-heading">
            <div>
              <h2>Shop results</h2>
              <p className="muted">
                {options.data?.demo
                  ? options.data.demo.shops.toLocaleString() +
                    ' shops in the demo catalog'
                  : 'Public shop profiles and available metrics'}
              </p>
            </div>
            <div className="keyword-controls market-sort">
              <label>
                Sort by
                <select
                  value={filter?.sort ?? 'relevance'}
                  onChange={(event) =>
                    setParams(
                      parameters({
                        ...filter,
                        sort: event.target.value,
                        cursor: undefined,
                      }),
                    )
                  }
                >
                  {Object.entries(sorts).map(([id, caption]) => (
                    <option key={id} value={id}>
                      {caption}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                tone="outline"
                disabled={filter?.sort === 'relevance'}
                onClick={() =>
                  setParams(
                    parameters({
                      ...filter,
                      order: filter?.order === 'asc' ? 'desc' : 'asc',
                      cursor: undefined,
                    }),
                  )
                }
              >
                {filter?.order === 'asc' ? 'Ascending' : 'Descending'}
              </Button>
            </div>
          </div>
          {rows.length ? (
            <MarketTable
              key={serialized}
              headers={[
                'Shop',
                'Location',
                'Shop age',
                'Est. monthly sales',
                'Est. monthly revenue',
                'Reviews',
                'Listings',
                'Actions',
              ]}
              rows={rows}
              label="Shop search results"
              render={(row) => [
                <div className="market-product-cell">
                  <span className="market-shop-icon">
                    <Store size={19} aria-hidden />
                  </span>
                  <div>
                    <Link to={detailPath(row.id)}>{row.name}</Link>
                    {row.niches[0] && <small>{row.niches[0]}</small>}
                  </div>
                </div>,
                row.location ?? '—',
                age(row.createdAt),
                numeral(row.sales),
                shownPrice(row.revenue),
                numeral(row.reviews),
                numeral(row.activeListings),
                <WatchButton id={row.id} name={row.name} />,
              ]}
            />
          ) : (
            <EmptyState title="No matching shops">
              Try another name or keyword niche.
            </EmptyState>
          )}
          <MarketLocked count={page.locked} />
          {result.hasNextPage && (
            <Button
              tone="outline"
              className="keyword-more"
              disabled={result.isFetchingNextPage}
              onClick={() => void result.fetchNextPage()}
            >
              Load more shops
            </Button>
          )}
        </section>
      )}
    </div>
  )
}
function ListingsPanel({
  title,
  rows,
  locked = false,
}: {
  title: string
  rows: MarketProduct[]
  locked?: boolean
}) {
  return (
    <section className="keyword-results keyword-panel">
      <h2>{title}</h2>
      {locked ? (
        <p className="muted">Upgrade to view the new listings feed.</p>
      ) : !rows.length ? (
        <p className="muted">No sampled listings available.</p>
      ) : (
        <ul className="market-related">
          {rows.map((item) => (
            <li key={item.id}>
              <MarketThumbnail image={item.image} />
              <div>
                <Link to={'/app/products/' + item.id}>{item.title}</Link>
                <small>{item.categoryLabel}</small>
              </div>
              <strong>{shownPrice(item.price)}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
export function ShopAnalyzer() {
  const auth = useAuth()
  const { shopId } = useParams()
  const [params] = useSearchParams()
  const [performance, setPerformance] = useState<'sales' | 'revenue'>('sales')
  const found = useQuery({
    queryKey: ['market-shop', auth.user?.id, shopId],
    queryFn: () => auth.request<MarketShopDetail>('/market-shops/' + shopId),
    retry: false,
  })
  const row = found.data
  const reviews =
    row?.reviewsHistory.flatMap((value) =>
      value.reviews === null
        ? []
        : [{ period: value.month, value: value.reviews }],
    ) ?? []
  const history =
    row?.performance.history.flatMap((value) => {
      if (performance === 'sales')
        return value.sales === null
          ? []
          : [{ period: value.month, value: value.sales }]
      if (!value.revenue) return []
      const digits =
        new Intl.NumberFormat('en', {
          style: 'currency',
          currency: value.revenue.currency,
        }).resolvedOptions().maximumFractionDigits ?? 2
      return [
        { period: value.month, value: value.revenue.minor / 10 ** digits },
      ]
    }) ?? []
  const back =
    '/app/market-shops' + (params.toString() ? '?' + params.toString() : '')
  return (
    <div className="keyword-workspace market-workspace">
      <Link className="back-link" to={back}>
        <ArrowLeft size={16} aria-hidden /> Back to Shop Finder
      </Link>
      {found.isPending && <Skeleton label="Loading shop analysis" />}
      {found.isError && <Notice kind="alert">{found.error.message}</Notice>}
      {row && (
        <>
          <div className="keyword-page-heading">
            <div>
              <p className="eyebrow">Shop Analyzer</p>
              <h1>{row.name}</h1>
              <p className="muted">
                {row.source === 'DEMO' ? 'Demo data' : 'Etsy Open API'} ·{' '}
                {row.location ?? 'Location unavailable'} · Shop age{' '}
                {age(row.createdAt)}
              </p>
            </div>
            <div className="keyword-controls">
              <WatchButton id={row.id} name={row.name} />
              {row.url && (
                <a
                  href={row.url}
                  className="ss-button ss-button--outline"
                  target="_blank"
                  rel="noreferrer"
                >
                  Open on Etsy <ExternalLink size={15} aria-hidden />
                </a>
              )}
            </div>
          </div>
          <div className="keyword-summary">
            <div>
              <span>Est. monthly sales</span>
              <strong>{numeral(row.sales)}</strong>
            </div>
            <div>
              <span>Est. monthly revenue</span>
              <strong>{shownPrice(row.revenue)}</strong>
            </div>
            <div>
              <span>Reviews</span>
              <strong>{numeral(row.reviews)}</strong>
              <small>
                {row.rating === null
                  ? 'Rating unavailable'
                  : row.rating + ' / 5 average rating'}
              </small>
            </div>
          </div>
          <section className="keyword-results keyword-panel">
            <div className="keyword-table-heading">
              <h2>Performance over time</h2>
              {row.performance.allowed && (
                <div className="keyword-controls">
                  <Button
                    tone={performance === 'sales' ? 'primary' : 'outline'}
                    aria-pressed={performance === 'sales'}
                    onClick={() => setPerformance('sales')}
                  >
                    Est. sales
                  </Button>
                  <Button
                    tone={performance === 'revenue' ? 'primary' : 'outline'}
                    aria-pressed={performance === 'revenue'}
                    onClick={() => setPerformance('revenue')}
                  >
                    Est. revenue
                  </Button>
                </div>
              )}
            </div>
            {!row.performance.allowed ? (
              <EmptyState title="Shop performance requires Pro">
                Upgrade to access estimated sales and revenue history.
              </EmptyState>
            ) : history.length ? (
              <Suspense
                fallback={<Skeleton label="Loading performance chart" />}
              >
                <Chart
                  label={
                    performance === 'sales'
                      ? 'Est. sales by month'
                      : 'Est. revenue by month'
                  }
                  data={history}
                />
              </Suspense>
            ) : (
              <EmptyState title="No calibrated history">
                Monthly sales and revenue estimates need calibrated data.
              </EmptyState>
            )}
          </section>
          <section className="keyword-results keyword-panel">
            <h2>Review velocity</h2>
            {reviews.length ? (
              <Suspense fallback={<Skeleton label="Loading reviews chart" />}>
                <Chart
                  label={
                    row.source === 'DEMO'
                      ? 'Demo reviews by month'
                      : 'Sampled reviews by month'
                  }
                  data={reviews}
                />
              </Suspense>
            ) : (
              <EmptyState title="No reviews in the sample">
                Review history appears when observations are available.
              </EmptyState>
            )}
          </section>
          <div className="keyword-detail-grid">
            <section className="keyword-results keyword-panel">
              <h2>Category mix</h2>
              <p className="muted">
                {row.sampledListings}{' '}
                {row.isPartial ? 'sampled listings' : 'listings'}
              </p>
              <ul className="keyword-distribution">
                {row.categories.map((item) => (
                  <li key={item.label}>
                    <span>{item.label}</span>
                    <meter
                      min={0}
                      max={Math.max(1, row.sampledListings)}
                      value={item.count}
                      aria-label={item.label + ' listings'}
                    />
                    <strong>{item.count}</strong>
                  </li>
                ))}
              </ul>
            </section>
            <section className="keyword-results keyword-panel">
              <h2>Price distribution</h2>
              <ul className="keyword-distribution">
                {row.prices.map((item) => (
                  <li key={item.min}>
                    <span>
                      {price(item.min, item.currency)}
                      {item.max === null
                        ? '+'
                        : '–' + price(item.max, item.currency)}
                    </span>
                    <meter
                      min={0}
                      max={Math.max(
                        1,
                        ...row.prices.map((bucket) => bucket.count),
                      )}
                      value={item.count}
                      aria-label="Listings in price range"
                    />
                    <strong>{item.count}</strong>
                  </li>
                ))}
              </ul>
              {!row.prices.length && (
                <p className="muted">No sampled prices available.</p>
              )}
            </section>
          </div>
          <div className="keyword-detail-grid">
            <ListingsPanel title="Top listings" rows={row.top} />
            <ListingsPanel
              title="New listings"
              rows={row.recent}
              locked={row.recentLocked}
            />
          </div>
        </>
      )}
    </div>
  )
}
