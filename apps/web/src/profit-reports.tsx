import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  CostListing,
  ProfitOrder,
  ProfitRange,
  ProfitReport,
} from '@sellerscope/shared'
import {
  Button,
  EmptyState,
  Input,
  Notice,
  Select,
  Skeleton,
  Table,
} from '@sellerscope/ui'
import { Download, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { ApiFailure } from './api'
import { useAuth } from './auth'
import { formatCurrencyMinor as amount } from './currency'
import { parameters } from './keyword-ui'
import { PodConnections } from './pod-connections'
import { track } from './telemetry'

const today = () => new Date().toISOString().slice(0, 10)

function download(file: string, csv: string) {
  const url = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = file
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function CostEditor({
  shopId,
  currency,
}: {
  shopId: string
  currency: string
}) {
  const auth = useAuth()
  const client = useQueryClient()
  const [find, setFind] = useState('')
  const [search, setSearch] = useState('')
  const [selection, setSelection] = useState('')
  const [unitCost, setUnitCost] = useState('')
  const [effectiveOn, setEffectiveOn] = useState(today)
  const [costCurrency, setCostCurrency] = useState(currency)
  const [file, setFile] = useState<File | null>(null)
  const [message, setMessage] = useState('')
  const listings = useQuery({
    queryKey: ['profit-cost-listings', auth.user?.id, shopId, search],
    queryFn: () =>
      auth.request<CostListing[]>(
        '/profit/costs/listings?' + parameters({ shopId, q: search }),
      ),
  })
  const update = useMutation({
    mutationFn: async (action: 'single' | 'csv' | 'template') => {
      if (action === 'template') {
        download(
          'kazlytics-costs-template.csv',
          await auth.request<string>('/profit/costs/template', {
            responseType: 'text',
          }),
        )
        return 'Template downloaded.'
      }
      const query = '?' + parameters({ shopId })
      if (action === 'csv' && file) {
        const body = new FormData()
        body.append('file', file)
        const result = await auth.request<{ imported: number }>(
          '/profit/costs/upload' + query,
          { method: 'POST', body },
        )
        return result.imported + ' cost rows saved.'
      }
      await auth.request('/profit/costs/' + selection + query, {
        method: 'PUT',
        body: { unitCost, currency: costCurrency, effectiveOn },
      })
      return 'Product cost saved.'
    },
    onMutate: () => setMessage(''),
    onSuccess: async (notice, action) => {
      setMessage(notice)
      if (action !== 'template')
        await client.invalidateQueries({
          queryKey: ['profit-report', auth.user?.id, shopId],
        })
    },
  })
  const fields =
    update.error instanceof ApiFailure
      ? Object.entries(update.error.detail?.fields ?? {})
      : []
  return (
    <section
      className="keyword-panel finance-panel"
      id="profit-costs"
      aria-labelledby="cost-heading"
    >
      <header>
        <h2 id="cost-heading">Product costs</h2>
        <p className="muted">
          Set a unit cost effective on the date you choose. Enter zero for
          products with no unit cost.
        </p>
      </header>
      {update.isError && (
        <Notice kind="alert">
          {update.error.message}
          {!!fields.length && (
            <ul>
              {fields.map(([row, text]) => (
                <li key={row}>
                  {row} · {text}
                </li>
              ))}
            </ul>
          )}
        </Notice>
      )}
      {message && <Notice>{message}</Notice>}
      <div className="finance-grid">
        <section>
          <form
            className="keyword-controls"
            onSubmit={(event) => {
              event.preventDefault()
              setSearch(find)
            }}
          >
            <Input
              id="profit-find"
              label="Find a listing"
              value={find}
              onChange={(event) => setFind(event.target.value)}
              maxLength={100}
            />
            <Button type="submit" tone="outline">
              Search listings
            </Button>
          </form>
          {listings.isError && (
            <Notice kind="alert">{listings.error.message}</Notice>
          )}
          <form
            className="finance-cost-form"
            onSubmit={(event) => {
              event.preventDefault()
              update.mutate('single')
            }}
          >
            <Select
              id="cost-listing"
              label="Listing"
              required
              value={selection}
              onChange={(event) => setSelection(event.target.value)}
            >
              <option value="">
                {listings.isPending ? 'Loading listings…' : 'Choose a listing'}
              </option>
              {listings.data?.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.title}
                </option>
              ))}
            </Select>
            {selection && (
              <p className="muted finance-wrap">
                Listing ID <code>{selection}</code>
              </p>
            )}
            <div className="finance-inputs">
              <Input
                id="cost-value"
                label="Unit cost"
                inputMode="decimal"
                required
                pattern="[0-9]+(\.[0-9]{1,3})?"
                maxLength={13}
                placeholder="0.00"
                value={unitCost}
                onChange={(event) => setUnitCost(event.target.value)}
              />
              <Input
                id="cost-currency"
                label="Currency"
                required
                pattern="[A-Z]{3}"
                maxLength={3}
                value={costCurrency}
                onChange={(event) =>
                  setCostCurrency(event.target.value.toUpperCase())
                }
              />
              <Input
                id="cost-date"
                label="Effective from"
                type="date"
                required
                value={effectiveOn}
                onChange={(event) => setEffectiveOn(event.target.value)}
              />
            </div>
            <Button type="submit" disabled={!selection || update.isPending}>
              Save cost
            </Button>
          </form>
        </section>
        <section className="finance-cost-form">
          <h3>Import cost CSV</h3>
          <p className="muted">
            Use listing IDs from the selected shop and one row for each listing
            and effective date. The upload saves every row only after validation
            passes.
          </p>
          <Button
            tone="outline"
            disabled={update.isPending}
            onClick={() => update.mutate('template')}
          >
            <Download size={16} aria-hidden /> Download template
          </Button>
          <form
            className="finance-cost-form"
            onSubmit={(event) => {
              event.preventDefault()
              update.mutate('csv')
            }}
          >
            <Input
              id="cost-csv"
              label="Choose cost CSV"
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <Button type="submit" disabled={!file || update.isPending}>
              Import costs
            </Button>
          </form>
        </section>
      </div>
    </section>
  )
}

