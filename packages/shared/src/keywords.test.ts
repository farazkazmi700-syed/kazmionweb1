import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  competitionScore,
  demandScore,
  nicheScore,
  searchesEstimate,
  trendDelta,
  clicksEstimate,
} from './keywords.js'

describe('keyword estimators', () => {
  it('keeps scores bounded and competition monotone', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100000 }),
        fc.integer({ min: 0, max: 100000 }),
        fc.integer({ min: 0, max: 100 }),
        (a, b, demand) => {
          const low = competitionScore(Math.min(a, b), 20, 10)!
          const high = competitionScore(Math.max(a, b), 20, 10)!
          expect(low).toBeGreaterThanOrEqual(0)
          expect(high).toBeLessThanOrEqual(100)
          expect(nicheScore(demand, high, 0.1)).toBeLessThanOrEqual(
            nicheScore(demand, low, 0.1),
          )
        },
      ),
    )
  })
  it('keeps missing calibration and incomplete trends unknown', () => {
    expect(demandScore(null, null)).toBeNull()
    expect(searchesEstimate(60, null)).toBeNull()
    expect(clicksEstimate(500, null)).toBeNull()
    expect(trendDelta([0, 0, 0, null, 2, 3])).toBeNull()
    expect(trendDelta([0, 0, 0, 10, 10, 10])).toBe(1)
  })
})
