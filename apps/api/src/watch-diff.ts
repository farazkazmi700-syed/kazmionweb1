import { normalizeKeyword } from '@sellerscope/shared'
import type { WatchEvidence, WatchTarget, WatchType } from '@sellerscope/shared'

type EvidenceChange = {
  eventKey: string
  type: WatchType
  title: string
  before: string | null
  after: string | null
}

export function watchDiff(
  previous: WatchEvidence,
  current: WatchEvidence,
  name: string,
  kind: WatchTarget,
) {
  const changes: EvidenceChange[] = []
  const add = (
    type: WatchType,
    id: string,
    title: string,
    before: string | null,
    after: string | null,
  ) => {
    changes.push({ eventKey: type + ':' + id, type, title, before, after })
  }
  const sales = (
    id: string,
    title: string,
    before: number | null,
    after: number | null,
  ) => {
    if (before !== null && after !== null && before !== after)
      add('SALES_DELTA', id, title, String(before), String(after))
  }
  const priceText = ({
    currency,
    minor,
  }: NonNullable<WatchEvidence['price']>) => {
    const formatter = new Intl.NumberFormat('en', {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
    })
    return formatter.format(
      minor / 10 ** (formatter.resolvedOptions().maximumFractionDigits ?? 2),
    )
  }
  const tags = (values: string[]) =>
    [...new Set(values.map(normalizeKeyword).filter(Boolean))].sort().join(', ')
  const earlier = new Map(previous.listings.map((item) => [item.id, item]))
  for (const item of current.listings) {
    const old = earlier.get(item.id)
    if (!old) {
      add(
        'NEW_LISTING',
        item.id,
        item.title,
        null,
        'Newly observed in the active listings sample',
      )
      continue
    }
    if (
      old.price &&
      item.price &&
      old.price.currency === item.price.currency &&
      old.price.minor !== item.price.minor
    )
      add(
        'PRICE_CHANGE',
        item.id,
        item.title,
        priceText(old.price),
        priceText(item.price),
      )
    sales(item.id, item.title, old.sales, item.sales)
    const oldTags = tags(old.tags)
    const newTags = tags(item.tags)
    if (oldTags !== newTags)
      add('TAG_CHANGE', item.id, item.title, oldTags, newTags)
  }
  if (kind === 'SHOP') sales('overall', name, previous.sales, current.sales)
  if (
    previous.demand !== null &&
    current.demand !== null &&
    previous.demand !== current.demand
  )
    add(
      'DEMAND_CHANGE',
      'overall',
      name,
      String(previous.demand),
      String(current.demand),
    )
  return changes
}
