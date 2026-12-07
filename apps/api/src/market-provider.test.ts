import 'reflect-metadata'
import { describe, expect, it, vi } from 'vitest'
import type { EtsyClient } from './etsy.js'
import type { Cache, Database } from './infra.js'
import type { KeywordProvider } from './keyword-provider.js'
import {
  demoAffinity,
  demoMarket,
  demoProductHistory,
  demoShopHistory,
  demoShopProducts,
} from './market-demo.js'
import { MarketProvider } from './market-provider.js'

describe('marketplace evidence', () => {
  it('provides a deterministic 50,000-listing catalog and consistent 12-month demo history', () => {
    const demo = demoMarket()
    expect(demo.products).toHaveLength(50000)
    expect(demo.shops).toHaveLength(2000)
    expect(new Set(demo.products.map((row) => row.id)).size).toBe(50000)
    const product =
      demo.products.find((row) => row.createdAt! < '2025-01') ??
      demo.products[0]
    expect(product.revenue?.minor).toBe(product.price!.minor * product.sales!)
    expect(product.demand).toBeLessThanOrEqual(100)
    const history = demoProductHistory(product)
    expect(history).toHaveLength(12)
    expect(history.at(-1)?.sales).toBe(product.sales)
    const shop = demo.shops[Number(product.shopId.slice(5)) - 1]
    const items = demoShopProducts(shop)
    expect(items).toHaveLength(25)
    expect(shop.sales).toBe(items.reduce((total, row) => total + row.sales!, 0))
    expect(demoShopHistory(items)).toHaveLength(12)
    expect(
      demoAffinity(demo.niches, ['botanical stationery', 'notecards'])[0]
        .category,
    ).toBe('stationery')
  })
  it('maps Etsy observations and batches images without inventing sales', async () => {
    const listing = {
      listing_id: 123,
      shop_id: 456,
      title: 'Ceramic mug',
      taxonomy_id: 88,
      listing_type: 'physical',
      price: { amount: 2400, divisor: 100, currency_code: 'USD' },
      num_favorers: 100,
      created_timestamp: 1774300000,
      url: 'https://www.etsy.com/listing/123?tracking=secret',
    }
    const etsyShop = {
      shop_id: 456,
      shop_name: 'Etsy Mug Shop',
      created_timestamp: 1674300000,
      review_count: 30,
      num_favorers: 200,
      review_average: 4.8,
      shop_location_country_iso: 'GB',
      listing_active_count: 1,
    }
    const read = vi.fn<EtsyClient['read']>(async (path) => {
      if (path === '/listings/active') return { count: 1, results: [listing] }
      if (path === '/listings/batch')
        return {
          count: 1,
          results: [
            {
              ...listing,
              shop: etsyShop,
              images: [
                { rank: 0, url_170x135: 'https://example.invalid/ignored' },
                { rank: 1, url_170x135: 'https://i.etsystatic.com/sample.jpg' },
              ],
            },
          ],
        }
      if (path === '/shops/456')
        return { ...etsyShop, transaction_sold_count: 87 }
      if (path === '/listings/123')
        return {
          ...listing,
          description: 'Handmade mug',
          images: [{ rank: 0 }],
        }
      throw new Error(path)
    })
    const provider = new MarketProvider(
      { available: true, read } as unknown as EtsyClient,
      {
        options: async () => [{ id: '88', label: 'Ceramics' }],
      } as unknown as KeywordProvider,
      { get: async () => null, set: async () => true } as unknown as Cache,
      {} as Database,
    )
    const discovered = await provider.productCandidates(
      'ceramic mug',
      '88',
      false,
    )
    const [row] = await provider.decorate(discovered)
    expect(row).toMatchObject({
      source: 'ETSY',
      price: { minor: 2400, currency: 'USD' },
      shopId: 'etsy-456',
      categoryLabel: 'Ceramics',
      shopName: 'Etsy Mug Shop',
      image: { url: 'https://i.etsystatic.com/sample.jpg' },
      sales: null,
      conversion: null,
      revenue: null,
    })
    expect(row.url).toBe('https://www.etsy.com/listing/123')
    expect(
      Object.fromEntries(read.mock.calls[0][2] as URLSearchParams),
    ).toMatchObject({
      keywords: 'ceramic mug',
      taxonomy_id: '88',
      is_safe: 'true',
    })
    expect(await provider.shop(row.shopId)).toMatchObject({
      location: 'GB',
      reviews: 30,
      sales: 87,
      revenue: null,
    })
    expect(await provider.optimizationDraft('etsy-123')).toEqual({
      title: 'Ceramic mug',
      description: 'Handmade mug',
      tags: [],
      imageCount: 1,
    })
    expect(read).toHaveBeenCalledWith(
      '/listings/123',
      undefined,
      expect.any(URLSearchParams),
    )
  })
})
