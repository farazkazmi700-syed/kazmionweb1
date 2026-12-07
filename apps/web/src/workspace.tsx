import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BarChart3,
  Bell,
  Sparkles,
  ChevronDown,
  Compass,
  PackageSearch,
  Ellipsis,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Wallet,
} from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Button,
  Dialog,
  EmptyState,
  Notice,
  Skeleton,
  Table,
} from '@sellerscope/ui'
import type { OptimizerCredits, SessionItem } from '@sellerscope/shared'
import { Link, Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { api } from './api'
import { useAuth } from './auth'
import { Brand } from './auth-pages'
import { AccountProfile } from './account-profile'
import { ShopSwitcher, useShopWorkspace } from './shops'

const nav = [
  { label: 'Overview', path: '/app', icon: LayoutDashboard },
  { label: 'Keyword Finder', path: '/app/keywords', icon: BarChart3 },
  { label: 'Product Finder', path: '/app/products', icon: PackageSearch },
  { label: 'Shop Finder', path: '/app/market-shops', icon: Store },
  { label: 'Listing Optimizer', path: '/app/optimizer', icon: Sparkles },
  { label: 'Competitor Watch', path: '/app/watch', icon: Bell },
  { label: 'Profit reports', path: '/app/profit', icon: Wallet },
  { label: 'Seller assistant', path: '/app/assistant', icon: Sparkles },
  { label: 'Connected shops', path: '/app/shops', icon: Store },
  { label: 'Billing and usage', path: '/app/billing', icon: Wallet },
  { label: 'Account settings', path: '/app/settings', icon: Settings },
]
const localTime = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

export function RequireAccount({ admin = false }: { admin?: boolean }) {
  const auth = useAuth()
  if (auth.loading)
    return (
      <main className="route-loading">
        <Skeleton label="Restoring session" />
      </main>
    )
  if (!auth.user) return <Navigate to="/login" replace />
  if (admin && auth.user.role !== 'ADMIN') return <Navigate to="/app" replace />
  return <Outlet />
}

export function Workspace() {
  const shops = useShopWorkspace()
  const auth = useAuth()
  const navigate = useNavigate()
  const queries = useQueryClient()
  const credits = useQuery({
    queryKey: ['optimizer-credits', auth.user?.id],
    queryFn: () => auth.request<OptimizerCredits>('/optimizer/credits'),
  })
  const alerts = useQuery({
    queryKey: ['watch-alerts', auth.user?.id],
    queryFn: () => auth.request<{ count: number }>('/watch/alerts'),
    refetchInterval: 60_000,
  })
  const [collapsed, setCollapsed] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [palette, setPalette] = useState(false)
  const [search, setSearch] = useState('')
  const [userMenu, setUserMenu] = useState(false)
  const appearance = (
    window as Window & {
      kazlyticsTheme?: { get: () => string; set: (value: string) => void }
    }
  ).kazlyticsTheme
  const [theme, setTheme] = useState(appearance?.get() ?? 'system')

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPalette((open) => !open)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])

  const signOut = useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      auth.clear()
      queries.clear()
      navigate('/login', { replace: true })
    },
  })
  const links =
    auth.user?.role === 'ADMIN'
      ? [...nav, { label: 'Admin', path: '/app/admin', icon: ShieldCheck }]
      : nav
  const renderNav = (close?: () => void) => (
    <nav aria-label="Workspace">
      <p className="nav-label">Workspace</p>
      {links.map(({ label, path, icon: Icon }) => (
        <NavLink key={path} end to={path} onClick={close} title={label}>
          <Icon size={18} aria-hidden />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  )
  const user = auth.user!
  const initials = user.email.slice(0, 2).toUpperCase()

  return (
    <div className={`workspace ${collapsed ? 'workspace--collapsed' : ''}`}>
      <a className="skip-link" href="#workspace-main">
        Skip to content
      </a>
      <aside className="sidebar">
        <Link className="sidebar-brand" to="/app" aria-label="Kazlytics home">
          <Brand />
        </Link>
        {renderNav()}
        <div className="sidebar-bottom">
          <Button
            type="button"
            tone="quiet"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <Menu size={18} aria-hidden />
            <span>Collapse</span>
          </Button>
        </div>
      </aside>
      <div className="workspace-body">
        <header className="topbar">
          <Button
            className="mobile-menu"
            tone="quiet"
            aria-label="Open navigation"
            onClick={() => setMobile(true)}
          >
            <Menu size={21} aria-hidden />
          </Button>
          <button
            className="top-search"
            aria-keyshortcuts="Control+K Meta+K"
            type="button"
            onClick={() => setPalette(true)}
          >
            <Search size={17} aria-hidden />
            <span>Search workspace</span>
            <kbd>Ctrl K</kbd>
          </button>
          <div className="top-actions">
            <ShopSwitcher workspace={shops} />
            <span
              className="credits"
              title="Credits reset weekly on Monday UTC"
            >
              AI credits <strong>{credits.data?.remaining ?? '—'}</strong>
            </span>
            <Link
              className="ss-button ss-button--quiet icon-button phase5-alert-icon"
              to="/app/watch"
              aria-label={
                alerts.data?.count
                  ? alerts.data.count + ' unread watch alerts'
                  : 'Watch alerts'
              }
            >
              <Bell size={18} aria-hidden />{' '}
              {!!alerts.data?.count && (
                <span aria-hidden>
                  {alerts.data.count > 99 ? '99+' : alerts.data.count}
                </span>
              )}
            </Link>
            <label className="theme-control">
              <span className="sr-only">Appearance</span>
              <select
                value={theme}
                onChange={(event) => {
                  setTheme(event.target.value)
                  appearance?.set(event.target.value)
                }}
              >
                <option value="system">System theme</option>
                <option value="light">Light theme</option>
                <option value="dark">Dark theme</option>
              </select>
            </label>
            <Button
              tone="quiet"
              className="profile-button"
              aria-expanded={userMenu}
              onClick={() => setUserMenu(!userMenu)}
            >
              <span className="avatar">{initials}</span>
              <span className="sr-only">Account menu</span>
              <ChevronDown size={14} aria-hidden />
            </Button>
            {userMenu && (
              <div className="profile-menu">
                <p>{user.email}</p>
                <Link to="/app/settings" onClick={() => setUserMenu(false)}>
                  <Settings size={16} aria-hidden /> Account settings
                </Link>
                <Button
                  tone="quiet"
                  disabled={signOut.isPending}
                  onClick={() => signOut.mutate()}
                >
                  <LogOut size={16} aria-hidden /> Sign out
                </Button>
                {signOut.isError && (
                  <Notice kind="alert">{signOut.error.message}</Notice>
                )}
              </div>
            )}
          </div>
        </header>
        <main className="workspace-main" id="workspace-main">
          <Outlet context={shops} />
          <footer className="workspace-footer">
            <a href="/help">Help</a>
            <button className="privacy-link" type="button" data-cookie-settings>
              Cookie settings
            </button>
          </footer>
        </main>
      </div>
      <Dialog
        title="Workspace navigation"
        description="Go to another page."
        drawer
        open={mobile}
        onOpenChange={setMobile}
      >
        {renderNav(() => setMobile(false))}
      </Dialog>
      <Dialog
        title="Search workspace"
        description="Find a workspace page."
        open={palette}
        onOpenChange={(next) => {
          setPalette(next)
          if (!next) setSearch('')
        }}
      >
        <label className="sr-only" htmlFor="workspace-search">
          Search pages
        </label>
        <input
          className="palette-input"
          id="workspace-search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <ul className="palette-results">
          {links
            .filter((link) =>
              link.label.toLowerCase().includes(search.toLowerCase()),
            )
            .map(({ label, path, icon: Icon }) => (
              <li key={path}>
                <Link
                  to={path}
                  onClick={() => {
                    setPalette(false)
                    setSearch('')
                  }}
                >
                  <Icon size={17} aria-hidden /> {label}
                  <ArrowRight size={16} aria-hidden />
                </Link>
              </li>
            ))}
        </ul>
        {!links.some((link) =>
          link.label.toLowerCase().includes(search.toLowerCase()),
        ) && <p>No pages match.</p>}
      </Dialog>
    </div>
  )
}

export function Overview() {
  return (
    <>
      <p className="eyebrow">Workspace</p>
      <h1>Overview</h1>
      <section className="overview-hero">
        <div className="hero-compass" aria-hidden>
          <Compass size={235} strokeWidth={0.45} />
        </div>
        <div className="hero-copy">
          <p className="eyebrow">Account ready</p>
          <h2>Your Kazlytics workspace</h2>
          <p>
            Connect your shop and manage your account while research and
            reporting are added.
          </p>
          <Link className="ss-button ss-button--outline" to="/app/settings">
            Account settings <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      </section>
      <section
        className="feature-card"
        aria-labelledby="workspace-profit-heading"
      >
        <h2 id="workspace-profit-heading">Shop profitability</h2>
        <p>
          Review synced sales and add product costs to understand your profit.
        </p>
        <Link to="/app/profit">Open Profit reports</Link>
      </section>
    </>
  )
}

export function AccountSettings() {
  const auth = useAuth()
  const queries = useQueryClient()
  const navigate = useNavigate()
  const [confirmation, setConfirmation] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const key = ['sessions', auth.user?.id]
  const sessions = useQuery({
    queryKey: key,
    queryFn: () => auth.request<SessionItem[]>('/auth/sessions'),
    retry: false,
  })
  const revoke = useMutation({
    mutationFn: async (target: string) =>
      target === 'all'
        ? auth.request('/auth/logout-all', { method: 'POST' })
        : auth.request('/auth/sessions/' + target, { method: 'DELETE' }),
    onSuccess: (_result, target) => {
      setConfirmation(null)
      if (
        target === 'all' ||
        sessions.data?.some(
          (session) => session.id === target && session.current,
        )
      ) {
        auth.clear()
        queries.clear()
        navigate('/login', { replace: true })
        return
      }
      setNotice('Session revoked.')
      void queries.invalidateQueries({ queryKey: key })
    },
  })
  return (
    <>
      <p className="eyebrow">Workspace</p>
      <h1>Account settings</h1>
      <section className="settings-card" aria-labelledby="profile-title">
        <span className="feature-icon">
          <KeyRound size={20} aria-hidden />
        </span>
        <div>
          <h2 id="profile-title">Profile</h2>
          <p>{auth.user?.email}</p>
          <AccountProfile />
        </div>
      </section>
      <section className="settings-card" aria-labelledby="shops-settings-title">
        <span className="feature-icon">
          <Store size={20} aria-hidden />
        </span>
        <div>
          <h2 id="shops-settings-title">Shop access</h2>
          <p>
            <Link to="/app/shops">Manage connected shops</Link>
            {' · '}
            <Link to="/app/settings/connections">Manage assistant tokens</Link>
          </p>
        </div>
      </section>
      <section className="sessions-section" aria-labelledby="sessions-title">
        <div className="sessions-title">
          <div>
            <h2 id="sessions-title">Active sessions</h2>
            <p className="muted">Review where you’re signed in.</p>
          </div>
          <Button
            tone="outline"
            onClick={() => {
              revoke.reset()
              setConfirmation('all')
            }}
          >
            Sign out everywhere
          </Button>
        </div>
        {notice && <Notice>{notice}</Notice>}
        {sessions.isPending && <Skeleton label="Loading sessions" />}
        {sessions.isError && (
          <Notice kind="alert">{sessions.error.message}</Notice>
        )}
        {sessions.data &&
          (sessions.data.length === 0 ? (
            <EmptyState title="No active sessions">
              Sign in to start a new session.
            </EmptyState>
          ) : (
            <Table
              caption="Active account sessions"
              columns={['Device', 'Started', 'Expires', 'Actions']}
              rows={sessions.data.map((session) => ({
                key: session.id,
                cells: [
                  <span className="device-cell">
                    <Monitor size={17} aria-hidden />
                    {session.current
                      ? 'This device'
                      : session.deviceLabel || 'Unknown device'}
                  </span>,
                  localTime(session.createdAt),
                  localTime(session.expiresAt),
                  <Button
                    tone="quiet"
                    aria-label={
                      session.current
                        ? 'Revoke this device'
                        : `Revoke session from ${localTime(session.createdAt)}`
                    }
                    onClick={() => {
                      revoke.reset()
                      setConfirmation(session.id)
                    }}
                  >
                    <Ellipsis size={19} aria-hidden /> Revoke
                  </Button>,
                ],
              }))}
            />
          ))}
      </section>
      <Dialog
        title={
          confirmation === 'all'
            ? 'Sign out everywhere?'
            : 'Revoke this session?'
        }
        description="The affected devices will need to sign in again."
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open && !revoke.isPending) setConfirmation(null)
        }}
      >
        {revoke.isError && <Notice kind="alert">{revoke.error.message}</Notice>}
        <div className="dialog-actions">
          <Button
            tone="outline"
            disabled={revoke.isPending}
            onClick={() => setConfirmation(null)}
          >
            Cancel
          </Button>
          <Button
            disabled={revoke.isPending}
            onClick={() => confirmation && revoke.mutate(confirmation)}
          >
            Confirm
          </Button>
        </div>
      </Dialog>
    </>
  )
}
