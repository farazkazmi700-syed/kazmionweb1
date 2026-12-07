import { randomUUID } from 'node:crypto'
import { Inject, Injectable } from '@nestjs/common'
import { billingIntervals, paidPlans, plans } from '@sellerscope/shared'
import type {
  BillingInterval,
  BillingOffer,
  PaidPlan,
} from '@sellerscope/shared'
import Stripe from 'stripe'
import { aiCreditsUsed, aiWeek } from './ai-credits.js'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { effectivePlan, entitlementSelect } from './entitlements.js'
import { featureEnabled } from './feature-flags.js'
import { problem } from './http.js'
import { Database } from './infra.js'

const liveStates = new Set(['active', 'trialing', 'past_due'])
const events = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.payment_failed',
  'invoice.paid',
])
const unavailable = () =>
  problem(503, 'BILLING_UNAVAILABLE', 'Billing is temporarily unavailable.')
const missing = () =>
  problem(404, 'BILLING_ACCOUNT', 'This billing account is unavailable.')

function externalId(value: unknown, prefix: string): string | undefined {
  const id =
    value && typeof value === 'object' && 'id' in value ? value.id : value
  return typeof id === 'string' && id.startsWith(prefix) ? id : undefined
}

function eventIds(event: Stripe.Event) {
  const object = event.data.object
  if (!('customer' in object)) return {}
  const customer = externalId(object.customer, 'cus_')
  const subscription = externalId(
    event.type.startsWith('customer.subscription.')
      ? object
      : 'subscription' in object
        ? object.subscription
        : 'parent' in object
          ? object.parent?.subscription_details?.subscription
          : undefined,
    'sub_',
  )
  return { customer, subscription }
}

