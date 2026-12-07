import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { scoreOptimizer } from '@sellerscope/shared'
import type {
  OptimizerAnalysis,
  OptimizerCredits,
  OptimizerScores,
  RewriteResult,
} from '@sellerscope/shared'
import { Button, Input, Notice, Select } from '@sellerscope/ui'
import { Check, Copy, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import { track } from './telemetry'
import { useAuth } from './auth'

const criteria = [
  ['title', 'Title'],
  ['tags', 'Tags'],
  ['description', 'Description'],
  ['images', 'Images'],
] as const

function Scorecard({
  label,
  scores,
}: {
  label: string
  scores: OptimizerScores
}) {
  return (
    <section className="phase5-scorecard" aria-label={label}>
      <h3>
        {label}{' '}
        <strong>
          {scores.overall}
          <small> / 100</small>
        </strong>
      </h3>
      {criteria.map(([key, title]) => (
        <details key={key}>
          <summary>
            {title} <span>{scores[key].score} / 100</span>
          </summary>
          <ul>
            {scores[key].checks.map((check) => (
              <li key={check.label}>
                {check.passed ? 'Pass' : 'Needs work'} · {check.label}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  )
}

function DraftEditor({ analysis }: { analysis: OptimizerAnalysis }) {
  const auth = useAuth()
  const queries = useQueryClient()
  const creditsKey = ['optimizer-credits', auth.user?.id]
  const credits = useQuery({
    queryKey: creditsKey,
    queryFn: () => auth.request<OptimizerCredits>('/optimizer/credits'),
  })
  const [draft, setDraft] = useState(analysis.draft)
  const [tagText, setTagText] = useState(analysis.draft.tags.join(', '))
  const [copy, setCopy] = useState('')
  const [rewriteKey, setRewriteKey] = useState<{ title: string; id: string }>()
  const setTags = (text: string) => {
    setTagText(text)
    setDraft((previous) => ({
      ...previous,
      tags: text
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 50),
    }))
  }
  const rewrite = useMutation({
    mutationFn: (requestKey: string) =>
      auth.request<RewriteResult>('/optimizer/rewrite', {
        method: 'POST',
        body: { requestKey, title: draft.title, keyword: analysis.keyword },
      }),
    onSettled: () => queries.invalidateQueries({ queryKey: creditsKey }),
  })
  const generate = () => {
    const id =
      rewrite.isError && rewriteKey?.title === draft.title
        ? rewriteKey.id
        : crypto.randomUUID()
    setRewriteKey({ title: draft.title, id })
    rewrite.mutate(id)
  }
  const copyDraft = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopy(label + ' copied.')
    } catch {
      setCopy('Clipboard unavailable. Select and copy the draft text manually.')
    }
  }
  const score = scoreOptimizer(draft, analysis.keyword)
  return (
    <>
      <section
        className="keyword-panel phase5-panel"
        aria-label="Before and after"
      >
        <div className="keyword-page-heading">
          <div>
            <h2>Before and after</h2>
            <p className="muted">
              Focus phrase <strong>{analysis.keyword}</strong> ·{' '}
              {analysis.source === 'OWNED'
                ? 'Connected shop'
                : analysis.source === 'DEMO'
                  ? 'Demo listing'
                  : 'Etsy Open API'}
            </p>
          </div>
        </div>
        <div className="phase5-split">
          <div className="phase5-column">
            <Scorecard label="Original score" scores={analysis.scores} />
            <h3>{analysis.draft.title}</h3>
            {!!analysis.draft.tags.length && (
              <p className="muted phase5-wrap">
                {analysis.draft.tags.join(' · ')}
              </p>
            )}
            <p className="phase5-description">
              {analysis.draft.description ?? 'Description unavailable'}
            </p>
            <p className="muted">
              {analysis.draft.imageCount === null
                ? 'Image count unavailable'
                : analysis.draft.imageCount + ' images'}
            </p>
          </div>
          <div className="phase5-column">
            <Scorecard label="Draft score" scores={score} />
            <Input
              id="draft-title"
              label="Draft title"
              maxLength={600}
              value={draft.title}
              onChange={(event) =>
                setDraft({ ...draft, title: event.target.value })
              }
            />
            <Input
              id="draft-tags"
              label="Draft tags (comma separated)"
              maxLength={3000}
              value={tagText}
              onChange={(event) => setTags(event.target.value)}
            />
            <div className="ss-field">
              <label htmlFor="draft-description">Draft description</label>
              <textarea
                id="draft-description"
                rows={4}
                maxLength={14000}
                value={draft.description ?? ''}
                onChange={(event) =>
                  setDraft({ ...draft, description: event.target.value })
                }
              />
            </div>
            <Input
              id="draft-images"
              type="number"
              label="Draft image count"
              min={0}
              max={50}
              value={draft.imageCount ?? ''}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  imageCount:
                    event.target.value === ''
                      ? null
                      : Math.min(
                          50,
                          Math.max(0, Math.trunc(Number(event.target.value))),
                        ),
                })
              }
            />
            <div className="keyword-controls">
              <Button
                tone="outline"
                onClick={() => void copyDraft(draft.title, 'Title')}
              >
                <Copy size={16} aria-hidden /> Copy title
              </Button>
              <Button
                tone="outline"
                onClick={() => void copyDraft(draft.tags.join(', '), 'Tags')}
              >
                Copy tags
              </Button>
              <Button
                tone="outline"
                disabled={!draft.description}
                onClick={() =>
                  void copyDraft(draft.description ?? '', 'Description')
                }
              >
                Copy description
              </Button>
            </div>
            <p className="muted" role="status">
              {copy}
            </p>
          </div>
        </div>
      </section>
      <section className="keyword-panel phase5-panel">
        <h2>Keyword ideas</h2>
        <p className="muted">
          Suggestions are ranked from sampled listings. The score lift applies
          to the optimizer checklist.
        </p>
        {analysis.suggestions.length ? (
          <ul className="phase5-list">
            {analysis.suggestions.map(({ term, benefit, scoreGain }) => {
              const added = draft.tags.some((tag) => tag.toLowerCase() === term)
              const canTag = Array.from(term).length <= 20
              const gain =
                scoreOptimizer(
                  { ...draft, tags: [...draft.tags, term] },
                  analysis.keyword,
                ).overall - score.overall
              return (
                <li key={term}>
                  <div>
                    <strong>{term}</strong>
                    <p className="muted">
                      {benefit}
                      {scoreGain !== null &&
                      !added &&
                      draft.tags.length < 13 &&
                      gain > 0
                        ? ' +' + gain + ' score points.'
                        : ''}
                    </p>
                  </div>
                  {canTag && (
                    <Button
                      tone="outline"
                      disabled={added || draft.tags.length >= 13}
                      onClick={() => setTags([...draft.tags, term].join(', '))}
                    >
                      {added ? (
                        <>
                          <Check size={16} aria-hidden /> Added
                        </>
                      ) : (
                        'Add tag'
                      )}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="muted">
            The sample produced no missing phrases for this listing.
          </p>
        )}
      </section>
      <section className="keyword-panel phase5-panel">
        <div className="keyword-page-heading">
          <div>
            <h2>Title rewrites</h2>
            <p className="muted">
              {credits.data
                ? credits.data.remaining +
                  ' of ' +
                  credits.data.limit +
                  ' weekly credits · ' +
                  (credits.data.source === 'DEMO'
                    ? 'Demo suggestions'
                    : 'OpenAI')
                : 'Loading AI credits…'}
            </p>
          </div>
          <Button
            disabled={
              rewrite.isPending ||
              !credits.data?.remaining ||
              draft.title.trim().length < 3
            }
            onClick={generate}
          >
            <Sparkles size={17} aria-hidden />
            {rewrite.isPending ? 'Generating…' : 'Generate 3 titles'}
          </Button>
        </div>
        {credits.isError && (
          <Notice kind="alert">{credits.error.message}</Notice>
        )}
        {rewrite.isError && (
          <Notice kind="alert">{rewrite.error.message}</Notice>
        )}
        {rewrite.data && (
          <ul className="phase5-list">
            {rewrite.data.variants.map((variant) => (
              <li key={variant.title}>
                <div>
                  <strong>{variant.title}</strong>
                  <p className="muted">{variant.rationale}</p>
                </div>
                <Button
                  tone="outline"
                  onClick={() =>
                    setDraft((value) => ({ ...value, title: variant.title }))
                  }
                >
                  Use in draft
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

export function ListingOptimizer() {
  const auth = useAuth()
  const [params] = useSearchParams()
  const { selected } = useOutletContext<{
    selected?: { id: string; name: string }
  }>()
  const initialReference = params.get('reference') ?? ''
  const [kind, setKind] = useState<'owned' | 'public'>(
    initialReference || !selected ? 'public' : 'owned',
  )
  const [reference, setReference] = useState(initialReference)
  const [keyword, setKeyword] = useState('')
  const [listing, setListing] = useState('')
  const own = useQuery({
    queryKey: ['keyword-shop-listings', auth.user?.id, selected?.id],
    queryFn: () =>
      auth.request<{ id: string; title: string }[]>(
        '/keyword-shop-listings/' + selected?.id,
      ),
    enabled: Boolean(selected?.id) && kind === 'owned',
  })
  const selectedListing = own.data?.some(({ id }) => id === listing)
    ? listing
    : ''
  const analysis = useMutation({
    onSuccess: () => track('listing_optimization_completed'),
    mutationFn: () =>
      auth.request<OptimizerAnalysis>('/optimizer/analyze', {
        method: 'POST',
        body: {
          ...(kind === 'owned'
            ? { kind, id: selectedListing }
            : { kind, reference: reference.trim() }),
          keyword: keyword.trim() || undefined,
        },
      }),
  })
  return (
    <div className="keyword-workspace">
      <header className="keyword-page-heading">
        <div>
          <h1>Listing Optimizer</h1>
          <p className="muted">
            Find gaps in your Etsy listing and preview changes before copying
            them.
          </p>
        </div>
      </header>
      <form
        className="keyword-panel phase5-panel"
        onSubmit={(event) => {
          event.preventDefault()
          analysis.mutate()
        }}
      >
        <div className="phase5-form">
          <Select
            id="optimization-source"
            label="Listing source"
            value={kind}
            onChange={(event) =>
              setKind(event.target.value === 'owned' ? 'owned' : 'public')
            }
          >
            <option value="owned">Connected shop</option>
            <option value="public">Listing URL or ID</option>
          </Select>
          {kind === 'owned' ? (
            <Select
              id="optimization-listing"
              label="Owned listing"
              value={selectedListing}
              onChange={(event) => setListing(event.target.value)}
              disabled={!own.data?.length}
              required
            >
              <option value="">
                {own.isFetching ? 'Loading listings…' : 'Select a listing'}
              </option>
              {own.data?.map(({ id, title }) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              id="optimization-reference"
              label="Etsy listing URL or ID"
              placeholder="https://www.etsy.com/listing/123 or demo-1"
              required
              maxLength={600}
              value={reference}
              onChange={(event) => setReference(event.target.value)}
            />
          )}
          <Input
            id="optimization-keyword"
            label="Focus phrase (optional)"
            placeholder="e.g. botanical stationery"
            minLength={2}
            maxLength={100}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
          <Button
            type="submit"
            disabled={
              analysis.isPending ||
              (kind === 'owned' ? !selectedListing : !reference.trim())
            }
          >
            {analysis.isPending ? 'Analyzing…' : 'Analyze listing'}
          </Button>
        </div>
        {kind === 'owned' && !selected && (
          <p className="muted">
            Choose an active shop or <Link to="/app/shops">connect a shop</Link>
            .
          </p>
        )}
        {kind === 'owned' && own.data?.length === 0 && (
          <p className="muted">
            No synced listings are available for this shop yet.
          </p>
        )}
        {own.isError && kind === 'owned' && (
          <Notice kind="alert">{own.error.message}</Notice>
        )}
        {analysis.isError && (
          <Notice kind="alert">{analysis.error.message}</Notice>
        )}
      </form>
      {analysis.data && (
        <DraftEditor key={analysis.submittedAt} analysis={analysis.data} />
      )}
    </div>
  )
}
