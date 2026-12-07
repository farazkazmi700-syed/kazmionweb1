import type { Prisma } from '@prisma/client'
import { Database } from './infra.js'

const factor = 1_000_000_000_000n
const maxAge = 7 * 86_400_000
const feed = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml'

const digits = (currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits ?? 2
const scale = (currency: string) => 10n ** BigInt(digits(currency))
type Rate = { day: Date; quote: string; units: bigint }

export function readEcbRates(xml: string): Rate[] {
  const rows: Rate[] = []
  for (const group of xml.matchAll(
    /<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]\s*>([\s\S]*?)<\/Cube>/g,
  )) {
    const day = new Date(group[1] + 'T00:00:00Z')
    if (
      !Number.isFinite(day.getTime()) ||
      day.toISOString().slice(0, 10) !== group[1]
    )
      continue
    for (const [, quote, whole, fraction = ''] of group[2].matchAll(
      /<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"](\d{1,9})(?:\.(\d{1,12}))?['"]\s*\/>/g,
    )) {
      const units =
        BigInt(whole) * factor + BigInt(fraction.padEnd(12, '0') || '0')
      if (units > 0n) rows.push({ day, quote, units })
    }
  }
  return rows
}

export async function importEcbRates(db: Database) {
  const response = await fetch(feed, {
    signal: AbortSignal.timeout(10_000),
    redirect: 'error',
  })
  if (!response.ok) throw new Error('ECB exchange rate feed is unavailable.')
  const rows = readEcbRates(await response.text())
  if (!rows.length || rows.length > 4_000)
    throw new Error('Unexpected ECB exchange rate feed.')
  return db.fxRate.createMany({
    data: rows.map((row) => ({ ...row, source: 'ECB' })),
    skipDuplicates: true,
  })
}

export function exchange(
  value: bigint,
  from: string,
  to: string,
  day: Date,
  rates: Rate[],
) {
  if (from === to) return value
  const date = day.toISOString().slice(0, 10)
  const cutoff = new Date(Date.parse(date) - maxAge)
  const matching = rates.filter(
    (rate) => rate.day.toISOString().slice(0, 10) <= date && rate.day >= cutoff,
  )
  for (const rate of matching) {
    const point = rate.day.getTime()
    const source =
      from === 'EUR'
        ? factor
        : matching.find(
            (row) => row.quote === from && row.day.getTime() === point,
          )?.units
    const target =
      to === 'EUR'
        ? factor
        : matching.find(
            (row) => row.quote === to && row.day.getTime() === point,
          )?.units
    if (!source || !target) continue
    const denominator = source * scale(from)
    const numerator = value * target * scale(to)
    return (
      (numerator < 0n
        ? numerator - denominator / 2n
        : numerator + denominator / 2n) / denominator
    )
  }
  return null
}

export async function datedRates(
  db: Prisma.TransactionClient,
  from: Date,
  to: Date,
  currencies: string[],
) {
  return db.fxRate.findMany({
    where: {
      day: {
        gte: new Date(Date.parse(from.toISOString().slice(0, 10)) - maxAge),
        lte: to,
      },
      quote: { in: currencies.filter((currency) => currency !== 'EUR') },
      source: 'ECB',
    },
    orderBy: { day: 'desc' },
    select: { day: true, quote: true, units: true },
  })
}
