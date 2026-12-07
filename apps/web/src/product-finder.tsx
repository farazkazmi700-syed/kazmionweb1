import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Button, Dialog, EmptyState, Notice, Skeleton } from '@sellerscope/ui'
import { productSearch } from '@sellerscope/shared'
import type {
  MarketOptions,
  MarketPage,
  MarketProduct,
  ProductDetail,
} from '@sellerscope/shared'
import {
  Bookmark,
  ChartNoAxesCombined,
  ExternalLink,
  Filter,
  Search,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { track } from './telemetry'
import { useAuth } from './auth'
import { numeral, parameters } from './keyword-ui'
import {
  age,
  MarketLocked,
  MarketTable,
  MarketThumbnail,
  SaveProductDialog,
  shownPrice,
  WatchButton,
} from './market-ui'

import { WatchTargetButton } from './watch-ui'

const Chart = lazy(async () => ({
  default: (await import('@sellerscope/ui/charts')).SeriesChart,
}))
const labels: Record<string, string> = {
  relevance: 'Relevance',
  price: 'Price',
  sales: 'Est. monthly sales',
  revenue: 'Est. monthly revenue',
  favorites: 'Favorites',
  reviews: 'Reviews',
  newest: 'Newest',
  demand: 'Demand score',
  visibility: 'Visibility score',
  conversion: 'Est. conversion',
}
const historyOptions = [
  { key: 'price', label: 'Price history' },
  { key: 'reviews', label: 'Review velocity' },
  { key: 'sales', label: 'Est. monthly sales' },
] as const
const header = [
  'Compare',
  'Listing',
  'Shop',
  'Price',
  'Est. monthly sales',
  'Est. monthly revenue',
  'Favorites',
  'Reviews',
  'Listing age',
  'Demand score',
  'Visibility score',
  'Est. conversion',
  'Bestseller',
  'Actions',
]
const conversion = (value: number | null) =>
  value === null ? '—' : value + '%'
function CompareDialog({
  ids,
  open,
  onClose,
}: {
  ids: string[]
  open: boolean
  onClose: () => void
}) {
  const auth = useAuth()
  const comparison = useQuery({
    queryKey: ['market-compare', auth.user?.id, ids],
    queryFn: () =>
      auth.request<MarketProduct[]>(
        '/products/compare?' + parameters({ ids: ids.join(',') }),
      ),
    enabled: open && ids.length >= 2,
    retry: false,
  })
  const fields = [
    ['Shop', (row: MarketProduct) => row.shopName],
    ['Category', (row: MarketProduct) => row.categoryLabel],
    ['Price', (row: MarketProduct) => shownPrice(row.price)],
    ['Est. monthly sales', (row: MarketProduct) => numeral(row.sales)],
    ['Est. monthly revenue', (row: MarketProduct) => shownPrice(row.revenue)],
    ['Favorites', (row: MarketProduct) => numeral(row.favorites)],
    ['Reviews', (row: MarketProduct) => numeral(row.reviews)],
    ['Demand score', (row: MarketProduct) => numeral(row.demand)],
    ['Visibility score', (row: MarketProduct) => numeral(row.visibility)],
    ['Est. conversion', (row: MarketProduct) => conversion(row.conversion)],
    ['Listing age', (row: MarketProduct) => age(row.createdAt)],
  ] as const
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title="Compare products"
      description="Compare up to four selected listings side by side."
    >
      <div className="market-compare">
        {comparison.isPending && <Skeleton label="Loading comparison" />}
        {comparison.isError && (
          <Notice kind="alert">{comparison.error.message}</Notice>
        )}
        {comparison.data && (
          <div className="ss-table-wrap">
            <table className="ss-table market-compare-table">
              <thead>
                <tr>
                  <th scope="col">Metric</th>
                  {comparison.data.map((row) => (
                    <th key={row.id} scope="col">
                      <MarketThumbnail image={row.image} />
                      {row.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {fields.map(([label, read]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    {comparison.data.map((row) => (
                      <td key={row.id}>{read(row)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Dialog>
  )
}
function ProductDrawer({
  id,
  query,
  onClose,
  onSave,
}: {
  id: string | null
  query: string
  onClose: () => void
  onSave: (row: MarketProduct) => void
}) {
  const auth = useAuth()
  const [series, setSeries] =
    useState<(typeof historyOptions)[number]['key']>('price')
  const found = useQuery({
    queryKey: ['market-product', auth.user?.id, id],
    queryFn: () => auth.request<ProductDetail>('/products/' + id),
    enabled: Boolean(id),
    retry: false,
  })
  useEffect(() => setSeries('price'), [id])
  const row = found.data
  const label = historyOptions.find((item) => item.key === series)?.label ?? ''
  const history =
    row?.history.flatMap((entry) => {
      if (
        series === 'price' &&
        entry.price &&
        entry.price.currency === row?.price?.currency
      ) {
        const digits =
          new Intl.NumberFormat(undefined, {
            style: 'currency',
            currency: entry.price.currency,
          }).resolvedOptions().maximumFractionDigits ?? 2
        return [
          { period: entry.month, value: entry.price.minor / 10 ** digits },
        ]
      }
      if (series !== 'price' && entry[series] !== null)
        return [{ period: entry.month, value: entry[series] }]
      return []
    }) ?? []
  return (
    <Dialog
      drawer
      open={Boolean(id)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Listing detail"
      description={
        row?.source === 'DEMO'
          ? 'Demo marketplace listing'
          : 'Marketplace listing and history'
      }
    >
      <div className="market-drawer">
        {found.isPending && <Skeleton label="Loading listing" />}
        {found.isError && <Notice kind="alert">{found.error.message}</Notice>}
        {row && (
          <>
            <div className="market-drawer-hero">
              <MarketThumbnail image={row.image} large />
              <div>
                <h3>{row.title}</h3>
                <Link to={'/app/market-shops/' + row.shopId}>
                  {row.shopName}
                </Link>
                <p className="muted">
                  {row.categoryLabel} · {row.kind ?? 'Format unavailable'}
                </p>
                <strong>{shownPrice(row.price)}</strong>
              </div>
            </div>
            <div className="keyword-controls">
              <Button onClick={() => onSave(row)}>
                <Bookmark size={16} aria-hidden /> Save product
              </Button>
              <WatchButton id={row.shopId} name={row.shopName} />
              <WatchTargetButton kind="PRODUCT" id={row.id} name={row.title} />
              <Link
                className="ss-button ss-button--outline"
                to={'/app/optimizer?reference=' + row.id}
              >
                Optimize listing
              </Link>
              {row.url && (
                <a
                  className="ss-button ss-button--outline"
                  href={row.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open on Etsy <ExternalLink size={15} aria-hidden />
                </a>
              )}
            </div>
            <div className="market-stats">
              <div>
                Est. monthly sales<strong>{numeral(row.sales)}</strong>
              </div>
              <div>
                Est. monthly revenue<strong>{shownPrice(row.revenue)}</strong>
              </div>
              <div>
                Favorites<strong>{numeral(row.favorites)}</strong>
              </div>
            </div>
            <section>
              <h3>Listing history</h3>
              <div className="keyword-controls market-history-controls">
                {historyOptions.map((item) => (
                  <Button
                    tone={series === item.key ? 'primary' : 'outline'}
                    key={item.key}
                    aria-pressed={series === item.key}
                    onClick={() => setSeries(item.key)}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
              {history.length ? (
                <Suspense fallback={<Skeleton label="Loading chart" />}>
                  <Chart label={label} data={history} />
                </Suspense>
              ) : (
                <EmptyState title="No observations yet">
                  This series needs more marketplace history.
                </EmptyState>
              )}
            </section>
            <section>
              <h3>Listing tags</h3>
              <div className="keyword-tags">
                {row.tags.map((tag) => (
                  <span key={tag}>{tag}</span>
                ))}
              </div>
              {!row.tags.length && <p className="muted">No tags available.</p>}
            </section>
            {!!row.similar.length && (
              <section>
                <h3>Similar listings</h3>
                <ul className="market-related">
                  {row.similar.map((item) => (
                    <li key={item.id}>
                      <MarketThumbnail image={item.image} />
                      <Link
                        to={
                          '/app/products/' +
                          item.id +
                          (query ? '?' + query : '')
                        }
                      >
                        {item.title}
                      </Link>
                      <strong>{shownPrice(item.price)}</strong>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </Dialog>
  )
}

export function ProductFinder() {
  const auth = useAuth()
  const navigate = useNavigate()
  const { productId } = useParams()
  const [params, setParams] = useSearchParams()
  const query = params.toString()
  const [draft, setDraft] = useState(() => Object.fromEntries(params))
  const [advanced, setAdvanced] = useState(false)
  const [error, setError] = useState('')
  const [save, setSave] = useState<MarketProduct | null>(null)
  const [checked, setChecked] = useState<string[]>([])
  const [compare, setCompare] = useState(false)
  useEffect(
    () => setDraft(Object.fromEntries(new URLSearchParams(query))),
    [query],
  )
  const checkedQuery = productSearch.safeParse(Object.fromEntries(params))
  const filter = checkedQuery.success ? checkedQuery.data : undefined
  const options = useQuery({
    queryKey: ['market-options', auth.user?.id],
    queryFn: () => auth.request<MarketOptions>('/market/options'),
  })
  const results = useInfiniteQuery({
    queryKey: ['market-products', auth.user?.id, query],
    queryFn: async ({ pageParam }) => {
      const response = await auth.request<MarketPage<MarketProduct>>(
        '/products/search?' + parameters({ ...filter, cursor: pageParam }),
      )
      if (!pageParam) track('product_research_completed')
      return response
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
    enabled: Boolean(filter),
  })
  const rows = results.data?.pages.flatMap((page) => page.rows) ?? []
  const first = results.data?.pages[0]
  const update = (key: string, value: string) =>
    setDraft((old) => ({ ...old, [key]: value }))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const validated = productSearch.safeParse(
      Object.fromEntries(parameters(draft)),
    )
    if (!validated.success) {
      setError(validated.error.issues[0].message)
      return
    }
    setError('')
    track('search')
    setParams(parameters(validated.data))
  }
  const toggle = (id: string) =>
    setChecked((old) =>
      old.includes(id)
        ? old.filter((value) => value !== id)
        : old.length < 4
          ? [...old, id]
          : old,
    )
  const detailPath = (id: string) =>
    '/app/products/' + id + (query ? '?' + query : '')
  const close = () =>
    navigate('/app/products' + (query ? '?' + query : ''), { replace: true })
  const number = (key: string, title: string, max: number, step = '1') => (
    <label>
      {title}
      <input
        type="number"
        min="0"
        max={max}
        step={step}
        value={draft[key] ?? ''}
        onChange={(event) => update(key, event.target.value)}
      />
    </label>
  )
  return (
    <div className="keyword-workspace market-workspace">
      <div className="keyword-page-heading">
        <div>
          <p className="eyebrow">Research</p>
          <h1>Product Finder</h1>
          <p className="muted">
            Compare listings and find products worth researching.
          </p>
        </div>
        <div className="keyword-controls">
          <Link
            to="/app/products/opportunities"
            className="ss-button ss-button--outline"
          >
            <ChartNoAxesCombined size={16} aria-hidden /> What should I sell
            next?
          </Link>
          <Link
            to="/app/market-library"
            className="ss-button ss-button--outline"
          >
            Research library
          </Link>
        </div>
      </div>
      <form className="keyword-search-card" onSubmit={submit}>
        <div className="market-search-row">
          <label>
            Product keyword
            <input
              value={draft.q ?? ''}
              placeholder="e.g. ceramic mug"
              maxLength={100}
              onChange={(event) => update('q', event.target.value)}
            />
          </label>
          <label>
            Category
            <select
              value={draft.category ?? 'all'}
              onChange={(event) => update('category', event.target.value)}
            >
              <option value="all">All categories</option>
              {options.data?.categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Format
            <select
              value={draft.kind ?? 'all'}
              onChange={(event) => update('kind', event.target.value)}
            >
              <option value="all">Any format</option>
              <option value="physical">Physical</option>
              <option value="digital">Digital</option>
            </select>
          </label>
          <Button type="submit">
            <Search size={16} aria-hidden /> Search products
          </Button>
        </div>
        <div className="keyword-controls">
          <Button
            tone="quiet"
            type="button"
            aria-expanded={advanced}
            onClick={() => setAdvanced(!advanced)}
          >
            <Filter size={15} aria-hidden /> Filters
          </Button>
          {options.data?.source === 'DEMO' && (
            <span className="keyword-source">Demo data</span>
          )}
          {options.data?.source === 'ETSY' && (
            <span className="keyword-source">Etsy Open API</span>
          )}
        </div>
        {advanced && (
          <div className="keyword-filter-grid">
            {number('minPrice', 'Min. price (USD)', 100000, '.01')}
            {number('maxPrice', 'Max. price (USD)', 100000, '.01')}
            {number('minShopAge', 'Min. shop age (months)', 240)}
            {number('minSales', 'Min. est. monthly sales', 1000000)}
            {number('maxCompetition', 'Max. competition', 100)}
            <Button tone="outline" type="submit">
              Apply filters
            </Button>
          </div>
        )}
        {(error || !checkedQuery.success) && (
          <Notice kind="alert">
            {error || 'These search filters are invalid.'}
          </Notice>
        )}
      </form>
      {results.isPending && filter && <Skeleton label="Loading products" />}
      {results.isError && <Notice kind="alert">{results.error.message}</Notice>}
      {first && (
        <section className="keyword-results">
          <div className="keyword-table-heading">
            <div>
              <h2>Product results</h2>
              <p className="muted">
                {options.data?.demo
                  ? options.data.demo.products.toLocaleString() +
                    ' listings in the demo catalog'
                  : 'Observed listings and available metrics'}
              </p>
            </div>
            <div className="keyword-controls market-sort">
              <label>
                Sort by{' '}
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
                  {Object.entries(labels).map(([id, caption]) => (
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
              <Button
                disabled={checked.length < 2}
                onClick={() => setCompare(true)}
              >
                Compare ({checked.length}/4)
              </Button>
              {!!checked.length && (
                <Button tone="quiet" onClick={() => setChecked([])}>
                  Clear selection
                </Button>
              )}
            </div>
          </div>
          {rows.length ? (
            <MarketTable
              key={query}
              label="Product search results"
              headers={header}
              rows={rows}
              render={(row) => [
                <input
                  type="checkbox"
                  aria-label={'Compare ' + row.title}
                  checked={checked.includes(row.id)}
                  disabled={checked.length >= 4 && !checked.includes(row.id)}
                  onChange={() => toggle(row.id)}
                />,
                <div className="market-product-cell">
                  <MarketThumbnail image={row.image} />
                  <div>
                    <Link to={detailPath(row.id)}>{row.title}</Link>
                    <small>
                      {row.categoryLabel} · {row.kind ?? 'Unknown format'}
                    </small>
                  </div>
                </div>,
                <Link to={'/app/market-shops/' + row.shopId}>
                  {row.shopName}
                </Link>,
                shownPrice(row.price),
                numeral(row.sales),
                shownPrice(row.revenue),
                numeral(row.favorites),
                numeral(row.reviews),
                age(row.createdAt),
                numeral(row.demand),
                numeral(row.visibility),
                conversion(row.conversion),
                row.bestseller === null ? (
                  '—'
                ) : row.bestseller ? (
                  <span className="keyword-source">Est. bestseller</span>
                ) : (
                  '—'
                ),
                <div className="market-row-actions">
                  <Button
                    tone="quiet"
                    aria-label={'Save ' + row.title}
                    onClick={() => setSave(row)}
                  >
                    <Bookmark size={16} aria-hidden /> Save
                  </Button>
                  <WatchButton id={row.shopId} name={row.shopName} />
                  <WatchTargetButton
                    kind="PRODUCT"
                    id={row.id}
                    name={row.title}
                  />
                </div>,
              ]}
            />
          ) : (
            <EmptyState title="No matching products">
              Adjust the filters or try a broader keyword.
            </EmptyState>
          )}
          <MarketLocked count={first.locked} />
          {results.hasNextPage && (
            <Button
              tone="outline"
              className="keyword-more"
              disabled={results.isFetchingNextPage}
              onClick={() => void results.fetchNextPage()}
            >
              Load more products
            </Button>
          )}
        </section>
      )}
      <ProductDrawer
        id={productId ?? null}
        query={query}
        onClose={close}
        onSave={setSave}
      />
      <SaveProductDialog product={save} onClose={() => setSave(null)} />
      {compare && (
        <CompareDialog
          ids={checked}
          open={compare}
          onClose={() => setCompare(false)}
        />
      )}
    </div>
  )
}
