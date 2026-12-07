import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { assistantTools } from '@sellerscope/shared'
import type {
  AssistantConnection,
  AssistantConversation,
  AssistantEvent,
  AssistantTool,
  AssistantTurn,
} from '@sellerscope/shared'
import { Button, Dialog, Notice, Skeleton } from '@sellerscope/ui'
import { useEffect, useRef, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { useAuth } from './auth'
import { formatCurrencyMinor } from './currency'
import type { useShopWorkspace } from './shops'
import './assistant.css'

const endpoint = '/assistant/conversations'
const connectionsPath = '/assistant/connections'
const toolLabels: Record<AssistantTool, string> = {
  search_products: 'Product search',
  get_keyword_metrics: 'Keyword estimates',
  find_shops: 'Shop lookup',
  get_shop_profit: 'Connected-shop profit',
  list_competitor_changes: 'Competitor changes',
  optimize_listing: 'Listing scores',
}

async function consume(
  stream: ReadableStream<Uint8Array>,
  onEvent: (event: AssistantEvent) => void,
) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return
      const lines = (pending + decoder.decode(value, { stream: true })).split(
        '\n',
      )
      pending = lines.pop() ?? ''
      for (const line of lines)
        if (line) onEvent(JSON.parse(line) as AssistantEvent)
    }
  } finally {
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

function Answer({ turn }: { turn: AssistantTurn }) {
  const { answer } = turn
  const currencyIndex = answer.columns.indexOf('Currency')
  const minorUnits = ' (minor units)'
  return (
    <article className="assistant-turn">
      <p className="assistant-question">
        <strong>You</strong> {turn.prompt}
      </p>
      <p>{answer.summary}</p>
      {answer.rows.length > 0 && (
        <div
          className="assistant-table"
          role="region"
          aria-label="Assistant data"
          tabIndex={0}
        >
          <table>
            <caption className="sr-only">
              Sources and metrics for this answer
            </caption>
            <thead>
              <tr>
                {answer.columns.map((column) => (
                  <th scope="col" key={column}>
                    {column.replace(minorUnits, '')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {answer.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => {
                    const currency = row[currencyIndex]
                    return (
                      <td key={j}>
                        {answer.columns[j].endsWith(minorUnits) &&
                        typeof currency === 'string' &&
                        cell !== null ? (
                          <span className="assistant-amount">
                            {formatCurrencyMinor(String(cell), currency)}
                          </span>
                        ) : (
                          (cell ?? 'Unavailable')
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {answer.sources.length > 0 && (
        <ul className="assistant-sources" aria-label="Sources">
          {answer.sources.map((source) => (
            <li key={source.path}>
              <Link to={source.path}>{source.label}</Link>
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}

export function SellerAssistant() {
  const auth = useAuth()
  const queryClient = useQueryClient()
  const { selected } = useOutletContext<ReturnType<typeof useShopWorkspace>>()
  const listKey = ['assistant-conversations', auth.user?.id]
  const list = useQuery({
    queryKey: listKey,
    queryFn: () => auth.request<AssistantConversation[]>(endpoint),
  })
  const [choice, setChoice] = useState('')
  const id = choice || list.data?.[0]?.id || ''
  const detailKey = ['assistant-conversation', auth.user?.id, id]
  const detail = useQuery({
    queryKey: detailKey,
    enabled: Boolean(id),
    queryFn: () =>
      auth.request<AssistantConversation & { turns: AssistantTurn[] }>(
        endpoint + '/' + id,
      ),
  })
  const [prompt, setPrompt] = useState('')
  const [status, setStatus] = useState('')
  const [draftAnswer, setDraftAnswer] = useState('')
  const [editing, setEditing] = useState<'rename' | 'delete' | null>(null)
  const [title, setTitle] = useState('')
  const [retry, setRetry] = useState<{
    id: string
    prompt: string
    key: string
    shopId?: string
  }>()
  const stream = useRef<AbortController | null>(null)
  const promptField = useRef<HTMLTextAreaElement>(null)
  useEffect(() => () => stream.current?.abort(), [])

  const manage = useMutation({
    mutationFn: async (action: 'new' | 'rename' | 'delete') => {
      if (action === 'new')
        return auth.request<AssistantConversation>(endpoint, { method: 'POST' })
      await auth.request(
        endpoint + '/' + id,
        action === 'rename'
          ? { method: 'PATCH', body: { title } }
          : { method: 'DELETE' },
      )
    },
    onSuccess: async (conversation, action) => {
      setEditing(null)
      await queryClient.invalidateQueries({ queryKey: listKey })
      if (action === 'delete') setChoice('')
      if (conversation) setChoice(conversation.id)
      if (action === 'rename')
        await queryClient.invalidateQueries({ queryKey: detailKey })
    },
  })
  const ask = useMutation({
    mutationFn: async (question: string) => {
      const active =
        id ||
        (
          await auth.request<AssistantConversation>(endpoint, {
            method: 'POST',
          })
        ).id
      setChoice(active)
      const request =
        retry?.id === active &&
        retry.prompt === question &&
        retry.shopId === selected?.id
          ? retry
          : {
              id: active,
              prompt: question,
              key: crypto.randomUUID(),
              shopId: selected?.id,
            }
      setRetry(request)
      setStatus('Connecting to the assistant…')
      setDraftAnswer('')
      const abort = new AbortController()
      stream.current = abort
      let received: AssistantTurn | undefined
      try {
        const body = {
          prompt: request.prompt,
          key: request.key,
          shopId: request.shopId,
        }
        const response = await auth.request<ReadableStream<Uint8Array>>(
          endpoint + '/' + active + '/turns',
          {
            method: 'POST',
            body,
            responseType: 'stream',
            signal: abort.signal,
          },
        )
        await consume(response, (event) => {
          switch (event.type) {
            case 'status':
              setStatus(event.text)
              break
            case 'delta':
              setDraftAnswer((text) => text + event.text)
              break
            case 'turn':
              received = event.turn
              break
            case 'error':
              throw new Error(event.message)
          }
        })
        if (!received)
          throw new Error(
            'The connection closed before the answer arrived. Try again.',
          )
        return active
      } finally {
        stream.current = null
        setStatus('')
        setDraftAnswer('')
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: listKey }),
          queryClient.invalidateQueries({
            queryKey: ['assistant-conversation', auth.user?.id, active],
          }),
          queryClient.invalidateQueries({
            queryKey: ['optimizer-credits', auth.user?.id],
          }),
        ])
      }
    },
    onSuccess: () => {
      setRetry(undefined)
      setPrompt('')
      promptField.current?.focus()
    },
  })
  const busy = ask.isPending || manage.isPending

  return (
    <>
      <div className="assistant-heading">
        <h1>Seller assistant</h1>
        <Link to="/app/settings/connections">Connect Claude / ChatGPT</Link>
      </div>
      <div className="assistant-layout">
        <aside className="assistant-panel" aria-label="Conversation history">
          <Button
            type="button"
            tone="outline"
            onClick={() => manage.mutate('new')}
            disabled={busy}
          >
            New conversation
          </Button>
          {list.isPending && <Skeleton label="Loading conversations" />}
          {list.isError && <Notice kind="alert">{list.error.message}</Notice>}
          <ul className="assistant-conversations">
            {list.data?.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  aria-current={entry.id === id ? 'true' : undefined}
                  disabled={busy}
                  onClick={() => {
                    setChoice(entry.id)
                    ask.reset()
                  }}
                >
                  {entry.title}
                </button>
              </li>
            ))}
          </ul>
        </aside>
        <section className="assistant-panel" aria-label="Conversation">
          {id && (
            <div className="assistant-heading">
              <h2>{detail.data?.title ?? 'Conversation'}</h2>
              <div className="assistant-actions">
                <Button
                  tone="quiet"
                  disabled={busy || !detail.data}
                  onClick={() => {
                    manage.reset()
                    setTitle(detail.data?.title ?? '')
                    setEditing('rename')
                  }}
                >
                  Rename
                </Button>
                <Button
                  tone="quiet"
                  disabled={busy || !detail.data}
                  onClick={() => {
                    manage.reset()
                    setEditing('delete')
                  }}
                >
                  Delete
                </Button>
              </div>
            </div>
          )}
          {id && detail.isPending && (
            <Skeleton label="Loading this conversation" />
          )}
          {detail.isError && (
            <Notice kind="alert">{detail.error.message}</Notice>
          )}
          {manage.isError && !editing && (
            <Notice kind="alert">{manage.error.message}</Notice>
          )}
          {detail.data?.turns.map((turn) => (
            <Answer key={turn.id} turn={turn} />
          ))}
          {(!id || detail.data?.turns.length === 0) && !ask.isPending && (
            <div className="assistant-actions" aria-label="Example questions">
              {[
                'Find products for ceramic mugs',
                'Keyword metrics for ceramic mug',
                'Show my shop profit',
                'Show competitor changes',
              ].map((example) => (
                <Button
                  key={example}
                  tone="outline"
                  onClick={() => {
                    setPrompt(example)
                    promptField.current?.focus()
                  }}
                >
                  {example}
                </Button>
              ))}
            </div>
          )}
          {ask.isPending && (
            <p role="status">{status || 'Loading your answer…'}</p>
          )}
          {draftAnswer && <p>{draftAnswer}</p>}
          {ask.isError && <Notice kind="alert">{ask.error.message}</Notice>}
          <form
            className="assistant-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!busy && prompt.trim().length >= 2) ask.mutate(prompt.trim())
            }}
          >
            <label htmlFor="assistant-prompt">
              Ask about your Etsy business
            </label>
            <textarea
              id="assistant-prompt"
              ref={promptField}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              maxLength={1000}
              rows={3}
              disabled={busy}
              required
            />
            <div className="assistant-actions">
              <Button type="submit" disabled={busy || prompt.trim().length < 2}>
                Send
              </Button>
              {ask.isPending && (
                <Button
                  type="button"
                  tone="quiet"
                  onClick={() => stream.current?.abort()}
                >
                  Stop
                </Button>
              )}
            </div>
          </form>
        </section>
      </div>
      <Dialog
        title={
          editing === 'delete' ? 'Delete conversation?' : 'Rename conversation'
        }
        description={
          editing === 'delete'
            ? 'This removes the conversation and its messages.'
            : 'Enter a title for this conversation.'
        }
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open && !manage.isPending) setEditing(null)
        }}
      >
        <form
          className="assistant-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (editing) manage.mutate(editing)
          }}
        >
          {editing === 'rename' ? (
            <>
              <label htmlFor="assistant-title">Conversation title</label>
              <input
                id="assistant-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={80}
                required
              />
            </>
          ) : null}
          {manage.isError && (
            <Notice kind="alert">{manage.error.message}</Notice>
          )}
          <div className="assistant-actions">
            <Button
              type="button"
              tone="outline"
              disabled={manage.isPending}
              onClick={() => setEditing(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={manage.isPending}>
              {editing === 'delete' ? 'Delete conversation' : 'Save title'}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  )
}

export function AssistantConnections() {
  const auth = useAuth()
  const queryClient = useQueryClient()
  const key = ['assistant-connections', auth.user?.id]
  const list = useQuery({
    queryKey: key,
    queryFn: () => auth.request<AssistantConnection[]>(connectionsPath),
  })
  const [label, setLabel] = useState('')
  const [scopes, setScopes] = useState<AssistantTool[]>([])
  const [issued, setIssued] = useState<
    AssistantConnection & { token: string }
  >()
  const [notice, setNotice] = useState('')
  const address = location.origin + '/api/v1/mcp'
  const add = useMutation({
    mutationFn: () =>
      auth.request<AssistantConnection & { token: string }>(connectionsPath, {
        method: 'POST',
        body: { label, scopes },
      }),
    onSuccess: async (result) => {
      setIssued(result)
      setLabel('')
      setNotice('')
      await queryClient.invalidateQueries({ queryKey: key })
    },
  })
  const revoke = useMutation({
    mutationFn: (id: string) =>
      auth.request(connectionsPath + '/' + id, { method: 'DELETE' }),
    onSuccess: async (_, id) => {
      if (issued?.id === id) setIssued(undefined)
      setNotice('Token revoked.')
      await queryClient.invalidateQueries({ queryKey: key })
    },
  })
  const test = useMutation({
    mutationFn: async (token: string) => {
      const response = await fetch(address, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/json, text/event-stream',
          'Content-Type': 'application/json',
          'MCP-Protocol-Version': '2025-06-18',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) throw new Error('Could not connect with this token.')
      const payload = (await response.json()) as {
        result?: { tools?: unknown[] }
      }
      if (!Array.isArray(payload.result?.tools))
        throw new Error('The server did not return a tool list.')
      return payload.result.tools.length
    },
    onSuccess: (count) =>
      setNotice(
        `Connected. ${count} ${count === 1 ? 'tool' : 'tools'} available.`,
      ),
  })

  return (
    <>
      <h1>Connect Claude / ChatGPT</h1>
      <section
        className="assistant-panel assistant-form"
        aria-labelledby="connection-info"
      >
        <h2 id="connection-info">Connection details</h2>
        <p>
          Use Streamable HTTP in a client that supports custom Bearer
          authorization. Paste the endpoint into the client and send the token
          in its Authorization header.
        </p>
        <label htmlFor="assistant-endpoint">MCP endpoint</label>
        <input id="assistant-endpoint" value={address} readOnly />
      </section>
      <section
        className="assistant-panel assistant-form"
        aria-labelledby="create-token"
      >
        <h2 id="create-token">Create a connection token</h2>
        <form
          className="assistant-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (!add.isPending && scopes.length) add.mutate()
          }}
        >
          <label htmlFor="assistant-label">Token name</label>
          <input
            id="assistant-label"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            maxLength={80}
            required
          />
          <fieldset className="assistant-scopes">
            <legend>Allowed tools</legend>
            {assistantTools.map((tool) => (
              <label key={tool}>
                <input
                  type="checkbox"
                  checked={scopes.includes(tool)}
                  onChange={(event) => {
                    setScopes((items) =>
                      event.target.checked
                        ? [...items, tool]
                        : items.filter((entry) => entry !== tool),
                    )
                  }}
                />{' '}
                {toolLabels[tool]}
              </label>
            ))}
          </fieldset>
          <div>
            <Button type="submit" disabled={add.isPending || !scopes.length}>
              Generate token
            </Button>
          </div>
        </form>
        {add.isError && <Notice kind="alert">{add.error.message}</Notice>}
        {issued && (
          <div className="assistant-form">
            <p>Copy this token now. It expires after 90 days.</p>
            <label htmlFor="assistant-token">Authorization header</label>
            <input
              id="assistant-token"
              value={'Bearer ' + issued.token}
              readOnly
            />
            <div className="assistant-actions">
              <Button
                tone="outline"
                onClick={() => {
                  void navigator.clipboard
                    .writeText('Bearer ' + issued.token)
                    .then(
                      () => setNotice('Authorization header copied.'),
                      () =>
                        setNotice(
                          'Select and copy the authorization header from the field.',
                        ),
                    )
                }}
              >
                Copy authorization
              </Button>
              <Button
                tone="outline"
                disabled={test.isPending}
                onClick={() => {
                  setNotice('')
                  test.mutate(issued.token)
                }}
              >
                Test connection
              </Button>
              <Button
                tone="quiet"
                onClick={() => {
                  test.reset()
                  setIssued(undefined)
                }}
              >
                Hide token
              </Button>
            </div>
          </div>
        )}
        {test.isError && <Notice kind="alert">{test.error.message}</Notice>}
        {notice && <Notice>{notice}</Notice>}
      </section>
      <section className="assistant-panel" aria-labelledby="active-tokens">
        <h2 id="active-tokens">Active tokens</h2>
        {list.isPending && <Skeleton label="Loading tokens" />}
        {list.isError && <Notice kind="alert">{list.error.message}</Notice>}
        {revoke.isError && <Notice kind="alert">{revoke.error.message}</Notice>}
        {list.data?.length === 0 && <p>No active tokens.</p>}
        <ul className="assistant-token-list">
          {list.data?.map((token) => (
            <li key={token.id}>
              <div>
                <strong>{token.label}</strong>
                <p>{token.scopes.map((tool) => toolLabels[tool]).join(', ')}</p>
              </div>
              <Button
                tone="quiet"
                aria-label={'Revoke ' + token.label}
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(token.id)}
              >
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
