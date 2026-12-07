import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query'
import { watchTypes } from '@sellerscope/shared'
import type {
  WatchFeed,
  WatchItem,
  WatchTrend,
  WatchType,
} from '@sellerscope/shared'
import { Button, EmptyState, Notice, Select, Skeleton } from '@sellerscope/ui'
import { SeriesChart } from '@sellerscope/ui/charts'
import { Bell, Clock3 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from './auth'
import { parameters } from './keyword-ui'
import { useWatch } from './watch-ui'

const types: Record<WatchType, string> = {
  NEW_LISTING: 'New listing',
  PRICE_CHANGE: 'Price change',
  SALES_DELTA: 'Sales change',
  TAG_CHANGE: 'Tags changed',
  DEMAND_CHANGE: 'Demand change',
}
const targets = { SHOP: 'Shop', PRODUCT: 'Listing', KEYWORD: 'Keyword' }
const dateLabel = (value: string) =>
  new Date(value).toLocaleDateString(undefined, {
    dateStyle: 'medium',
    timeZone: 'UTC',
  })
const targetUrl = (item: WatchItem) =>
  '/app/' +
  { SHOP: 'market-shops', PRODUCT: 'products', KEYWORD: 'keywords' }[
    item.kind
  ] +
  '/' +
  item.targetId

function WatchTrends({ item }: { item: WatchItem }) {
  const auth = useAuth()
  const trend = useQuery({
    queryKey: ['watch-trend', auth.user?.id, item.id],
    queryFn: () =>
      auth.request<WatchTrend[]>('/watch/items/' + item.id + '/trend'),
    retry: false,
  })
  const sales =
    trend.data?.flatMap((point) =>
      point.sales === null
        ? []
        : [{ period: point.observedOn.slice(0, 10), value: point.sales }],
    ) ?? []
  const demand =
    trend.data?.flatMap((point) =>
      point.demand === null
        ? []
        : [{ period: point.observedOn.slice(0, 10), value: point.demand }],
    ) ?? []
  const currencies = [
    ...new Set(
      trend.data?.flatMap(({ price }) => (price ? [price.currency] : [])) ?? [],
    ),
  ]
  return (
    <section className="keyword-panel phase5-panel" aria-label="Watch trends">
      <div>
        <h2>Watch trends</h2>
        <p className="muted">{item.name} · up to 30 days</p>
      </div>
      {trend.isPending && <Skeleton label="Loading watch trends" />}
      {trend.isError && <Notice kind="alert">{trend.error.message}</Notice>}
      {trend.data && !sales.length && !demand.length && !currencies.length && (
        <p className="muted">
          Trend data will appear after observations are available.
        </p>
      )}
      {!!sales.length && (
        <SeriesChart
          label={
            item.kind === 'SHOP'
              ? 'Shop sales total'
              : 'Estimated listing sales'
          }
          data={sales}
        />
      )}
      {!!demand.length && <SeriesChart label="Demand score" data={demand} />}
      {currencies.map((currency) => (
        <SeriesChart
          key={currency}
          label={'Listing price (' + currency + ')'}
          data={
            trend.data?.flatMap(({ price, observedOn }) =>
              price?.currency === currency
                ? [
                    {
                      period: observedOn.slice(0, 10),
                      value:
                        price.minor /
                        10 **
                          (new Intl.NumberFormat('en', {
                            style: 'currency',
                            currency,
                          }).resolvedOptions().maximumFractionDigits ?? 2),
                    },
                  ]
                : [],
            ) ?? []
          }
        />
      ))}
    </section>
  )
}

export function CompetitorWatch() {
  const auth = useAuth()
  const { items, update } = useWatch()
  const [watchId, setWatchId] = useState('')
  const [type, setType] = useState('')
  const [chart, setChart] = useState('')
  const activeFilter = items.data?.some(({ id }) => id === watchId)
    ? watchId
    : ''
  const feed = useInfiniteQuery({
    queryKey: ['watch-feed', auth.user?.id, activeFilter, type],
    initialPageParam: '',
    queryFn: ({ pageParam }) =>
      auth.request<WatchFeed>(
        '/watch/feed?' +
          parameters({
            ...(activeFilter && { watchId: activeFilter }),
            ...(type && { type }),
            ...(pageParam && { cursor: pageParam }),
          }),
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: 60_000,
  })
  const change = useMutation({
    mutationFn: ({
      path,
      method,
      body,
    }: {
      path: string
      method: string
      body?: unknown
    }) => update(path, { method, body }),
  })
  const overview = feed.data?.pages[0]
  const events = feed.data?.pages.flatMap((page) => page.events) ?? []
  const selectedChart = overview?.trendAllowed
    ? items.data?.find(({ id }) => id === chart)
    : undefined
  return (
    <div className="keyword-workspace">
      <header className="keyword-page-heading">
        <div>
          <h1>Competitor Watch</h1>
          <p className="muted">
            Follow listings, shops, and keywords and see what changes after each
            daily check.
          </p>
        </div>
        {overview?.demoAdvance && (
          <Button
            tone="outline"
            disabled={change.isPending || !items.data?.length}
            onClick={() =>
              change.mutate({ path: '/watch/demo/advance', method: 'POST' })
            }
          >
            <Clock3 size={16} aria-hidden /> Advance demo day
          </Button>
        )}
      </header>
      {change.isError && <Notice kind="alert">{change.error.message}</Notice>}
      <div className="phase5-watch-layout">
        <section
          className="keyword-panel phase5-panel"
          aria-label="Watched items"
        >
          <div>
            <h2>Watched items</h2>
            <p className="muted">
              Choose in-app alerts and email digests for each item.
            </p>
          </div>
          {items.isPending && <Skeleton label="Loading watched items" />}
          {items.isError && <Notice kind="alert">{items.error.message}</Notice>}
          {items.data?.length === 0 && (
            <EmptyState title="Nothing watched yet">
              Use Watch on a listing, shop, or keyword detail.
            </EmptyState>
          )}
          <ul className="phase5-list phase5-watch-items">
            {items.data?.map((item) => (
              <li key={item.id}>
                <div>
                  <Link className="phase5-wrap" to={targetUrl(item)}>
                    <strong>{item.name}</strong>
                  </Link>
                  <p className="muted">
                    {targets[item.kind]} ·{' '}
                    {item.lastObservedOn
                      ? 'Checked ' + dateLabel(item.lastObservedOn)
                      : 'Awaiting first check'}
                  </p>
                </div>
                <div
                  className="phase5-watch-settings"
                  aria-label={'Notifications for ' + item.name}
                >
                  {(
                    [
                      ['inApp', 'In-app'],
                      ['email', 'Email digest'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key}>
                      <input
                        type="checkbox"
                        checked={item[key]}
                        disabled={change.isPending}
                        onChange={(event) =>
                          change.mutate({
                            path: '/watch/items/' + item.id,
                            method: 'PATCH',
                            body: {
                              inApp: item.inApp,
                              email: item.email,
                              [key]: event.target.checked,
                            },
                          })
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
                <div className="keyword-controls">
                  {overview?.trendAllowed && (
                    <Button
                      tone="outline"
                      aria-pressed={chart === item.id}
                      onClick={() => setChart(chart === item.id ? '' : item.id)}
                    >
                      Trend
                    </Button>
                  )}
                  <Button
                    tone="quiet"
                    disabled={change.isPending}
                    aria-label={'Unwatch ' + item.name}
                    onClick={() =>
                      change.mutate({
                        path: '/watch/items/' + item.id,
                        method: 'DELETE',
                      })
                    }
                  >
                    Unwatch
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <div className="keyword-controls">
            <Link to="/app/products">Find listings</Link>
            <Link to="/app/market-shops">Find shops</Link>
            <Link to="/app/keywords">Find keywords</Link>
          </div>
        </section>
        <section
          className="keyword-panel phase5-panel"
          aria-label="Change feed"
        >
          <div className="keyword-page-heading">
            <div>
              <h2>Change feed</h2>
              {overview && (
                <p className="muted">
                  {overview.days === 1
                    ? 'Today'
                    : 'Last ' + overview.days + ' days'}{' '}
                  · {dateLabel(overview.asOf)} UTC ·{' '}
                  {overview.source === 'DEMO' ? 'Demo data' : 'Etsy Open API'}
                </p>
              )}
            </div>
            {overview && (
              <Button
                tone="outline"
                disabled={change.isPending || !overview.unread}
                onClick={() =>
                  change.mutate({ path: '/watch/alerts/read', method: 'POST' })
                }
              >
                <Bell size={16} aria-hidden />{' '}
                {overview.unread
                  ? 'Mark ' + overview.unread + ' alerts read'
                  : 'No unread alerts'}
              </Button>
            )}
          </div>
          <div className="phase5-filters">
            <Select
              id="watch-filter-item"
              label="Watched item"
              value={activeFilter}
              onChange={(event) => setWatchId(event.target.value)}
            >
              <option value="">All watched items</option>
              {items.data?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
            <Select
              id="watch-filter-type"
              label="Change type"
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              <option value="">All changes</option>
              {watchTypes.map((value) => (
                <option key={value} value={value}>
                  {types[value]}
                </option>
              ))}
            </Select>
          </div>
          {overview && (
            <section className="phase5-summary">
              <h3>
                {overview.days === 1 ? 'Today’s summary' : 'Weekly summary'}
              </h3>
              {overview.summary.length ? (
                <ul>
                  {overview.summary.map(({ type, count }) => (
                    <li key={type}>
                      {types[type]} <strong>{count}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No changes in this period.</p>
              )}
            </section>
          )}
          {feed.isPending && <Skeleton label="Loading change feed" />}
          {feed.isError && <Notice kind="alert">{feed.error.message}</Notice>}
          {overview && !events.length && (
            <EmptyState title="No matching changes">
              Changes will appear once two observations can be compared.
            </EmptyState>
          )}
          {!!events.length && (
            <ul className="phase5-list phase5-events">
              {events.map((event) => (
                <li key={event.id}>
                  <div>
                    <p className="muted">
                      {types[event.type]} · {dateLabel(event.observedOn)}
                      {event.notified && !event.readAt ? ' · New alert' : ''}
                    </p>
                    <strong>{event.title}</strong>
                    <p className="phase5-wrap">
                      {event.before ? event.before + ' → ' : ''}
                      {event.after}
                    </p>
                    {items.data &&
                      items.data.find(({ id }) => id === event.watchId)
                        ?.name !== event.title && (
                        <p className="muted">
                          {
                            items.data.find(({ id }) => id === event.watchId)
                              ?.name
                          }
                        </p>
                      )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {feed.hasNextPage && (
            <Button
              tone="outline"
              disabled={feed.isFetchingNextPage}
              onClick={() => void feed.fetchNextPage()}
            >
              Load more changes
            </Button>
          )}
        </section>
      </div>
      {selectedChart && <WatchTrends item={selectedChart} />}
      {overview && !overview.trendAllowed && (
        <p className="muted">Trend charts are available on Growth and Pro.</p>
      )}
    </div>
  )
}
