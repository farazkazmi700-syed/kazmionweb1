import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Button, Dialog, EmptyState, Notice, Skeleton } from '@sellerscope/ui'
import {
  keywordCountries,
  keywordLanguages,
  keywordSearch,
  keywordTrends,
} from '@sellerscope/shared'
import type {
  KeywordOptions,
  KeywordResults,
  KeywordRow,
  KeywordSearch,
  TrendPoint,
} from '@sellerscope/shared'
import {
  Bookmark,
  Download,
  FolderOpen,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { track } from './telemetry'
import { useAuth } from './auth'
import { WatchTargetButton } from './watch-ui'
import { numeral, parameters, price, useKeywordLibrary } from './keyword-ui'

type Draft = Record<string, string>
const defaults: Draft = {
  q: '',
  country: 'US',
  language: 'en',
  category: 'all',
  sort: 'relevance',
  order: 'desc',
}
const labelTrend = (trend: string | null) =>
  trend ? trend[0].toUpperCase() + trend.slice(1) : '—'
const columns = [
  { key: 'volume', label: 'Est. searches' },
  { key: 'history', label: '12-month trend' },
  { key: 'competition', label: 'Competition' },
  { key: 'price', label: 'Avg. price' },
  { key: 'favorites', label: 'Avg. favorites' },
  { key: 'clicks', label: 'Est. clicks' },
  { key: 'score', label: 'Niche score' },
] as const
type Column = (typeof columns)[number]['key']
const defaultsColumns = columns.map((column) => column.key)
function draftFrom(p: URLSearchParams): Draft {
  return { ...defaults, ...Object.fromEntries(p) }
}

function Sparkline({ history }: { history: TrendPoint[] }) {
  const points = history.map((point) => point.searches ?? point.demand)
  const known = points.filter((value): value is number => value !== null)
  if (!known.length) return <span className="muted">—</span>
  const max = Math.max(1, ...known)
  return (
    <span
      className="keyword-sparkline"
      aria-label={'Trend values: ' + points.map(numeral).join(', ')}
      role="img"
    >
      {points.map((point, index) => (
        <i
          key={history[index].month}
          className={point === null ? 'missing' : ''}
          style={{
            height:
              point === null
                ? '2px'
                : Math.max(3, Math.round((point / max) * 25)) + 'px',
          }}
        />
      ))}
    </span>
  )
}
function cell(row: KeywordRow, column: Column): ReactNode {
  switch (column) {
    case 'volume':
      return numeral(row.monthlySearches)
    case 'history':
      return (
        <span className="keyword-trend">
          <Sparkline history={row.history} />
          <small>{labelTrend(row.trend)}</small>
        </span>
      )
    case 'competition':
      return (
        <span>
          {numeral(row.competition)}{' '}
          <small>
            {row.results !== null ? numeral(row.results) + ' listings' : ''}
          </small>
        </span>
      )
    case 'price':
      return row.averagePrice
        ? price(row.averagePrice.minor, row.averagePrice.currency)
        : '—'
    case 'favorites':
      return numeral(row.averageFavorites)
    case 'clicks':
      return numeral(row.clicks)
    case 'score':
      return row.score === null ? (
        '—'
      ) : (
        <span className="keyword-score">{row.score}</span>
      )
  }
}

function KeywordTable({
  rows,
  visible,
  sort,
  order,
  onSort,
  onSave,
  query,
}: {
  rows: KeywordRow[]
  visible: Column[]
  sort: string
  order: string
  onSort: (column: string) => void
  onSave: (row: KeywordRow) => void
  query: string
}) {
  const scroll = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 52,
    overscan: 5,
    getItemKey: (index) => rows[index].id,
  })
  const items = virtual.getVirtualItems()
  const before = items[0]?.start ?? 0
  const after = items.length
    ? virtual.getTotalSize() - items[items.length - 1].end
    : 0
  const fields = columns.filter((column) => visible.includes(column.key))
  return (
    <div
      ref={scroll}
      className="keyword-table-scroll"
      tabIndex={0}
      role="region"
      aria-label="Keyword results"
    >
      <table className="ss-table keyword-table" aria-rowcount={rows.length + 1}>
        <caption className="sr-only">Keyword research results</caption>
        <thead>
          <tr>
            <th scope="col">Keyword</th>
            {fields.map((column) => (
              <th
                key={column.key}
                scope="col"
                aria-sort={
                  sort === column.key
                    ? order === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : undefined
                }
              >
                {column.key === 'history' ? (
                  column.label
                ) : (
                  <button type="button" onClick={() => onSort(column.key)}>
                    {column.label}
                    {sort === column.key && (
                      <span aria-hidden>{order === 'asc' ? ' ↑' : ' ↓'}</span>
                    )}
                  </button>
                )}
              </th>
            ))}
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {before > 0 && (
            <tr aria-hidden>
              <td
                colSpan={fields.length + 2}
                style={{ height: before, padding: 0, border: 0 }}
              />
            </tr>
          )}
          {items.map((item) => {
            const row = rows[item.index]
            return (
              <tr
                key={item.key}
                data-index={item.index}
                ref={virtual.measureElement}
                aria-rowindex={item.index + 2}
              >
                <td>
                  <Link
                    to={'/app/keywords/' + row.id + (query ? '?' + query : '')}
                  >
                    {row.keyword}
                  </Link>
                </td>
                {fields.map(({ key }) => (
                  <td key={key}>{cell(row, key)}</td>
                ))}
                <td>
                  <button
                    className="keyword-icon-button"
                    type="button"
                    aria-label={'Save ' + row.keyword}
                    onClick={() => onSave(row)}
                  >
                    <Bookmark size={17} aria-hidden />
                  </button>
                  <WatchTargetButton
                    kind="KEYWORD"
                    id={row.id}
                    name={row.keyword}
                  />
                </td>
              </tr>
            )
          })}
          {after > 0 && (
            <tr aria-hidden>
              <td
                colSpan={fields.length + 2}
                style={{ height: after, padding: 0, border: 0 }}
              />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

export function KeywordFinder() {
  const auth = useAuth()
  const { query: library, mutation } = useKeywordLibrary()
  const [params, setParams] = useSearchParams()
  const serialized = params.toString()
  const [draft, setDraft] = useState<Draft>(() => draftFrom(params))
  const [hint, setHint] = useState('')
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [suggestionIndex, setSuggestionIndex] = useState(-1)
  const [filters, setFilters] = useState(false)
  const [validation, setValidation] = useState('')
  const [visible, setVisible] = useState<Column[]>(defaultsColumns)
  const [saving, setSaving] = useState<KeywordRow | null>(null)
  const [saveSearch, setSaveSearch] = useState(false)
  const [name, setName] = useState('')
  const [destination, setDestination] = useState('')
  const [feedback, setFeedback] = useState('')
  const parsed = keywordSearch.safeParse(Object.fromEntries(params))
  const filter: KeywordSearch | undefined = parsed.success
    ? parsed.data
    : undefined
  useEffect(
    () => setDraft(draftFrom(new URLSearchParams(serialized))),
    [serialized],
  )
  useEffect(() => {
    if (!suggestOpen) return
    const timer = window.setTimeout(() => setHint(draft.q.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [draft.q, suggestOpen])

  const options = useQuery({
    queryKey: ['keyword-options'],
    queryFn: () => auth.request<KeywordOptions>('/keywords/options'),
  })
  const suggestions = useQuery({
    queryKey: [
      'keyword-suggest',
      hint,
      draft.country,
      draft.language,
      draft.category,
    ],
    queryFn: () =>
      auth.request<string[]>(
        '/keywords/suggest?' +
          parameters({
            q: hint,
            country: draft.country,
            language: draft.language,
            category: draft.category,
          }),
      ),
    enabled: suggestOpen && hint.length >= 2,
  })
  const suggestionsVisible =
    suggestOpen && hint === draft.q.trim() && Boolean(suggestions.data?.length)
  const pickSuggestion = (value: string) => {
    change('q', value)
    setSuggestOpen(false)
    setSuggestionIndex(-1)
  }
  const results = useInfiniteQuery({
    queryKey: ['keyword-results', auth.user?.id, serialized],
    queryFn: async ({ pageParam }) => {
      const response = await auth.request<KeywordResults>(
        '/keywords/search?' + parameters({ ...filter, cursor: pageParam }),
      )
      if (!pageParam) track('keyword_research_completed')
      return response
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: Boolean(filter),
    retry: false,
  })
  const download = useMutation({
    mutationFn: () =>
      auth.request<string>('/keywords/export?' + parameters(filter ?? {}), {
        responseType: 'text',
      }),
    onSuccess: (csv) => {
      track('report_exported')
      const url = URL.createObjectURL(
        new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      )
      const link = document.createElement('a')
      link.href = url
      link.download = 'sellerscope-keywords.csv'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    },
  })
  const rows = results.data?.pages.flatMap((page) => page.rows) ?? []
  const page = results.data?.pages[0]
  const top = rows[0]
  const change = (key: string, value: string) =>
    setDraft((old) => ({ ...old, [key]: value }))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setFeedback('')
    setSuggestOpen(false)
    const filtered = Object.fromEntries(
      Object.entries(draft).filter(
        ([key, value]) => value !== '' && key !== 'cursor',
      ),
    )
    const checked = keywordSearch.safeParse(filtered)
    if (!checked.success) {
      setValidation(checked.error.issues[0].message)
      return
    }
    setValidation('')
    track('search')
    setParams(parameters(checked.data))
  }
  const sort = (column: string) => {
    if (!filter) return
    setParams(
      parameters({
        ...filter,
        sort: column,
        order:
          filter.sort === column && filter.order === 'desc' ? 'asc' : 'desc',
        cursor: undefined,
      }),
    )
  }
  const numberFilter = (key: string, label: string, max: number) => (
    <label>
      {label}
      <input
        type="number"
        min={0}
        max={max}
        value={draft[key] ?? ''}
        onChange={(e) => change(key, e.target.value)}
      />
    </label>
  )
  return (
    <div className="keyword-workspace">
      <div className="keyword-page-heading">
        <div>
          <p className="eyebrow">Research</p>
          <h1>Keyword Finder</h1>
          <p className="muted">
            Find relevant terms and compare demand, competition, and trends.
          </p>
        </div>
        <Link
          className="ss-button ss-button--outline"
          to="/app/keywords/library"
        >
          <FolderOpen size={17} aria-hidden /> Keyword library
        </Link>
      </div>
      <form className="keyword-search-card" onSubmit={submit}>
        <div className="keyword-search-row">
          <div className="keyword-query">
            <label htmlFor="keyword-query">Keyword</label>
            <span className="keyword-query-field">
              <Search size={18} aria-hidden />
              <input
                id="keyword-query"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={suggestionsVisible}
                aria-controls={
                  suggestionsVisible ? 'keyword-suggestions' : undefined
                }
                aria-activedescendant={
                  suggestionsVisible && suggestionIndex >= 0
                    ? 'keyword-suggestion-' + suggestionIndex
                    : undefined
                }
                value={draft.q}
                placeholder="e.g. botanical stationery"
                maxLength={120}
                onChange={(event) => {
                  change('q', event.target.value)
                  setSuggestOpen(true)
                  setSuggestionIndex(-1)
                }}
                onFocus={() => setSuggestOpen(true)}
                onBlur={() => {
                  setSuggestOpen(false)
                  setSuggestionIndex(-1)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    setSuggestOpen(false)
                    setSuggestionIndex(-1)
                    return
                  }
                  const choices = suggestionsVisible
                    ? (suggestions.data ?? [])
                    : []
                  if (!choices.length) return
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault()
                    const step = event.key === 'ArrowDown' ? 1 : -1
                    setSuggestionIndex((index) =>
                      index < 0
                        ? step === 1
                          ? 0
                          : choices.length - 1
                        : (index + step + choices.length) % choices.length,
                    )
                  } else if (
                    event.key === 'Enter' &&
                    choices[suggestionIndex]
                  ) {
                    event.preventDefault()
                    pickSuggestion(choices[suggestionIndex])
                  }
                }}
              />
            </span>
            {suggestionsVisible && (
              <div
                className="keyword-suggestions"
                id="keyword-suggestions"
                role="listbox"
                aria-label="Suggested keywords"
              >
                {suggestions.data?.map((value, index) => (
                  <div
                    key={value}
                    id={'keyword-suggestion-' + index}
                    role="option"
                    aria-selected={suggestionIndex === index}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pickSuggestion(value)}
                  >
                    {value}
                  </div>
                ))}
              </div>
            )}
          </div>
          <label>
            Country
            <select
              value={draft.country}
              onChange={(e) => change('country', e.target.value)}
            >
              {Object.entries(keywordCountries).map(([id, value]) => (
                <option key={id} value={id}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            Language
            <select
              value={draft.language}
              onChange={(e) => change('language', e.target.value)}
            >
              {Object.entries(keywordLanguages).map(([id, value]) => (
                <option key={id} value={id}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            Category
            <select
              value={draft.category}
              onChange={(e) => change('category', e.target.value)}
            >
              <option value="all">All categories</option>
              {options.data?.categories.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit">
            <Search size={16} aria-hidden /> Search
          </Button>
        </div>
        <div className="keyword-controls">
          <Button
            tone="quiet"
            type="button"
            aria-expanded={filters}
            onClick={() => setFilters(!filters)}
          >
            <SlidersHorizontal size={16} aria-hidden /> Filters
          </Button>
          {options.data?.source === 'DEMO' && (
            <span className="keyword-source">Demo data</span>
          )}
          {options.data?.source === 'ETSY' && (
            <span className="keyword-source">Etsy Open API</span>
          )}
        </div>
        {filters && (
          <div className="keyword-filter-grid">
            {numberFilter('minVolume', 'Min. est. searches', 10_000_000)}
            {numberFilter('maxCompetition', 'Max. competition', 100)}
            {numberFilter('minScore', 'Min. niche score', 100)}
            {numberFilter('maxScore', 'Max. niche score', 100)}
            <label>
              Trend
              <select
                value={draft.trend ?? ''}
                onChange={(e) => change('trend', e.target.value)}
              >
                <option value="">All trends</option>
                {keywordTrends.map((trend) => (
                  <option key={trend} value={trend}>
                    {labelTrend(trend)}
                  </option>
                ))}
              </select>
            </label>
            <Button tone="outline" type="submit">
              Apply filters
            </Button>
          </div>
        )}
        {validation && <Notice kind="alert">{validation}</Notice>}
      </form>
      {filter && results.isPending && <Skeleton label="Searching keywords" />}
      {results.isError && <Notice kind="alert">{results.error.message}</Notice>}
      {download.isError && (
        <Notice kind="alert">{download.error.message}</Notice>
      )}
      {feedback && <Notice>{feedback}</Notice>}
      {top && (
        <div className="keyword-summary">
          <div>
            <span>Est. monthly searches</span>
            <strong>{numeral(top.monthlySearches)}</strong>
            <small>{top.keyword}</small>
          </div>
          <div>
            <span>Competition score</span>
            <strong>{numeral(top.competition)}</strong>
            <small>{numeral(top.results)} observed matches</small>
          </div>
          <div>
            <span>Niche score</span>
            <strong>{numeral(top.score)}</strong>
            <small>Out of 100</small>
          </div>
        </div>
      )}
      {page && (
        <section className="keyword-results">
          <div className="keyword-table-heading">
            <div>
              <h2>Keyword results</h2>
              <p className="muted">
                Estimates use listing signals and available history.
              </p>
            </div>
            <div className="keyword-controls">
              <details className="keyword-columns">
                <summary>Columns</summary>
                <div>
                  {columns.map(({ key, label }) => (
                    <label key={key}>
                      <input
                        type="checkbox"
                        checked={visible.includes(key)}
                        onChange={() =>
                          setVisible((old) =>
                            old.includes(key)
                              ? old.filter((item) => item !== key)
                              : [...old, key],
                          )
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </details>
              <Button
                tone="outline"
                onClick={() => {
                  setName(filter?.q ?? '')
                  mutation.reset()
                  setSaveSearch(true)
                }}
              >
                <Bookmark size={16} aria-hidden /> Save search
              </Button>
              <Button
                tone="outline"
                disabled={!page.canExport || download.isPending}
                onClick={() => download.mutate()}
                title={page.canExport ? '' : 'Growth or Pro required'}
              >
                <Download size={16} aria-hidden /> Export CSV
              </Button>
            </div>
          </div>
          {rows.length ? (
            <KeywordTable
              rows={rows}
              visible={visible}
              sort={filter?.sort ?? ''}
              order={filter?.order ?? ''}
              onSort={sort}
              onSave={(row) => {
                mutation.reset()
                setDestination(library.data?.lists[0]?.id ?? '')
                setSaving(row)
              }}
              query={serialized}
            />
          ) : (
            <EmptyState title="No keywords match">
              Try different filters or a broader keyword.
            </EmptyState>
          )}
          {page.locked > 0 && (
            <div className="keyword-locked">
              <div className="keyword-locked-preview" aria-hidden>
                {Array.from(
                  { length: Math.min(3, page.locked) },
                  (_, index) => (
                    <div key={index}>
                      <i />
                      <i />
                      <i />
                      <i />
                    </div>
                  ),
                )}
              </div>
              <p>Upgrade to view {page.locked} more related keywords.</p>
            </div>
          )}
          {results.hasNextPage && (
            <Button
              tone="outline"
              className="keyword-more"
              disabled={results.isFetchingNextPage}
              onClick={() => void results.fetchNextPage()}
            >
              Load more keywords
            </Button>
          )}
        </section>
      )}
      {!filter && (
        <section className="keyword-results keyword-empty">
          <Sparkles size={25} aria-hidden />
          <EmptyState title="Start with a keyword">
            Enter a term or try a popular example.
          </EmptyState>
          <div className="keyword-controls">
            {['botanical stationery', 'ceramic mug', 'digital planner'].map(
              (term) => (
                <Button
                  key={term}
                  tone="outline"
                  onClick={() =>
                    setParams(parameters({ ...defaults, q: term }))
                  }
                >
                  {term}
                </Button>
              ),
            )}
          </div>
        </section>
      )}
      <Dialog
        open={saving !== null}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setSaving(null)
        }}
        title="Save keyword"
        description={saving?.keyword ?? ''}
      >
        {library.data?.lists.length ? (
          <label className="keyword-dialog-label">
            Choose a list
            <select
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
            >
              <option value="">Choose a list</option>
              {library.data.lists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>
            <Link to="/app/keywords/library">
              Create a list in the keyword library
            </Link>
          </p>
        )}
        {mutation.isError && (
          <Notice kind="alert">{mutation.error.message}</Notice>
        )}
        <div className="dialog-actions">
          <Button tone="outline" onClick={() => setSaving(null)}>
            Cancel
          </Button>
          <Button
            disabled={!destination || mutation.isPending}
            onClick={() =>
              saving &&
              mutation.mutate(
                {
                  path: '/keyword-lists/' + destination + '/items',
                  options: { method: 'POST', body: { keywordId: saving.id } },
                },
                {
                  onSuccess: () => {
                    setSaving(null)
                    setFeedback('Keyword saved to your list.')
                  },
                },
              )
            }
          >
            Save keyword
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={saveSearch}
        onOpenChange={(open) => {
          if (!mutation.isPending) setSaveSearch(open)
        }}
        title="Save search"
        description="Save this keyword and its filters to run again."
      >
        <label className="keyword-dialog-label">
          Search name
          <input
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {mutation.isError && (
          <Notice kind="alert">{mutation.error.message}</Notice>
        )}
        <div className="dialog-actions">
          <Button tone="outline" onClick={() => setSaveSearch(false)}>
            Cancel
          </Button>
          <Button
            disabled={!name.trim() || mutation.isPending}
            onClick={() =>
              filter &&
              mutation.mutate(
                {
                  path: '/saved-keyword-searches',
                  options: {
                    method: 'POST',
                    body: { name, parameters: filter },
                  },
                },
                {
                  onSuccess: () => {
                    setSaveSearch(false)
                    setFeedback('Search saved to your library.')
                  },
                },
              )
            }
          >
            Save search
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