function CostChart({ report }: { report: ProfitReport }) {
  const { totals, currency } = report
  const steps = [
    ['Revenue', totals.revenue],
    ['Etsy fees', totals.fees],
    ['Advertising', totals.ads],
    ['Shipping', totals.shipping],
    ['Product costs', totals.cogs],
  ] as const
  let balance = 0
  const points = steps.map(([label, raw], index) => {
    const start = balance
    balance += Number(raw) * (index === 0 ? 1 : -1)
    return { label, raw, start, end: balance }
  })
  const low = Math.min(0, ...points.map(({ end }) => end))
  const high = Math.max(0, ...points.map(({ end }) => end))
  const span = high - low || 1
  return (
    <section
      className="keyword-panel finance-panel"
      aria-labelledby="cost-chart-title"
    >
      <header>
        <h2 id="cost-chart-title">Where your money went</h2>
        <p className="muted">
          Revenue minus Etsy fees, ads, shipping, and product costs.
        </p>
      </header>
      <ul className="finance-chart">
        {points.map(({ label, raw, start, end }, index) => (
          <li key={label}>
            <span>{label}</span>
            <div className="finance-track" aria-hidden="true">
              <i
                className={index === 0 ? 'income' : 'expense'}
                style={{
                  insetInlineStart:
                    ((Math.min(start, end) - low) / span) * 100 + '%',
                  width: (Math.abs(end - start) / span) * 100 + '%',
                }}
              />
            </div>
            <strong>{amount(raw, currency)}</strong>
          </li>
        ))}
      </ul>
      <p>
        Balance after known costs{' '}
        <strong>{amount(totals.knownBalance, currency)}</strong>
      </p>
    </section>
  )
}

