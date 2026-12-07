import fc from 'fast-check'
import { expect, it } from 'vitest'
import {
  decimalMinor,
  distribute,
  ledgerBucket,
  profitAmounts,
} from './profit-calculation.js'
import { exchange, readEcbRates } from './profit-fx.js'

it('allocates signed money with exact reconciliation and caps profit by revenue with non-negative costs', () => {
  fc.assert(
    fc.property(
      fc.bigInt({ min: -1_000_000n, max: 1_000_000n }),
      fc.array(fc.bigInt({ min: 0n, max: 10_000n }), {
        minLength: 1,
        maxLength: 20,
      }),
      (value, weights) => {
        expect(distribute(value, weights).reduce((a, b) => a + b, 0n)).toBe(
          value,
        )
      },
    ),
  )
  fc.assert(
    fc.property(
      fc.array(fc.bigInt({ min: 0n, max: 10_000_000n }), {
        minLength: 5,
        maxLength: 5,
      }),
      ([revenue, fees, ads, shipping, cogs]) => {
        const { profit, totalCosts } = profitAmounts(
          { revenue, fees, ads, shipping, cogs },
          true,
        )
        expect(BigInt(profit!) + BigInt(totalCosts)).toBe(revenue)
        expect(BigInt(profit!)).toBeLessThanOrEqual(revenue)
      },
    ),
  )
})

it('handles currency precision, credits, and missing costs', () => {
  expect(decimalMinor('15.35', 'USD')).toBe(1535n)
  expect(decimalMinor('1500', 'JPY')).toBe(1500n)
  expect(() => decimalMinor('2.24', 'JPY')).toThrow(
    'correct number of decimals',
  )
  expect(ledgerBucket('listing_credit')).toBe('fees')
  expect(ledgerBucket('shipping_label')).toBe('shipping')
  expect(ledgerBucket('offsite_ads_fee')).toBe('ads')
  expect(ledgerBucket('deposit')).toBeNull()
  expect(
    profitAmounts(
      { revenue: 100n, fees: -20n, ads: 10n, shipping: 0n, cogs: 0n },
      false,
    ),
  ).toMatchObject({
    knownBalance: '110',
    profit: null,
    margin: null,
  })
})

it('uses dated same-day currency pairs and rounds once to the target minor unit', () => {
  const rates =
    readEcbRates(`<Cube time="2026-11-27"><Cube currency="USD" rate="1.2"/><Cube currency="GBP" rate="0.8"/></Cube>
<Cube time="2026-11-26"><Cube currency="USD" rate="1.1"/><Cube currency="JPY" rate="175"/></Cube>`)
  expect(rates).toHaveLength(4)
  expect(exchange(16_000n, 'GBP', 'USD', new Date('2026-11-29'), rates)).toBe(
    24_000n,
  )
  expect(exchange(10_000n, 'USD', 'JPY', new Date('2026-11-29'), rates)).toBe(
    15_909n,
  )
  expect(
    exchange(10_000n, 'GBP', 'JPY', new Date('2026-11-29'), rates),
  ).toBeNull()
  expect(
    exchange(10_000n, 'GBP', 'USD', new Date('2026-12-08'), rates),
  ).toBeNull()
})
