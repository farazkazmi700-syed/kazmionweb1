import 'reflect-metadata'
import { hasKeyword, scoreOptimizer } from '@sellerscope/shared'
import type { OptimizerDraft, WatchEvidence } from '@sellerscope/shared'
import { expect, it } from 'vitest'
import { watchDiff } from './watch-diff.js'

const focus = 'ceramic mug'
const draft: OptimizerDraft = {
  title: 'Ceramic Mug with a Hand Painted Handle',
  tags: ['ceramic mug', 'ceramic gift', 'breakfast mug'],
  description:
    'Ceramic mug for enjoying your morning coffee. The mug has a hand painted handle and is finished with a smooth glaze.',
  imageCount: 5,
}

it('scores all listing fields and matches phrases at word boundaries', () => {
  const score = scoreOptimizer(draft, focus)
  expect(score.overall).toBe(100)
  expect([
    score.title.score,
    score.tags.score,
    score.description.score,
    score.images.score,
  ]).toEqual([100, 100, 100, 100])
  expect(hasKeyword('A ceramic-mug, hand painted', focus)).toBe(true)
  expect(hasKeyword('Ceramic mugs', focus)).toBe(false)
  expect(
    scoreOptimizer(
      { title: '', tags: [], description: null, imageCount: null },
      focus,
    ).overall,
  ).toBe(0)
})

it('flags excessive tags, long tags, duplicates and late title placement', () => {
  const score = scoreOptimizer(
    {
      ...draft,
      title:
        'A long prefix that keeps the keyword out of the first forty five characters ceramic mug',
      tags: [
        'CERAMIC MUG',
        '  ceramic   mug ',
        'a tag much longer than twenty characters',
        ...Array.from({ length: 11 }, (_, i) => 'tag ' + i),
      ],
    },
    focus,
  )
  expect(score.title.checks[1].passed).toBe(false)
  expect(score.tags.checks.slice(0, 3).map(({ passed }) => passed)).toEqual([
    false,
    false,
    false,
  ])
  expect(score.overall).toBeLessThan(100)
})

it('detects new listings, same-currency price changes, sales changes, tags and demand', () => {
  const price = { currency: 'USD', minor: 1000 }
  const mug = {
    id: 'demo-1',
    title: 'Ceramic mug',
    price,
    sales: 10,
    tags: ['Gift', 'Ceramic mug'],
  }
  const previous: WatchEvidence = {
    listings: [mug],
    price: null,
    sales: 10,
    demand: null,
  }
  const current: WatchEvidence = {
    listings: [
      {
        ...mug,
        price: { ...price, minor: 1300 },
        sales: 13,
        tags: ['green', 'ceramic mug'],
      },
      { ...mug, id: 'demo-2', title: 'New mug' },
    ],
    price: null,
    sales: 15,
    demand: null,
  }
  expect(
    watchDiff(previous, current, 'The shop', 'SHOP').map((change) => [
      change.type,
      change.title,
    ]),
  ).toEqual([
    ['PRICE_CHANGE', 'Ceramic mug'],
    ['SALES_DELTA', 'Ceramic mug'],
    ['TAG_CHANGE', 'Ceramic mug'],
    ['NEW_LISTING', 'New mug'],
    ['SALES_DELTA', 'The shop'],
  ])
  expect(
    watchDiff(
      previous,
      {
        ...previous,
        listings: [
          {
            ...mug,
            price: { ...price, currency: 'JPY' },
            sales: null,
            tags: ['ceramic mug', 'gift', 'Gift'],
          },
        ],
      },
      'Ceramic mug',
      'PRODUCT',
    ),
  ).toEqual([])
  const keyword = { listings: [], price: null, sales: null, demand: 12 }
  expect(
    watchDiff(keyword, { ...keyword, demand: 22 }, focus, 'KEYWORD'),
  ).toEqual([
    {
      eventKey: 'DEMAND_CHANGE:overall',
      type: 'DEMAND_CHANGE',
      title: focus,
      before: '12',
      after: '22',
    },
  ])
})
