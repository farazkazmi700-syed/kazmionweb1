import { Injectable } from '@nestjs/common'
import { z } from 'zod'
import type { PodConnect } from '@sellerscope/shared'
import { problem } from './http.js'
import { decimalMinor } from './profit-calculation.js'

type Credentials = Pick<PodConnect, 'vendor' | 'token' | 'store' | 'currency'>
type Charge = {
  vendorOrder: string
  reference: string
  currency: string
  units: number
  cogsMinor: bigint
  shippingMinor: bigint
}
const count = z.number().int().min(0).max(100_000_000)
const quantity = z.number().int().positive().max(10_000)
const identifier = z
  .union([
    z.string().min(1).max(80),
    z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  ])
  .transform(String)
const checkStore = z.object({ id: identifier })
const printifyOrder = z.object({
  id: identifier,
  status: z.string(),
  metadata: z
    .object({
      shop_order_id: identifier.nullish(),
      costs_covered: z.boolean().optional(),
      is_reprint: z.boolean().optional(),
    })
    .optional(),
  line_items: z
    .array(z.object({ quantity, cost: count }))
    .max(500)
    .optional(),
  total_shipping: count.optional(),
  total_tax: count.optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
})
const printableMoney = z
  .union([
    z.number().nonnegative().max(999_999_999),
    z.string().regex(/^\d{1,9}(?:\.\d{1,3})?$/),
  ])
  .transform(String)
const printfulOrder = z.object({
  id: identifier,
  status: z.string(),
  external_id: identifier.nullish(),
  items: z.array(z.object({ quantity })).max(500).optional(),
  costs: z
    .object({
      currency: z.string().regex(/^[A-Z]{3}$/),
      total: printableMoney,
      shipping: printableMoney,
    })
    .nullish(),
})

const unreadable = () =>
  problem(
    503,
    'POD_PROVIDER',
    'The fulfillment provider did not return usable data.',
  )
const noAccess = () =>
  problem(
    422,
    'POD_STORE_ACCESS',
    'Verify that this token can read orders from the selected provider store.',
  )

@Injectable()
export class PodProvider {
  private async fetchStore(credentials: Credentials, path: string) {
    const printify = credentials.vendor === 'PRINTIFY'
    const origin = printify
      ? 'https://api.printify.com'
      : 'https://api.printful.com'
    let response: Response
    try {
      response = await fetch(new URL(path, origin), {
        signal: AbortSignal.timeout(10_000),
        redirect: 'error',
        headers: {
          Authorization: 'Bearer ' + credentials.token,
          ...(printify ? {} : { 'X-PF-Store-Id': credentials.store }),
        },
      })
    } catch {
      throw unreadable()
    }
    if ([401, 403, 404].includes(response.status)) throw noAccess()
    if (response.status === 429)
      throw problem(
        429,
        'POD_RATE',
        'The fulfillment provider is rate limiting orders. Try again shortly.',
      )
    if (!response.ok) throw unreadable()
    return await response.json().catch(() => {
      throw unreadable()
    })
  }

  async verify(credentials: Credentials) {
    if (credentials.vendor === 'PRINTIFY') {
      if (
        new Intl.NumberFormat('en', {
          style: 'currency',
          currency: credentials.currency,
        }).resolvedOptions().maximumFractionDigits !== 2
      )
        throw problem(
          422,
          'POD_CURRENCY',
          'Printify order amounts use cents. Choose a two-decimal billing currency.',
        )
      decimalMinor('0', credentials.currency)
      const shops = z
        .array(checkStore)
        .max(5_000)
        .safeParse(await this.fetchStore(credentials, '/v1/shops.json'))
      if (
        !shops.success ||
        !shops.data.some((shop) => shop.id === credentials.store)
      )
        throw noAccess()
    } else {
      const store = z
        .object({ result: checkStore })
        .safeParse(await this.fetchStore(credentials, '/store'))
      if (!store.success || store.data.result.id !== credentials.store)
        throw noAccess()
    }
  }

  async orders(
    credentials: Credentials,
    position: number,
  ): Promise<{ charges: Charge[]; next: number }> {
    const limit = 30
    if (credentials.vendor === 'PRINTIFY') {
      const page = position || 1
      const schema = z.object({
        current_page: count,
        last_page: count,
        data: z.array(printifyOrder).max(100),
      })
      const body = schema.safeParse(
        await this.fetchStore(
          credentials,
          '/v1/shops/' +
            credentials.store +
            '/orders.json?page=' +
            page +
            '&limit=' +
            limit,
        ),
      )
      if (!body.success || body.data.current_page !== page) throw unreadable()
      return {
        next: page < body.data.last_page ? page + 1 : 0,
        charges: body.data.data.flatMap(
          ({
            id,
            status,
            metadata,
            line_items,
            total_shipping,
            total_tax,
            currency,
          }) => {
            if (
              status !== 'fulfilled' ||
              !metadata?.shop_order_id ||
              metadata.is_reprint ||
              metadata.costs_covered ||
              !line_items?.length ||
              total_shipping === undefined
            )
              return []
            if (currency && currency !== credentials.currency) return []
            return [
              {
                vendorOrder: id,
                reference: metadata.shop_order_id,
                currency: credentials.currency,
                units: line_items.reduce((sum, item) => sum + item.quantity, 0),
                cogsMinor: line_items.reduce(
                  (sum, item) =>
                    sum + BigInt(item.cost) * BigInt(item.quantity),
                  BigInt(total_tax ?? 0),
                ),
                shippingMinor: BigInt(total_shipping),
              },
            ]
          },
        ),
      }
    }
    const schema = z.object({
      result: z.array(printfulOrder).max(100),
      paging: z.object({ total: count, offset: count, limit: count }),
    })
    const body = schema.safeParse(
      await this.fetchStore(
        credentials,
        '/orders?status=fulfilled&limit=' + limit + '&offset=' + position,
      ),
    )
    if (!body.success || body.data.paging.offset !== position)
      throw unreadable()
    const { result, paging } = body.data
    return {
      next:
        result.length && position + result.length < paging.total
          ? position + result.length
          : 0,
      charges: result.flatMap(({ id, status, external_id, items, costs }) => {
        if (status !== 'fulfilled' || !external_id || !items?.length || !costs)
          return []
        const total = decimalMinor(costs.total, costs.currency)
        const shippingMinor = decimalMinor(costs.shipping, costs.currency)
        if (shippingMinor > total) return []
        return [
          {
            vendorOrder: id,
            reference: external_id,
            currency: costs.currency,
            units: items.reduce((sum, item) => sum + item.quantity, 0),
            cogsMinor: total - shippingMinor,
            shippingMinor,
          },
        ]
      }),
    }
  }
}
