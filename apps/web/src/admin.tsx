import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { planNames, plans } from '@sellerscope/shared'
import type { PlanName } from '@sellerscope/shared'
import { Button, Input, Notice, Select, Skeleton } from '@sellerscope/ui'
import { useState } from 'react'
import { useAuth } from './auth'
import './account-controls.css'

type Account = {
  id: string
  email: string
  role: string
  plan: PlanName
  planOverride: PlanName | null
}
type Operations = {
  database: string
  redis: string
  queue: Record<string, number> | null
  providers: Record<string, string>
  flags: Record<string, boolean>
}
type Audit = {
  id: string
  actorId: string | null
  subjectId: string | null
  action: string
  detail: string
  createdAt: string
}
const flagNames: Record<string, string> = {
  paid_checkout: 'Paid checkout',
  seller_assistant: 'Seller assistant',
}

export function Admin() {
  const auth = useAuth()
  const queries = useQueryClient()
  const id = auth.user?.id
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const accountsKey = ['admin-users', id, search]
  const opsKey = ['admin-ops', id]
  const auditKey = ['admin-audit', id]
  const accounts = useQuery({
    queryKey: accountsKey,
    enabled: search.length >= 2,
    queryFn: () =>
      auth.request<Account[]>('/admin/users?q=' + encodeURIComponent(search)),
  })
  const operations = useQuery({
    queryKey: opsKey,
    queryFn: () => auth.request<Operations>('/admin/operations'),
  })
  const audit = useQuery({
    queryKey: auditKey,
    queryFn: () => auth.request<Audit[]>('/admin/audit'),
  })
  const update = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) =>
      auth.request(path, { method: 'PATCH', body }),
    onSuccess: () =>
      Promise.all([
        queries.invalidateQueries({ queryKey: accountsKey }),
        queries.invalidateQueries({ queryKey: opsKey }),
        queries.invalidateQueries({ queryKey: auditKey }),
      ]),
  })
  return (
    <>
      <h1>Admin</h1>
      {update.isError && <Notice kind="alert">{update.error.message}</Notice>}
      <section className="account-panel" aria-labelledby="admin-accounts">
        <h2 id="admin-accounts">User accounts</h2>
        <form
          className="account-form"
          onSubmit={(event) => {
            event.preventDefault()
            setSearch(draft.trim())
          }}
        >
          <Input
            id="admin-user-search"
            label="Search by email"
            type="search"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            minLength={2}
            maxLength={120}
            required
          />
          <div>
            <Button disabled={draft.trim().length < 2 || accounts.isFetching}>
              Search users
            </Button>
          </div>
        </form>
        {accounts.isError && (
          <Notice kind="alert">{accounts.error.message}</Notice>
        )}
        {accounts.isSuccess && accounts.data.length === 0 && (
          <p>No matching accounts.</p>
        )}
        {accounts.data?.map((account) => (
          <div className="account-actions" key={account.id}>
            <p>
              {account.email} · {plans[account.plan].name} · {account.role}
            </p>
            <Select
              id={'plan-' + account.id}
              label={'Plan override for ' + account.email}
              value={chosen[account.id] ?? account.planOverride ?? ''}
              onChange={(event) =>
                setChosen((current) => ({
                  ...current,
                  [account.id]: event.target.value,
                }))
              }
            >
              <option value="">Use subscription plan</option>
              {planNames.map((plan) => (
                <option key={plan} value={plan}>
                  {plans[plan].name}
                </option>
              ))}
            </Select>
            <Button
              tone="outline"
              disabled={update.isPending || chosen[account.id] === undefined}
              onClick={() =>
                update.mutate({
                  path: '/admin/users/' + account.id + '/plan',
                  body: { plan: chosen[account.id] || null },
                })
              }
            >
              Save override
            </Button>
          </div>
        ))}
      </section>
      <section className="account-panel" aria-labelledby="admin-ops">
        <h2 id="admin-ops">Operations</h2>
        {operations.isPending && <Skeleton label="Loading operations" />}
        {operations.isError && (
          <Notice kind="alert">{operations.error.message}</Notice>
        )}
        {operations.data && (
          <>
            <p>
              PostgreSQL: {operations.data.database}. Redis:{' '}
              {operations.data.redis}.
            </p>
            <h3>Shop sync queue</h3>
            <p>
              {operations.data.queue
                ? Object.entries(operations.data.queue)
                    .map(([name, count]) => name + ' ' + count)
                    .join(', ')
                : 'Queue unavailable'}
            </p>
            <h3>Provider status</h3>
            <ul>
              {Object.entries(operations.data.providers).map(
                ([name, status]) => (
                  <li key={name}>
                    {name}: {status}
                  </li>
                ),
              )}
            </ul>
            <h3>Feature flags</h3>
            <div className="account-form">
              {Object.entries(operations.data.flags).map(([key, enabled]) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={enabled}
                    disabled={update.isPending}
                    onChange={(event) =>
                      update.mutate({
                        path: '/admin/flags/' + key,
                        body: { enabled: event.target.checked },
                      })
                    }
                  />{' '}
                  {flagNames[key] ?? key}
                </label>
              ))}
            </div>
          </>
        )}
      </section>
      <section className="account-panel" aria-labelledby="admin-audit">
        <h2 id="admin-audit">Recent administrative changes</h2>
        {audit.isPending && <Skeleton label="Loading audit history" />}
        {audit.isError && <Notice kind="alert">{audit.error.message}</Notice>}
        {audit.data?.length === 0 && <p>No recorded changes.</p>}
        <ul>
          {audit.data?.map((entry) => (
            <li key={entry.id}>
              {new Date(entry.createdAt).toISOString()} ·{' '}
              {entry.action.replaceAll('_', ' ')} · {entry.detail}
              {entry.subjectId ? ' · ' + entry.subjectId : ''}
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