type OrderPage = { orders: ProfitOrder[]; nextOrderCursor: string | null }

function ReportTables({
  report,
  range,
}: {
  report: ProfitReport
  range: ProfitRange
}) {
  const auth = useAuth()
  const [additional, setAdditional] = useState<OrderPage>()
  const current = additional ?? report
  const money = (value: string | null) => amount(value, report.currency)
  const append = useMutation({
    mutationFn: (cursor: string) =>
      auth.request<OrderPage>(
        '/profit/orders?' + parameters({ ...range, cursor }),
      ),
    onSuccess: (page) =>
      setAdditional({
        orders: [...current.orders, ...page.orders],
        nextOrderCursor: page.nextOrderCursor,
      }),
  })
  const exp = useMutation({
    mutationFn: () =>
      auth.request<string>('/profit/export?' + parameters(range), {
        responseType: 'text',
      }),
    onSuccess: (csv) => {
      download('kazlytics-orders.csv', csv)
      track('report_exported')
    },
  })
  const [productSearch, setProductSearch] = useState('')
  const [productPage, setProductPage] = useState(0)
  const matched = report.products.filter(({ title }) =>
    title.toLowerCase().includes(productSearch.toLowerCase().trim()),
  )
  const visible = matched.slice(productPage * 50, (productPage + 1) * 50)
  const losses = report.products
    .filter(({ profit }) => profit !== null && BigInt(profit) < 0n)
    .slice(-5)
    .reverse()
  const top = report.products
    .filter(({ profit }) => profit !== null && BigInt(profit) > 0n)
    .slice(0, 5)
  const ads = report.products.filter(({ ads }) => ads !== '0')
  return (
    <>
      <section
        className="keyword-panel finance-panel"
        aria-labelledby="product-profit-title"
      >
        <h2 id="product-profit-title">Product profit</h2>
        <div className="finance-grid">
          <div>
            <h3>Most profitable</h3>
            {top.length ? (
              <ul>
                {top.map((row) => (
                  <li key={row.reference ?? 'unlinked'}>
                    {row.title} · {money(row.profit)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                No profitable products with complete costs.
              </p>
            )}
          </div>
          <div>
            <h3>Loss-making products</h3>
            {losses.length ? (
              <ul>
                {losses.map((row) => (
                  <li key={row.reference ?? 'unlinked'}>
                    {row.title} · {money(row.profit)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No losses with complete costs.</p>
            )}
          </div>
        </div>
        {!!report.products.length && (
          <Input
            id="profit-filter-listings"
            label="Filter profit listings"
            value={productSearch}
            onChange={(event) => {
              setProductSearch(event.target.value)
              setProductPage(0)
            }}
          />
        )}
        {visible.length > 0 && (
          <div
            className="finance-table"
            tabIndex={0}
            role="region"
            aria-label="Product profit table"
          >
            <Table
              caption="Profit by listing"
              columns={['Listing', 'Units', 'Revenue', 'Known costs', 'Profit']}
              rows={visible.map((row) => ({
                key: row.reference ?? 'unlinked',
                cells: [
                  row.title,
                  row.units,
                  money(row.revenue),
                  money(row.totalCosts),
                  money(row.profit),
                ],
              }))}
            />
          </div>
        )}
        {matched.length > 50 && (
          <div className="keyword-controls">
            <Button
              tone="outline"
              onClick={() => setProductPage(productPage - 1)}
              disabled={productPage === 0}
            >
              Previous listings
            </Button>
            <span>
              {productPage * 50 + 1}–{productPage * 50 + visible.length} of{' '}
              {matched.length}
            </span>
            <Button
              tone="outline"
              onClick={() => setProductPage(productPage + 1)}
              disabled={(productPage + 1) * 50 >= matched.length}
            >
              Next listings
            </Button>
          </div>
        )}
      </section>
      <section
        className="keyword-panel finance-panel"
        aria-labelledby="order-profit-title"
      >
        <div className="keyword-page-heading">
          <h2 id="order-profit-title">Order profit</h2>
          {report.canExport ? (
            <Button
              tone="outline"
              disabled={exp.isPending}
              onClick={() => exp.mutate()}
            >
              <Download size={16} aria-hidden /> Export CSV
            </Button>
          ) : (
            <p className="muted">CSV export is available on Growth and Pro.</p>
          )}
        </div>
        {(append.isError || exp.isError) && (
          <Notice kind="alert">{(append.error ?? exp.error)?.message}</Notice>
        )}
        {current.orders.length ? (
          <div
            className="finance-table"
            tabIndex={0}
            role="region"
            aria-label="Order profit table"
          >
            <Table
              caption="Shop order profit"
              columns={[
                'Order',
                'Date (UTC)',
                'Revenue',
                'Known costs',
                'Profit',
              ]}
              rows={current.orders.map((row) => ({
                key: row.id,
                cells: [
                  row.reference,
                  row.orderedOn,
                  money(row.revenue),
                  money(row.totalCosts),
                  money(row.profit),
                ],
              }))}
            />
          </div>
        ) : (
          <p className="muted">
            No synced orders match this date range and currency.
          </p>
        )}
        {Object.values(report.unallocated).some((value) => value !== '0') && (
          <p className="muted">
            Included in shop totals without an order reference · Fees{' '}
            {money(report.unallocated.fees)} · Ads{' '}
            {money(report.unallocated.ads)} · Shipping{' '}
            {money(report.unallocated.shipping)}
          </p>
        )}
        {current.nextOrderCursor && (
          <Button
            tone="outline"
            disabled={append.isPending}
            onClick={() => append.mutate(current.nextOrderCursor!)}
          >
            Load more orders
          </Button>
        )}
      </section>
      <section
        className="keyword-panel finance-panel"
        aria-labelledby="ad-profit-title"
      >
        <h2 id="ad-profit-title">Advertising spend</h2>
        <p>
          Recorded spend <strong>{money(report.totals.ads)}</strong> · Revenue
          attribution and ROAS are unavailable without Etsy attribution data.
        </p>
        {!!ads.length && (
          <ul>
            {ads.map((row) => (
              <li key={row.reference ?? 'unlinked'}>
                {row.title} · {money(row.ads)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

function ShopProfit({
  shopId,
  currency,
}: {
  shopId: string
  currency: string
}) {
  const auth = useAuth()
  const [range, setRange] = useState<ProfitRange>({ shopId, currency })
  const [dates, setDates] = useState({ from: '', to: '', currency })
  const report = useQuery({
    queryKey: ['profit-report', auth.user?.id, shopId, range],
    queryFn: () =>
      auth.request<ProfitReport>('/profit/summary?' + parameters(range)),
    retry: false,
  })
  const value = report.data
  const missingListings = value?.products
    .filter((row) => row.missingCosts > 0)
    .slice(0, 5)
    .map(({ title }) => title)
    .join(', ')
  const trendValue = (raw: string | null) =>
    amount(raw, value?.currency ?? currency)
  const preset = (days: number | null) => {
    const to = today()
    let from = days
      ? new Date(Date.parse(to) - (days - 1) * 86_400_000)
          .toISOString()
          .slice(0, 10)
      : (value?.earliest ?? '')
    if (from && value?.earliest && from < value.earliest) from = value.earliest
    setDates({ ...dates, from, to })
    setRange({ shopId, currency: dates.currency, from: from || undefined, to })
  }
  return (
    <>
      <form
        className="keyword-panel finance-panel"
        onSubmit={(event) => {
          event.preventDefault()
          setRange({
            shopId,
            currency: dates.currency,
            from: dates.from || undefined,
            to: dates.to || undefined,
          })
        }}
      >
        <div className="finance-inputs">
          <Input
            id="profit-from"
            label="From (UTC)"
            type="date"
            min={value?.earliest ?? undefined}
            max={today()}
            value={dates.from}
            onChange={(event) =>
              setDates({ ...dates, from: event.target.value })
            }
          />
          <Input
            id="profit-to"
            label="To (UTC)"
            type="date"
            min={dates.from || value?.earliest || undefined}
            max={today()}
            value={dates.to}
            onChange={(event) => setDates({ ...dates, to: event.target.value })}
          />
          <Select
            id="profit-currency"
            label="Currency"
            value={dates.currency}
            onChange={(event) =>
              setDates({ ...dates, currency: event.target.value })
            }
          >
            {(value?.currencies ?? [currency]).map((entry) => (
              <option key={entry}>{entry}</option>
            ))}
          </Select>
          <Button type="submit">Apply dates</Button>
        </div>
        <div className="keyword-controls">
          <Button type="button" tone="outline" onClick={() => preset(7)}>
            Last 7 days
          </Button>
          <Button type="button" tone="outline" onClick={() => preset(30)}>
            Last 30 days
          </Button>
          <Button type="button" tone="outline" onClick={() => preset(null)}>
            Available history
          </Button>
        </div>
      </form>
      {report.isPending && <Skeleton label="Loading profit report" />}
      {report.isError && <Notice kind="alert">{report.error.message}</Notice>}
      {value && (
        <>
          <p className="muted">
            {value.shop.name} ·{' '}
            {value.shop.provider === 'DEMO'
              ? 'Demo records'
              : 'Synced Etsy records'}{' '}
            · {value.from ?? 'Start of history'} through {value.to} UTC ·{' '}
            {value.currency}
          </p>
          {!!value.missingCosts && (
            <Notice kind="alert">
              {value.missingCosts} order lines or orders lack matching costs.
              {missingListings && (
                <span> Affected listings include {missingListings}. </span>
              )}
              <a href="#profit-costs">Add product costs</a>.
            </Notice>
          )}
          {!!value.unclassified && (
            <Notice>
              {value.unclassified} ledger entries use categories outside this
              report.
            </Notice>
          )}
          <div className="finance-totals">
            {[
              ['Sales', trendValue(value.totals.revenue)],
              ['Known costs', trendValue(value.totals.totalCosts)],
              ['Profit', trendValue(value.totals.profit)],
              [
                'Margin',
                value.totals.margin === null
                  ? 'Unavailable'
                  : value.totals.margin + '%',
              ],
              ['Orders', String(value.orderCount)],
              ['Average order value', trendValue(value.averageOrderValue)],
            ].map(([label, text]) => (
              <article key={label}>
                <p>{label}</p>
                <strong>{text}</strong>
              </article>
            ))}
          </div>
          <CostChart report={value} />
          <ReportTables
            key={JSON.stringify(range) + ':' + report.dataUpdatedAt}
            report={value}
            range={range}
          />
        </>
      )}
      <CostEditor shopId={shopId} currency={currency} />
      <PodConnections shopId={shopId} currency={currency} />
    </>
  )
}

export function ProfitReports() {
  const { selected } = useOutletContext<{
    selected?: { id: string; currency: string }
  }>()
  return (
    <div className="keyword-workspace">
      <header className="keyword-page-heading">
        <div>
          <h1>Profit reports</h1>
          <p className="muted">
            See the revenue and known costs behind synced orders.
          </p>
        </div>
        <Wallet aria-hidden size={26} />
      </header>
      {selected ? (
        <ShopProfit
          key={selected.id}
          shopId={selected.id}
          currency={selected.currency}
        />
      ) : (
        <EmptyState title="Connect a shop to see profit">
          <Link to="/app/shops">Open Connected shops</Link>
        </EmptyState>
      )}
    </div>
  )
}
