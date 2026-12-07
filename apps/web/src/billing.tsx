import { useMutation, useQuery } from '@tanstack/react-query'
import { planNames } from '@sellerscope/shared'
import type {
  BillingInterval,
  BillingOffer,
  PlanName,
  plans,
} from '@sellerscope/shared'
import { Button, Notice, Skeleton } from '@sellerscope/ui'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from './auth'
import { formatCurrencyMinor } from './currency'
import './account-controls.css'

type Catalog = {
  plans: typeof plans
  offers: BillingOffer[]
  checkoutEnabled: boolean
}
type Usage = {
  plan: PlanName
  entitlements: (typeof plans)[PlanName]
  creditsUsed: number
  shopCount: number
  exports: number
  resetsAt: string
  hasSubscription: boolean
  canOpenPortal: boolean
  billingStatus: string | null
}

export function BillingPage() {
  const auth = useAuth()
  const [interval, setInterval] = useState<BillingInterval>('month')
  const [params] = useSearchParams()
  const catalog = useQuery({
    queryKey: ['billing-catalog'],
    queryFn: () => auth.request<Catalog>('/billing/catalog'),
  })
  const usage = useQuery({
    queryKey: ['billing-usage', auth.user?.id],
    queryFn: () => auth.request<Usage>('/billing/usage'),
    refetchInterval: params.get('checkout') === 'returned' ? 3000 : false,
  })
  const redirect = useMutation({
    mutationFn: (offer: BillingOffer | 'portal') =>
      auth.request<{ url: string }>(
        offer === 'portal' ? '/billing/portal' : '/billing/checkout',
        {
          method: 'POST',
          ...(offer !== 'portal' && {
            body: { plan: offer.plan, interval: offer.interval },
          }),
        },
      ),
    onSuccess: ({ url }) => window.location.assign(url),
  })
  return (
    <>
      <h1>Billing and usage</h1>
      {params.get('checkout') === 'returned' && (
        <Notice>
          Plan access updates after Stripe confirms the subscription.
        </Notice>
      )}
      {params.get('checkout') === 'cancelled' && (
        <Notice>Checkout was closed.</Notice>
      )}
      {usage.isPending && <Skeleton label="Loading usage" />}
      {usage.isError && <Notice kind="alert">{usage.error.message}</Notice>}
      {usage.data && (
        <section className="account-panel" aria-labelledby="usage-title">
          <div className="account-actions">
            <h2 id="usage-title">{usage.data.entitlements.name} plan usage</h2>
            {usage.data.canOpenPortal && (
              <Button
                tone="outline"
                disabled={redirect.isPending}
                onClick={() => redirect.mutate('portal')}
              >
                Manage subscription
              </Button>
            )}
          </div>
          <dl className="account-metrics">
            <div>
              <dt>AI credits this week</dt>
              <dd>
                {usage.data.creditsUsed} /{' '}
                {usage.data.entitlements.aiCreditsPerWeek}
              </dd>
            </div>
            <div>
              <dt>Connected shops</dt>
              <dd>
                {usage.data.shopCount} /{' '}
                {usage.data.entitlements.shopLimit ?? 'Unlimited'}
              </dd>
            </div>
            <div>
              <dt>CSV exports this week</dt>
              <dd>{usage.data.exports}</dd>
            </div>
          </dl>
          <p>
            Weekly usage resets on{' '}
            {new Date(usage.data.resetsAt).toLocaleDateString(undefined, {
              timeZone: 'UTC',
            })}{' '}
            at 00:00 UTC.
          </p>
          {usage.data.billingStatus && (
            <p>
              Subscription status:{' '}
              {usage.data.billingStatus.replaceAll('_', ' ')}
            </p>
          )}
        </section>
      )}
      {redirect.isError && (
        <Notice kind="alert">{redirect.error.message}</Notice>
      )}
      {catalog.isPending && <Skeleton label="Loading plans" />}
      {catalog.isError && <Notice kind="alert">{catalog.error.message}</Notice>}
      {catalog.data && (
        <section aria-labelledby="plans-title">
          <h2 id="plans-title">Compare plans</h2>
          <fieldset className="account-actions billing-interval">
            <legend>Billing interval</legend>
            <label>
              <input
                type="radio"
                name="billing-interval"
                checked={interval === 'month'}
                onChange={() => setInterval('month')}
              />{' '}
              Monthly
            </label>
            <label>
              <input
                type="radio"
                name="billing-interval"
                checked={interval === 'year'}
                onChange={() => setInterval('year')}
              />{' '}
              Yearly
            </label>
          </fieldset>
          {!catalog.data.checkoutEnabled && (
            <p>Paid checkout is currently unavailable.</p>
          )}
          <div className="billing-plans">
            {planNames.map((plan) => {
              const policy = catalog.data.plans[plan]
              const prices = catalog.data.offers.filter(
                (offer) => offer.plan === plan,
              )
              const selected = prices.find(
                (offer) => offer.interval === interval,
              )
              const monthly = prices.find((offer) => offer.interval === 'month')
              const discount =
                interval === 'year' &&
                selected &&
                monthly?.currency === selected.currency &&
                monthly.amountMinor
                  ? Math.floor(
                      100 *
                        (1 - selected.amountMinor / (12 * monthly.amountMinor)),
                    )
                  : 0
              return (
                <article className="account-panel" key={plan}>
                  <h3>{policy.name}</h3>
                  <p>
                    {plan === 'FREE'
                      ? 'Free'
                      : selected
                        ? formatCurrencyMinor(
                            String(selected.amountMinor),
                            selected.currency,
                          ) +
                          ' / ' +
                          interval
                        : 'Price unavailable'}
                  </p>
                  {discount > 0 && <p>Save {discount}% with yearly billing</p>}
                  <dl>
                    <dt>AI credits per week</dt>
                    <dd>{policy.aiCreditsPerWeek}</dd>
                    <dt>Connected shops</dt>
                    <dd>{policy.shopLimit ?? 'Unlimited'}</dd>
                    <dt>Profit history</dt>
                    <dd>
                      {policy.profitHistoryDays === null
                        ? 'All time'
                        : `${policy.profitHistoryDays} days`}
                    </dd>
                    <dt>CSV exports</dt>
                    <dd>{policy.exportCsv ? 'Included' : 'Unavailable'}</dd>
                  </dl>
                  {usage.data?.plan === plan && <p>Current plan</p>}
                  {selected &&
                    catalog.data.checkoutEnabled &&
                    usage.data &&
                    !usage.data.hasSubscription && (
                      <Button
                        disabled={redirect.isPending}
                        onClick={() => redirect.mutate(selected)}
                      >
                        Choose {policy.name}
                      </Button>
                    )}
                </article>
              )
            })}
          </div>
        </section>
      )}
    </>
  )
}
