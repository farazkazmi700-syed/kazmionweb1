import { Button, Dialog, EmptyState, Notice, Skeleton } from '@sellerscope/ui'
import { keywordCountries, keywordLanguages } from '@sellerscope/shared'
import type {
  KeywordOptions,
  KeywordSearch,
  KeywordResults,
} from '@sellerscope/shared'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Folder, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from './auth'
import { parameters, useKeywordLibrary } from './keyword-ui'

type Edit = { type: 'folder' | 'list' | 'search'; id?: string }
type Confirm = { path: string; label: string }
export function KeywordLibraryPage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const { query, mutation } = useKeywordLibrary()
  const options = useQuery({
    queryKey: ['keyword-options'],
    queryFn: () => auth.request<KeywordOptions>('/keywords/options'),
  })
  const [edit, setEdit] = useState<Edit | null>(null)
  const [name, setName] = useState('')
  const [folder, setFolder] = useState('')
  const [bulk, setBulk] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [scope, setScope] = useState({
    country: 'US',
    language: 'en',
    category: 'all',
  })
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [dragged, setDragged] = useState<{
    listId: string
    keywordId: string
  } | null>(null)
  const [dragTarget, setDragTarget] = useState<string | null>(null)
  const lists = query.data?.lists ?? []
  const folders = query.data?.folders ?? []
  const editName = (
    type: Edit['type'],
    id?: string,
    value = '',
    folderId?: string | null,
  ) => {
    mutation.reset()
    setName(value)
    setFolder(folderId ?? '')
    setEdit({ type, id })
  }
  const move = (listId: string, keywordId: string, destination: string) => {
    if (destination === listId || !destination) return
    mutation.mutate({
      path: '/keyword-lists/' + listId + '/move',
      options: { method: 'POST', body: { keywordId, destination } },
    })
  }
  const remove = (path: string, label: string) => {
    mutation.reset()
    setConfirm({ path, label })
  }
  const words = text
    .split(/[\n,]+/)
    .map((word) => word.trim())
    .filter(Boolean)
  const renderGroup = (folderId: string | null) =>
    lists
      .filter((list) => list.folderId === folderId)
      .map((list) => (
        <article
          className={
            'keyword-list-card' +
            (dragTarget === list.id ? ' keyword-drop-active' : '')
          }
          key={list.id}
          onDragOver={(e) => {
            if (dragged?.listId !== list.id) {
              e.preventDefault()
              setDragTarget(list.id)
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null))
              setDragTarget(null)
          }}
          onDrop={(e) => {
            e.preventDefault()
            if (dragged) move(dragged.listId, dragged.keywordId, list.id)
            setDragged(null)
            setDragTarget(null)
          }}
        >
          <div className="keyword-table-heading">
            <h3>{list.name}</h3>
            <div className="keyword-controls">
              <Button
                tone="quiet"
                onClick={() => {
                  mutation.reset()
                  setText('')
                  setBulk(list.id)
                }}
              >
                Bulk add
              </Button>
              <Button
                tone="quiet"
                aria-label={'Edit ' + list.name}
                onClick={() =>
                  editName('list', list.id, list.name, list.folderId)
                }
              >
                Edit
              </Button>
              <Button
                tone="quiet"
                aria-label={'Delete ' + list.name}
                onClick={() => remove('/keyword-lists/' + list.id, list.name)}
              >
                Delete
              </Button>
            </div>
          </div>
          {!list.items.length && <p className="muted">No keywords saved.</p>}
          <ul className="keyword-items">
            {list.items.map((item) => (
              <li
                key={item.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', item.keyword)
                  e.dataTransfer.effectAllowed = 'move'
                  setDragged({ listId: list.id, keywordId: item.id })
                }}
                onDragEnd={() => {
                  setDragged(null)
                  setDragTarget(null)
                }}
              >
                <Link to={'/app/keywords/' + item.id}>{item.keyword}</Link>
                <small>{item.locale.replace(':', ' · ')}</small>
                {lists.length > 1 && (
                  <select
                    aria-label={'Move ' + item.keyword + ' to list'}
                    value=""
                    onChange={(e) => move(list.id, item.id, e.target.value)}
                  >
                    <option value="">Move to…</option>
                    {lists
                      .filter((entry) => entry.id !== list.id)
                      .map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.name}
                        </option>
                      ))}
                  </select>
                )}
                <Button
                  tone="quiet"
                  aria-label={'Remove ' + item.keyword + ' from ' + list.name}
                  onClick={() =>
                    mutation.mutate({
                      path: '/keyword-lists/' + list.id + '/items/' + item.id,
                      options: { method: 'DELETE' },
                    })
                  }
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        </article>
      ))
  return (
    <div className="keyword-workspace">
      <Link to="/app/keywords" className="back-link">
        <ArrowLeft size={16} aria-hidden /> Back to Keyword Finder
      </Link>
      <div className="keyword-page-heading">
        <div>
          <p className="eyebrow">Research</p>
          <h1>Keyword library</h1>
          <p className="muted">
            Organize terms, saved searches, and tracked keywords.
          </p>
        </div>
        <div className="keyword-controls">
          <Button tone="outline" onClick={() => editName('folder')}>
            <Folder size={16} aria-hidden /> New folder
          </Button>
          <Button onClick={() => editName('list')}>
            <Plus size={16} aria-hidden /> New list
          </Button>
        </div>
      </div>
      {query.isPending && <Skeleton label="Loading keyword library" />}
      {query.isError && <Notice kind="alert">{query.error.message}</Notice>}
      {mutation.isError && !edit && !bulk && !confirm && (
        <Notice kind="alert">{mutation.error.message}</Notice>
      )}
      {query.data && (
        <>
          <section className="keyword-results keyword-panel">
            <h2>Lists</h2>
            {!lists.length && !folders.length && (
              <EmptyState title="No lists yet">
                Create a list to save research by product or niche.
              </EmptyState>
            )}
            {renderGroup(null)}
            {folders.map((entry) => (
              <section key={entry.id} className="keyword-folder">
                <div className="keyword-table-heading">
                  <h3>
                    <Folder size={17} aria-hidden /> {entry.name}
                  </h3>
                  <div className="keyword-controls">
                    <Button
                      tone="quiet"
                      aria-label={'Rename ' + entry.name}
                      onClick={() => editName('folder', entry.id, entry.name)}
                    >
                      Rename
                    </Button>
                    <Button
                      tone="quiet"
                      aria-label={'Delete ' + entry.name}
                      onClick={() =>
                        remove('/keyword-folders/' + entry.id, entry.name)
                      }
                    >
                      Delete
                    </Button>
                  </div>
                </div>
                {renderGroup(entry.id)}
                {!lists.some((list) => list.folderId === entry.id) && (
                  <p className="muted">No lists in this folder.</p>
                )}
              </section>
            ))}
          </section>
          <div className="keyword-detail-grid">
            <section className="keyword-results keyword-panel">
              <h2>Saved searches</h2>
              {!query.data.saved.length && (
                <p className="muted">No saved searches.</p>
              )}
              <ul className="keyword-items">
                {query.data.saved.map((entry) => (
                  <li key={entry.id}>
                    <strong>{entry.name}</strong>
                    <Button
                      tone="outline"
                      disabled={mutation.isPending}
                      aria-label={'Run ' + entry.name}
                      onClick={() =>
                        mutation.mutate(
                          {
                            path: '/saved-keyword-searches/' + entry.id,
                            options: { method: 'GET' },
                          },
                          {
                            onSuccess: (result) =>
                              navigate(
                                '/app/keywords?' +
                                  parameters(
                                    (
                                      result as {
                                        parameters: KeywordSearch
                                        result: KeywordResults
                                      }
                                    ).parameters,
                                  ),
                              ),
                          },
                        )
                      }
                    >
                      Run
                    </Button>
                    <Button
                      tone="quiet"
                      aria-label={'Rename ' + entry.name}
                      onClick={() => editName('search', entry.id, entry.name)}
                    >
                      Rename
                    </Button>
                    <Button
                      tone="quiet"
                      aria-label={'Delete ' + entry.name}
                      onClick={() =>
                        remove(
                          '/saved-keyword-searches/' + entry.id,
                          entry.name,
                        )
                      }
                    >
                      Delete
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
            <section className="keyword-results keyword-panel">
              <h2>Tracked keywords</h2>
              {!query.data.tracked.length && (
                <p className="muted">No tracked keywords.</p>
              )}
              <ul className="keyword-items">
                {query.data.tracked.map((entry) => (
                  <li key={entry.id}>
                    <Link to={'/app/keywords/' + entry.id}>
                      {entry.keyword}
                    </Link>
                    <Button
                      tone="quiet"
                      onClick={() =>
                        mutation.mutate({
                          path: '/keywords/' + entry.id + '/tracking',
                          options: { method: 'PUT', body: { enabled: false } },
                        })
                      }
                    >
                      Stop tracking
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
      <Dialog
        open={Boolean(edit)}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setEdit(null)
        }}
        title={(edit?.id ? 'Edit ' : 'New ') + (edit?.type ?? 'list')}
        description="Choose a name for your keyword library."
      >
        <label className="keyword-dialog-label">
          {edit?.type === 'folder'
            ? 'Folder name'
            : edit?.type === 'search'
              ? 'Search name'
              : 'List name'}
          <input
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {edit?.type === 'list' && (
          <label className="keyword-dialog-label">
            Folder
            <select value={folder} onChange={(e) => setFolder(e.target.value)}>
              <option value="">No folder</option>
              {folders.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {mutation.isError && (
          <Notice kind="alert">{mutation.error.message}</Notice>
        )}
        <div className="dialog-actions">
          <Button tone="outline" onClick={() => setEdit(null)}>
            Cancel
          </Button>
          <Button
            disabled={!name.trim() || mutation.isPending}
            onClick={() =>
              edit &&
              mutation.mutate(
                {
                  path:
                    (edit.type === 'search'
                      ? '/saved-keyword-searches'
                      : '/keyword-' +
                        (edit.type === 'folder' ? 'folders' : 'lists')) +
                    (edit.id ? '/' + edit.id : ''),
                  options: {
                    method: edit.id ? 'PATCH' : 'POST',
                    body: {
                      name,
                      ...(edit.type === 'list'
                        ? { folderId: folder || null }
                        : {}),
                    },
                  },
                },
                { onSuccess: () => setEdit(null) },
              )
            }
          >
            {edit?.id ? 'Save changes' : 'Create'}
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={bulk !== null}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setBulk(null)
        }}
        title="Bulk add keywords"
        description="Paste up to 30 keywords, one per line or separated by commas."
      >
        <label className="keyword-dialog-label">
          Keywords
          <textarea
            value={text}
            maxLength={3500}
            rows={5}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className="keyword-filter-grid">
          <label>
            Country
            <select
              value={scope.country}
              onChange={(e) => setScope({ ...scope, country: e.target.value })}
            >
              {Object.entries(keywordCountries).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Language
            <select
              value={scope.language}
              onChange={(e) => setScope({ ...scope, language: e.target.value })}
            >
              {Object.entries(keywordLanguages).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Category
            <select
              value={scope.category}
              onChange={(e) => setScope({ ...scope, category: e.target.value })}
            >
              <option value="all">All categories</option>
              {options.data?.categories.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {mutation.isError && (
          <Notice kind="alert">{mutation.error.message}</Notice>
        )}
        <div className="dialog-actions">
          <Button tone="outline" onClick={() => setBulk(null)}>
            Cancel
          </Button>
          <Button
            disabled={!words.length || words.length > 30 || mutation.isPending}
            onClick={() =>
              mutation.mutate(
                {
                  path: '/keyword-lists/' + bulk + '/bulk',
                  options: {
                    method: 'POST',
                    body: { ...scope, keywords: words },
                  },
                },
                { onSuccess: () => setBulk(null) },
              )
            }
          >
            Add keywords
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setConfirm(null)
        }}
        title="Delete library entry?"
        description={confirm?.label ?? ''}
      >
        {mutation.isError && (
          <Notice kind="alert">{mutation.error.message}</Notice>
        )}
        <div className="dialog-actions">
          <Button tone="outline" onClick={() => setConfirm(null)}>
            Cancel
          </Button>
          <Button
            disabled={mutation.isPending}
            onClick={() =>
              confirm &&
              mutation.mutate(
                { path: confirm.path, options: { method: 'DELETE' } },
                { onSuccess: () => setConfirm(null) },
              )
            }
          >
            Delete
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