@Injectable()
export class BillingService {
  private readonly stripe: Stripe | undefined
  private offers: { until: number; result: BillingOffer[] } | undefined
  private loadingOffers: Promise<BillingOffer[]> | undefined

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly db: Database,
  ) {
    if (!config.STRIPE_SECRET_KEY) return
    const fixture = config.STRIPE_TEST_ORIGIN
      ? new URL(config.STRIPE_TEST_ORIGIN)
      : undefined
    this.stripe = new Stripe(config.STRIPE_SECRET_KEY, {
      timeout: 6500,
      maxNetworkRetries: 0,
      ...(fixture && {
        host: fixture.hostname,
        port: fixture.port,
        protocol: 'http' as const,
      }),
    })
  }

  private client() {
    if (!this.stripe) throw unavailable()
    return this.stripe
  }

  private get returnUrl() {
    return new URL('/app/billing', this.config.PUBLIC_ORIGIN).href
  }

  async catalog() {
    const { stripe } = this
    const ids = this.config.STRIPE_PRICE_IDS
    if (!stripe || !ids) return { plans, offers: [], checkoutEnabled: false }
    const cached = this.offers
    let offers = cached && cached.until > Date.now() ? cached.result : undefined
    if (!offers) {
      this.loadingOffers ??= Promise.all(
        paidPlans.flatMap((plan) =>
          billingIntervals.map(
            async (interval): Promise<BillingOffer | null> => {
              const price = await stripe.prices.retrieve(ids[plan][interval])
              if (
                !price.active ||
                price.unit_amount === null ||
                price.recurring?.interval !== interval ||
                price.recurring.interval_count !== 1
              )
                return null
              return {
                plan,
                interval,
                amountMinor: price.unit_amount,
                currency: price.currency.toUpperCase(),
              }
            },
          ),
        ),
      )
        .then((entries) => {
          const result = entries.filter((entry) => entry !== null)
          this.offers = { until: Date.now() + 300_000, result }
          return result
        })
        .catch(() => {
          throw unavailable()
        })
        .finally(() => {
          this.loadingOffers = undefined
        })
      offers = await this.loadingOffers
    }
    return {
      plans,
      offers,
      checkoutEnabled: await featureEnabled(this.db, 'paid_checkout'),
    }
  }

  async usage(userId: string) {
    const now = new Date()
    const { week, resetsAt } = aiWeek(now)
    const [user, credits, shopCount, exports] = await Promise.all([
      this.db.user.findUnique({
        where: { id: userId },
        select: {
          ...entitlementSelect,
          subscription: {
            select: {
              plan: true,
              status: true,
              stripeCustomerId: true,
              stripeSubscriptionId: true,
              currentPeriodEndsAt: true,
            },
          },
        },
      }),
      aiCreditsUsed(this.db, userId, week, now),
      this.db.shop.count({
        where: { userId, status: { not: 'DISCONNECTED' } },
      }),
      this.db.exportUsage.findUnique({
        where: { userId_week: { userId, week } },
        select: { count: true },
      }),
    ])
    if (!user) throw missing()
    const plan = effectivePlan(user)
    return {
      plan,
      entitlements: plans[plan],
      creditsUsed: credits,
      shopCount,
      exports: exports?.count ?? 0,
      resetsAt,
      hasSubscription: Boolean(user.subscription?.stripeSubscriptionId),
      canOpenPortal: Boolean(
        this.stripe && user.subscription?.stripeCustomerId,
      ),
      billingStatus: user.subscription?.stripeCustomerId
        ? user.subscription.status
        : null,
      currentPeriodEndsAt: user.subscription?.currentPeriodEndsAt ?? null,
    }
  }

  async checkout(userId: string, plan: PaidPlan, interval: BillingInterval) {
    const stripe = this.client()
    const catalog = await this.catalog()
    if (!catalog.checkoutEnabled) throw unavailable()
    const price = this.config.STRIPE_PRICE_IDS?.[plan][interval]
    if (
      !price ||
      !catalog.offers.some(
        (offer) => offer.plan === plan && offer.interval === interval,
      )
    )
      throw problem(422, 'BILLING_OFFER', 'This billing option is unavailable.')
    const offer = plan + ':' + interval
    const hold = await this.db.$transaction(
      async (tx) => {
        const user = await tx.$queryRaw<
          { email: string }[]
        >`SELECT email FROM users WHERE id = ${userId}::uuid FOR UPDATE`
        if (!user[0]) throw missing()
        const current = await tx.subscription.findUnique({ where: { userId } })
        if (current?.stripeSubscriptionId)
          throw problem(
            409,
            'BILLING_PORTAL_REQUIRED',
            'Open the billing portal to change your subscription.',
          )
        if (
          current?.checkoutUntil &&
          current.checkoutUntil > new Date() &&
          current.checkoutKey
        ) {
          if (current.checkoutOffer !== offer)
            throw problem(
              409,
              'CHECKOUT_PENDING',
              'An earlier checkout is still open. Complete it or let it expire before switching offers.',
            )
          return {
            key: current.checkoutKey,
            expires: current.checkoutUntil,
            customer: current.stripeCustomerId,
            email: user[0].email,
          }
        }
        if (current?.stripeCustomerId)
          await this.verifyAccountCanClose(current.stripeCustomerId)
        const fields = {
          checkoutKey: randomUUID(),
          checkoutOffer: offer,
          checkoutUntil: new Date(
            (Math.floor(Date.now() / 1000) + 35 * 60) * 1000,
          ),
        }
        await tx.subscription.upsert({
          where: { userId },
          update: fields,
          create: { userId, status: 'inactive', ...fields },
        })
        return {
          key: fields.checkoutKey,
          expires: fields.checkoutUntil,
          customer: current?.stripeCustomerId,
          email: user[0].email,
        }
      },
      { timeout: 15_000 },
    )
    try {
      const customer =
        hold.customer ??
        (
          await stripe.customers.create(
            {
              email: hold.email,
              metadata: { kazlytics_owner: userId },
            },
            { idempotencyKey: 'kazlytics-customer-' + userId },
          )
        ).id
      if (!hold.customer) {
        const stored = await this.db.subscription.updateMany({
          where: { userId, checkoutKey: hold.key, stripeCustomerId: null },
          data: { stripeCustomerId: customer },
        })
        if (
          !stored.count &&
          (await this.db.subscription.findUnique({ where: { userId } }))
            ?.stripeCustomerId !== customer
        )
          throw unavailable()
      }
      const session = await stripe.checkout.sessions.create(
        {
          customer,
          mode: 'subscription',
          client_reference_id: userId,
          expires_at: hold.expires.valueOf() / 1000,
          line_items: [{ price, quantity: 1 }],
          success_url: this.returnUrl + '?checkout=returned',
          cancel_url: this.returnUrl + '?checkout=cancelled',
        },
        { idempotencyKey: 'kazlytics-checkout-' + hold.key },
      )
      if (!session.url) throw unavailable()
      return { url: session.url }
    } catch {
      throw unavailable()
    }
  }

  async portal(userId: string) {
    const stripe = this.client()
    const current = await this.db.subscription.findUnique({ where: { userId } })
    if (!current?.stripeCustomerId) throw missing()
    return stripe.billingPortal.sessions
      .create({
        customer: current.stripeCustomerId,
        return_url: this.returnUrl,
      })
      .then(
        ({ url }) => ({ url }),
        () => {
          throw unavailable()
        },
      )
  }

  async verifyAccountCanClose(customer: string) {
    const list = await this.client()
      .subscriptions.list({
        customer,
        status: 'all',
        limit: 100,
      })
      .catch(() => {
        throw unavailable()
      })
    if (
      list.has_more ||
      list.data.some(
        (item) => !['canceled', 'incomplete_expired'].includes(item.status),
      )
    )
      throw problem(
        409,
        'BILLING_CLOSE_FIRST',
        'Close your Stripe subscription before deleting the account.',
      )
  }

  async webhook(body: unknown, signature: string | undefined) {
    const stripe = this.client()
    const secret = this.config.STRIPE_WEBHOOK_SECRET
    if (!secret) throw unavailable()
    let event: Stripe.Event
    try {
      if (!Buffer.isBuffer(body) || !signature)
        throw new Error('missing signature')
      event = stripe.webhooks.constructEvent(body, signature, secret)
      if (event.livemode !== this.config.STRIPE_SECRET_KEY?.includes('_live_'))
        throw new Error('wrong mode')
    } catch {
      throw problem(
        400,
        'BILLING_SIGNATURE',
        'Stripe webhook signature could not be verified.',
      )
    }
    if (!events.has(event.type)) return
    const { customer, subscription } = eventIds(event)
    if (!customer || !subscription) return
    const account = await this.db.subscription.findUnique({
      where: { stripeCustomerId: customer },
      select: { userId: true },
    })
    if (!account) return
    await this.db.$transaction(
      async (tx) => {
        const { userId } = account
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`
        if (await tx.billingEvent.findUnique({ where: { id: event.id } }))
          return
        const current = await tx.subscription.findUnique({ where: { userId } })
        if (!current || current.stripeCustomerId !== customer) return
        const snapshot = await stripe.subscriptions
          .retrieve(subscription)
          .catch(() => {
            throw unavailable()
          })
        if (externalId(snapshot.customer, 'cus_') !== customer) return
        const item =
          snapshot.items.data.length === 1 ? snapshot.items.data[0] : undefined
        const knownPlan = paidPlans.find((plan) =>
          billingIntervals.some(
            (cycle) =>
              this.config.STRIPE_PRICE_IDS?.[plan][cycle] === item?.price.id,
          ),
        )
        if (liveStates.has(snapshot.status) && !knownPlan) throw unavailable()
        const active = liveStates.has(snapshot.status)
        const inProgress =
          active || ['incomplete', 'paused', 'unpaid'].includes(snapshot.status)
        if (
          current.stripeSubscriptionId === subscription ||
          (!current.stripeSubscriptionId && inProgress)
        ) {
          await tx.subscription.update({
            where: { userId },
            data: {
              plan: active && knownPlan ? knownPlan : 'FREE',
              status: snapshot.status,
              stripeSubscriptionId: inProgress ? subscription : null,
              currentPeriodEndsAt: item
                ? new Date(item.current_period_end * 1000)
                : null,
              checkoutKey: null,
              checkoutOffer: null,
              checkoutUntil: null,
            },
          })
        }
        await tx.billingEvent.create({
          data: { id: event.id, type: event.type },
        })
      },
      { timeout: 15_000 },
    )
  }
}
