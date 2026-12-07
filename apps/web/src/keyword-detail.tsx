import { useQuery } from '@tanstack/react-query'
import { Button, EmptyState, Notice, Skeleton } from '@sellerscope/ui'
import { SeriesChart } from '@sellerscope/ui/charts'
import type { KeywordDetails } from '@sellerscope/shared'
import { ArrowLeft, Bookmark, ExternalLink } from 'lucide-react'
import { useState } from 'react'
import {
  Link,
  useOutletContext,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import { useAuth } from './auth'
import { WatchTargetButton } from './watch-ui'
import { numeral, parameters, price, useKeywordLibrary } from './keyword-ui'

export function KeywordDetail() {
  const auth = useAuth()
  const { keywordId } = useParams()
  const [search] = useSearchParams()
  const { selected } = useOutletContext<{ selected?: { id: string } }>()
  const [selection, setSelection] = useState<{
    shopId: string
    listingId: string
  } | null>(null)
  const [checked, setChecked] = useState<{
    shopId: string
    listingId: string
  } | null>(null)
  const { query: library, mutation } = useKeywordLibrary()
  const detail = useQuery({
    queryKey: ['keyword-detail', auth.user?.id, keywordId],
    queryFn: () => auth.request<KeywordDetails>('/keywords/' + keywordId),
    retry: false,
  })
  const own = useQuery({
    queryKey: ['keyword-shop-listings', auth.user?.id, selected?.id],
    queryFn: () =>
      auth.request<{ id: string; title: string }[]>(
        '/keyword-shop-listings/' + selected?.id,
      ),
    enabled: Boolean(selected?.id),
  })
  const gap = useQuery({
    queryKey: ['keyword-gap', auth.user?.id, keywordId, checked],
    queryFn: () =>
      auth.request<{ title: string; missing: string[] }>(
        '/keywords/' + keywordId + '/gap?' + parameters(checked ?? {}),
      ),
    enabled: Boolean(checked && checked.shopId === selected?.id),
  })
  const row = detail.data
  const tracked =
    library.data?.tracked.some((entry) => entry.id === keywordId) ?? false
  const back =
    '/app/keywords' + (search.toString() ? '?' + search.toString() : '')
  const pointLabel =
    row?.monthlySearches !== null ? 'Est. monthly searches' : 'Demand score'
  const points =
    row?.history.flatMap((point) => {
      const value =
        pointLabel === 'Est. monthly searches' ? point.searches : point.demand
      return value !== null ? [{ period: point.month, value }] : []
    }) ?? []
  const max = Math.max(1, ...points.map((point) => point.value))
  return (
    <div className="keyword-workspace">
      <Link to={back} className="back-link">
        <ArrowLeft size={16} aria-hidden /> Back to Keyword Finder
      </Link>
      {detail.isPending && <Skeleton label="Loading keyword details" />}
      {detail.isError && <Notice kind="alert">{detail.error.message}</Notice>}
      {row && (
        <>
          <div className="keyword-page-heading">
            <div>
              <p className="eyebrow">Keyword detail</p>
              <h1>{row.keyword}</h1>
              <p className="muted">
                {row.source === 'DEMO' ? 'Demo data' : 'Etsy Open API'} ·{' '}
                {row.country} · {row.sampleSize} sampled listings ·{' '}
                {row.confidence} confidence
              </p>
            </div>
            <div className="keyword-controls">
              <Button
                tone={tracked ? 'outline' : 'primary'}
                disabled={mutation.isPending}
                onClick={() =>
                  mutation.mutate({
                    path: '/keywords/' + row.id + '/tracking',
                    options: { method: 'PUT', body: { enabled: !tracked } },
                  })
                }
              >
                <Bookmark size={17} aria-hidden />
                {tracked ? 'Stop tracking' : 'Track keyword'}
              </Button>
              <WatchTargetButton
                kind="KEYWORD"
                id={row.id}
                name={row.keyword}
              />
            </div>
          </div>
          {mutation.isError && (
            <Notice kind="alert">{mutation.error.message}</Notice>
          )}
          <div className="keyword-summary">
            <div>
              <span>Est. monthly searches</span>
              <strong>{numeral(row.monthlySearches)}</strong>
            </div>
            <div>
              <span>Competition score</span>
              <strong>{numeral(row.competition)}</strong>
              <small>{numeral(row.results)} matches</small>
            </div>
            <div>
              <span>Niche score</span>
              <strong>{numeral(row.score)}</strong>
              <small>Out of 100</small>
            </div>
          </div>
          <section className="keyword-results keyword-panel">
            <h2>Trend and seasonality</h2>
            {points.length ? (
              <>
                <SeriesChart label={pointLabel} data={points} />
                <div
                  className="keyword-seasonality"
                  aria-label="Seasonality by month"
                >
                  {row.history.map((point) => {
                    const value =
                      pointLabel === 'Est. monthly searches'
                        ? point.searches
                        : point.demand
                    return (
                      <div key={point.month}>
                        <span>
                          {point.month.slice(5)}/{point.month.slice(2, 4)}
                        </span>
                        <strong
                          style={{
                            backgroundColor:
                              value !== null
                                ? 'color-mix(in srgb, var(--primary) ' +
                                  Math.round(12 + (value / max) * 30) +
                                  '%, var(--surface))'
                                : undefined,
                          }}
                        >
                          {numeral(value)}
                        </strong>
                      </div>
                    )
                  })}
                </div>
              </>
            ) : (
              <EmptyState title="No complete months yet">
                Track this keyword to start collecting observations.
              </EmptyState>
            )}
          </section>
          <div className="keyword-detail-grid">
            <section className="keyword-results keyword-panel">
              <h2>Price distribution</h2>
              {!row.prices.length ? (
                <p className="muted">No listing prices available.</p>
              ) : (
                <ul className="keyword-distribution">
                  {row.prices.map((bucket) => (
                    <li key={bucket.min}>
                      <span>
                        {price(bucket.min, bucket.currency)}
                        {bucket.max === Number.MAX_SAFE_INTEGER
                          ? '+'
                          : '–' + price(bucket.max, bucket.currency)}
                      </span>
                      <meter
                        min={0}
                        max={Math.max(
                          1,
                          ...row.prices.map((item) => item.count),
                        )}
                        value={bucket.count}
                        aria-label="Listings in price range"
                      />
                      <strong>{bucket.count}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="keyword-results keyword-panel">
              <h2>Co-occurring tags</h2>
              <div className="keyword-tags">
                {row.tags.map((entry) => (
                  <span key={entry.tag}>
                    {entry.tag} <small>{entry.count}</small>
                  </span>
                ))}
              </div>
              {!row.tags.length && <p className="muted">No tags available.</p>}
            </section>
          </div>
          {row.variations.length > 0 && (
            <section className="keyword-results keyword-panel">
              <h2>Long-tail variations</h2>
              <div className="keyword-tags">
                {row.variations.map((term) => (
                  <Link
                    key={term}
                    to={
                      '/app/keywords?' +
                      parameters({
                        q: term,
                        country: row.country,
                        language: row.language,
                        category: row.category,
                      })
                    }
                  >
                    {term}
                  </Link>
                ))}
              </div>
            </section>
          )}
          <section className="keyword-results keyword-panel">
            <h2>Top sampled listings</h2>
            {!row.listings.length ? (
              <p className="muted">No matching listings were sampled.</p>
            ) : (
              <div className="ss-table-wrap">
                <table className="ss-table">
                  <thead>
                    <tr>
                      <th scope="col">Listing</th>
                      <th scope="col">Price</th>
                      <th scope="col">Favorites</th>
                    </tr>
                  </thead>
                  <tbody>
                    {row.listings.map((listing) => (
                      <tr key={listing.id}>
                        <td>
                          {listing.url ? (
                            <a
                              href={listing.url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {listing.title}{' '}
                              <ExternalLink size={13} aria-hidden />
                            </a>
                          ) : (
                            listing.title
                          )}
                        </td>
                        <td>{price(listing.priceMinor, listing.currency)}</td>
                        <td>{numeral(listing.favorites)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="keyword-results keyword-panel">
            <h2>Listing keyword gaps</h2>
            {!selected ? (
              <p className="muted">
                Select a connected shop to compare its listing titles and tags.
              </p>
            ) : (
              <div className="keyword-gap-controls">
                <label>
                  Listing
                  <select
                    value={
                      selection?.shopId === selected.id
                        ? selection.listingId
                        : ''
                    }
                    onChange={(e) =>
                      setSelection({
                        shopId: selected.id,
                        listingId: e.target.value,
                      })
                    }
                  >
                    <option value="">Choose a listing</option>
                    {own.data?.map((listing) => (
                      <option key={listing.id} value={listing.id}>
                        {listing.title}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  disabled={
                    selection?.shopId !== selected.id || !selection.listingId
                  }
                  onClick={() => setChecked(selection)}
                >
                  Check gaps
                </Button>
              </div>
            )}
            {gap.isError && <Notice kind="alert">{gap.error.message}</Notice>}
            {gap.data && checked?.shopId === selected?.id && (
              <div className="keyword-tags">
                {gap.data.missing.length ? (
                  gap.data.missing.map((term) => <span key={term}>{term}</span>)
                ) : (
                  <p>No gaps found in the available terms.</p>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
