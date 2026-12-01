import 'reflect-metadata'
import { describe, expect, it, vi } from 'vitest'
import type { KeywordScope } from '@sellerscope/shared'
import type { EtsyClient } from './etsy.js'
import type { Cache } from './infra.js'
import { KeywordProvider } from './keyword-provider.js'
import { metricSummary, relatedKeywords } from './keyword-estimates.js'

const scope: KeywordScope = { country: 'GB', language: 'en', category: '123' }
describe('keyword evidence', () => {
  it('uses the real listing contract and keeps uncalibrated searches unknown', async () => {
    const listing = (id: number, language = 'en') => ({
      listing_id: id,
      title: 'ceramic mug pottery gift ' + id,
      tags: ['pottery gift', 'stoneware mug'],
      language,
      num_favorers: 12,
      price: { amount: 1500, divisor: 100, currency_code: 'GBP' },
      url: 'https://www.etsy.com/listing/' + id + '?ref=private',
    })
    const read = vi.fn().mockResolvedValue({
      count: 200,
      results: [
        ...Array.from({ length: 10 }, (_, i) => listing(i + 1)),
        listing(1),
        listing(11, 'fr'),
      ],
    })
    const provider = new KeywordProvider(
      { available: true, read } as unknown as EtsyClient,
      {} as Cache,
    )
    const evidence = await provider.observation('ceramic mug', scope)
    const args = read.mock.calls[0]
    expect(args.slice(0, 2)).toEqual(['/listings/active', undefined])
    expect(Object.fromEntries(args[2])).toMatchObject({
      keywords: 'ceramic mug',
      buyer_country: 'GB',
      taxonomy_id: '123',
      limit: '50',
    })
    expect(evidence.listings).toHaveLength(10)
    expect(evidence.listings[0].url).toBe('https://www.etsy.com/listing/1')
    const related = relatedKeywords('ceramic mug', evidence.listings)
    expect(related).toContain('pottery gift')
    const result = metricSummary(
      'one',
      'ceramic mug',
      scope,
      'ETSY',
      evidence,
      [],
      related,
      new Date(),
    )
    expect(result).toMatchObject({
      source: 'ETSY',
      monthlySearches: null,
      clicks: null,
      results: 200,
      sampleSize: 10,
    })
    expect(
      result.history.every(
        (point) => point.searches === null && point.demand === null,
      ),
    ).toBe(true)
  })
  it('uses deterministic demo evidence and complete historic months', () => {
    const provider = new KeywordProvider(
      { available: false } as EtsyClient,
      {} as Cache,
    )
    const demo = { ...scope, category: 'home' }
    const sample = provider.demo('ceramic mug', demo)
    expect(provider.demo('ceramic mug', demo)).toEqual(sample)
    const result = metricSummary(
      'two',
      'ceramic mug',
      demo,
      'DEMO',
      sample,
      [],
      [],
      new Date('2026-12-01'),
    )
    expect(result.history).toHaveLength(12)
    expect(result.history.at(-1)?.month).toBe('2026-11')
    expect(result.monthlySearches).toBeGreaterThan(0)
  })
})
