import { z } from 'zod'
import { normalizeKeyword } from './keywords.js'

export const optimizerDraft = z
  .object({
    title: z.string().max(600),
    tags: z.array(z.string().max(160)).max(50),
    description: z.string().max(14000).nullable(),
    imageCount: z.number().int().min(0).max(50).nullable(),
  })
  .strict()
export type OptimizerDraft = z.output<typeof optimizerDraft>
export type ScorePart = {
  score: number
  checks: { label: string; passed: boolean }[]
}
export type OptimizerScores = {
  overall: number
  title: ScorePart
  tags: ScorePart
  description: ScorePart
  images: ScorePart
}
export type OptimizerAnalysis = {
  draft: OptimizerDraft
  keyword: string
  source: 'OWNED' | 'DEMO' | 'ETSY'
  scores: OptimizerScores
  suggestions: { term: string; benefit: string; scoreGain: number | null }[]
}
export const rewriteVariantsSchema = z
  .object({
    variants: z
      .array(
        z
          .object({
            title: z.string().min(8).max(140),
            rationale: z.string().min(5).max(280),
          })
          .strict(),
      )
      .length(3),
  })
  .strict()
export type RewriteResult = z.output<typeof rewriteVariantsSchema> & {
  source: 'DEMO' | 'OPENAI'
}
export type OptimizerCredits = {
  limit: number
  remaining: number
  resetsAt: string
  source: 'DEMO' | 'OPENAI'
}

const normalizedWords = (input: string): string[] =>
  normalizeKeyword(input).match(/[\p{L}\p{N}]+/gu) ?? []
export function hasKeyword(text: string, term: string) {
  const phrase = normalizedWords(term).join(' ')
  return (
    Boolean(phrase) &&
    (' ' + normalizedWords(text).join(' ') + ' ').includes(' ' + phrase + ' ')
  )
}
const length = (value: string) => Array.from(value).length
const part = (
  checks: { label: string; passed: boolean; weight: number }[],
): ScorePart => ({
  score: checks.reduce(
    (total, check) => total + (check.passed ? check.weight : 0),
    0,
  ),
  checks: checks.map(({ label, passed }) => ({ label, passed })),
})
export function scoreOptimizer(
  draft: OptimizerDraft,
  keyword: string,
): OptimizerScores {
  const title = draft.title.trim()
  const count = length(title)
  const words = normalizedWords(title)
  const repeated = words.some(
    (word, index) =>
      words.indexOf(word) === index &&
      words.filter((entry) => entry === word).length > 2,
  )
  const titleScore = part([
    {
      label: 'Readable length from 25 to 140 characters',
      passed: count >= 25 && count <= 140,
      weight: 35,
    },
    {
      label: 'Focus phrase appears in the first 45 characters',
      passed: hasKeyword(Array.from(title).slice(0, 45).join(''), keyword),
      weight: 30,
    },
    {
      label: 'Title stays readable without repeated words or all caps',
      passed: words.length >= 3 && !repeated && !/\p{Lu}{5,}/u.test(title),
      weight: 25,
    },
    {
      label: 'Title contains the focus phrase',
      passed: hasKeyword(title, keyword),
      weight: 10,
    },
  ])
  const tags = draft.tags.map(normalizeKeyword).filter(Boolean)
  const distinct = new Set(tags)
  const focusWords = new Set(
    normalizedWords(keyword).filter((word) => word.length > 1),
  )
  const related = tags.filter((tag) =>
    normalizedWords(tag).some((word) => focusWords.has(word)),
  ).length
  const tagScore = part([
    {
      label: 'Uses 1–13 tags',
      passed: tags.length > 0 && tags.length <= 13,
      weight: 20,
    },
    {
      label: 'All tags are 20 characters or shorter',
      passed: tags.length > 0 && tags.every((tag) => length(tag) <= 20),
      weight: 25,
    },
    {
      label: 'Tags are distinct',
      passed: distinct.size === tags.length && tags.length > 0,
      weight: 20,
    },
    {
      label: 'At least one tag matches the focus phrase',
      passed: tags.some((tag) => hasKeyword(tag, keyword)),
      weight: 20,
    },
    {
      label: 'At least three tags share focus terms',
      passed: related >= 3,
      weight: 15,
    },
  ])
  const description = draft.description ?? ''
  const descriptionScore = part([
    {
      label: 'Includes the focus phrase',
      passed: hasKeyword(description, keyword),
      weight: 45,
    },
    {
      label: 'Introduces the phrase early',
      passed: hasKeyword(
        Array.from(description).slice(0, 170).join(''),
        keyword,
      ),
      weight: 25,
    },
    {
      label: 'Has at least 100 characters of detail',
      passed: length(description.trim()) >= 100,
      weight: 30,
    },
  ])
  const images = draft.imageCount ?? 0
  const imageScore = part([
    { label: 'Has a lead image', passed: images >= 1, weight: 40 },
    { label: 'Uses at least three images', passed: images >= 3, weight: 30 },
    { label: 'Uses at least five images', passed: images >= 5, weight: 30 },
  ])
  return {
    overall: Math.round(
      0.35 * titleScore.score +
        0.3 * tagScore.score +
        0.2 * descriptionScore.score +
        0.15 * imageScore.score,
    ),
    title: titleScore,
    tags: tagScore,
    description: descriptionScore,
    images: imageScore,
  }
}

export const watchTargets = ['SHOP', 'PRODUCT', 'KEYWORD'] as const
export const watchTypes = [
  'NEW_LISTING',
  'PRICE_CHANGE',
  'SALES_DELTA',
  'TAG_CHANGE',
  'DEMAND_CHANGE',
] as const
export type WatchTarget = (typeof watchTargets)[number]
export type WatchType = (typeof watchTypes)[number]
export type WatchEvidence = {
  listings: {
    id: string
    title: string
    price: { minor: number; currency: string } | null
    sales: number | null
    tags: string[]
  }[]
  price: { minor: number; currency: string } | null
  sales: number | null
  demand: number | null
}
export type WatchItem = {
  id: string
  kind: WatchTarget
  targetId: string
  name: string
  inApp: boolean
  email: boolean
  lastObservedOn: string | null
}
export type WatchEvent = {
  id: string
  watchId: string
  observedOn: string
  type: WatchType
  title: string
  before: string | null
  after: string | null
  notified: boolean
  readAt: string | null
}
export type WatchFeed = {
  events: WatchEvent[]
  days: number
  trendAllowed: boolean
  source: 'DEMO' | 'ETSY'
  demoAdvance: boolean
  asOf: string
  summary: { type: WatchType; count: number }[]
  unread: number
  nextCursor: string | null
}
export type WatchTrend = {
  observedOn: string
  price: WatchEvidence['price']
  sales: number | null
  demand: number | null
}
