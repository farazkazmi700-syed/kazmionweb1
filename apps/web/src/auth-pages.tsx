import { ArrowLeft, CircleCheck, Compass, LockKeyhole } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Button, Input, Notice } from '@sellerscope/ui'
import {
  emailFormSchema,
  loginSchema,
  resetSchema,
  signupSchema,
  tokenFormSchema,
} from '@sellerscope/shared'
import type { AuthResult } from '@sellerscope/shared'
import { useState } from 'react'
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom'
import { api, ApiFailure } from './api'
import { track } from './telemetry'
import { useAuth } from './auth'

type Mode = 'login' | 'signup' | 'forgot' | 'resend' | 'verify' | 'reset'
const descriptions = {
  login: ['Welcome back', 'Sign in to your seller workspace.', 'Sign in'],
  signup: [
    'Create an account',
    'Start your Kazlytics workspace.',
    'Create account',
  ],
  forgot: [
    'Reset your password',
    'Enter the email address for your account.',
    'Send reset link',
  ],
  resend: [
    'Verify your email',
    'Enter your email to request a fresh verification link.',
    'Send verification link',
  ],
  verify: [
    'Verify your email',
    'Confirm your email to activate your account.',
    'Verify email',
  ],
  reset: [
    'Choose a new password',
    'Use a password you haven’t used with Kazlytics.',
    'Set new password',
  ],
} as const
const paths = {
  login: 'login',
  signup: 'signup',
  forgot: 'forgot',
  resend: 'resend-verification',
  verify: 'verify-email',
  reset: 'reset',
}
const success = {
  signup:
    'If your address can be registered, you’ll receive a verification link. Check your inbox.',
  forgot:
    'If your account uses email sign-in, you’ll receive a password reset link.',
  resend: 'If your address needs verification, you’ll receive a fresh link.',
  verify: 'Your email is verified. You can sign in now.',
  reset: 'Your password has been changed. Sign in with your new password.',
}

export function Brand() {
  return (
    <div className="brand">
      <img
        className="brand-mark"
        src="/kazlytics/logo.svg"
        alt=""
        width={40}
        height={40}
      />
      <span>Kazlytics</span>
    </div>
  )
}

export function AuthPage({ mode }: { mode: Mode }) {
  const auth = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [query] = useSearchParams()
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const form = useForm<{ email: string; password: string }>({
    defaultValues: { email: '', password: '' },
  })
  const options = useQuery({
    queryKey: ['auth-options'],
    queryFn: () => api<{ google: boolean; etsy?: boolean }>('/auth/options'),
    enabled: mode === 'login',
  })
  const [title, detail, action] = descriptions[mode]
  const token = new URLSearchParams(location.hash.slice(1)).get('token') ?? ''
  const needsEmail = mode !== 'verify' && mode !== 'reset'
  const needsPassword =
    mode === 'login' || mode === 'signup' || mode === 'reset'
  const invalidLink =
    !needsEmail && !tokenFormSchema.safeParse({ token }).success
  const passwordError = form.formState.errors.password?.message
  if (mode === 'login' && auth.user) return <Navigate to="/app" replace />

  const submit = form.handleSubmit(async ({ email, password }) => {
    setError('')
    const schema = {
      login: loginSchema,
      signup: signupSchema,
      forgot: emailFormSchema,
      resend: emailFormSchema,
      verify: tokenFormSchema,
      reset: resetSchema,
    }[mode]
    const body = {
      ...(needsEmail && { email }),
      ...(needsPassword && { password }),
      ...(!needsEmail && { token }),
    }
    const parsed = schema.safeParse(body)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0]
        if (field === 'email' || field === 'password')
          form.setError(field, { message: issue.message })
        else setError('This link is invalid. Request a new one.')
      }
      return
    }
    try {
      if (mode === 'login') {
        auth.signIn(
          await api<AuthResult>('/auth/login', {
            method: 'POST',
            body: parsed.data,
          }),
        )
        track('login')
        navigate('/app', { replace: true })
      } else {
        await api('/auth/' + paths[mode], { method: 'POST', body: parsed.data })
        if (mode === 'signup') track('sign_up')
        setNotice(success[mode])
        setSent(true)
        if (!needsEmail) navigate(location.pathname, { replace: true })
      }
    } catch (failure) {
      if (failure instanceof ApiFailure) {
        for (const [field, message] of Object.entries(
          failure.detail?.fields ?? {},
        )) {
          if (field === 'email' || field === 'password')
            form.setError(field, { message })
        }
        setError(failure.message)
      } else setError('Something went wrong. Try again.')
    }
  })

  return (
    <main className="auth-layout">
      <aside className="auth-brand">
        <Brand />
        <div className="auth-message">
          <div className="auth-emblem" aria-hidden>
            <Compass size={68} strokeWidth={1.1} />
          </div>
          <p className="auth-eyebrow">ETSY SELLER WORKSPACE</p>
          <h2>Find your next direction.</h2>
          <p>
            Research your market, watch competing shops, and understand what you
            earn.
          </p>
        </div>
      </aside>
      <section className="auth-content" aria-labelledby="auth-title">
        <div className="auth-card">
          <div className="mobile-brand">
            <Brand />
          </div>
          {mode !== 'login' && (
            <Link to="/login" className="back-link">
              <ArrowLeft size={16} aria-hidden /> Back to sign in
            </Link>
          )}
          <span className="auth-icon">
            <LockKeyhole size={23} aria-hidden />
          </span>
          <h1 id="auth-title">{title}</h1>
          <p className="muted">{detail}</p>
          {(error || auth.error || query.get('error') === 'google') && (
            <Notice kind="alert">
              {error ||
                auth.error ||
                'Google sign-in could not be completed. Try again.'}
            </Notice>
          )}
          {notice && (
            <Notice>
              <CircleCheck size={17} aria-hidden /> {notice}
            </Notice>
          )}
          {mode === 'signup' && (
            <p className="auth-links">
              <a href="/terms">Terms</a> · <a href="/privacy">Privacy policy</a>
            </p>
          )}
          <p className="auth-links">
            <a href="/">Kazlytics home</a> ·{' '}
            <button className="privacy-link" type="button" data-cookie-settings>
              Cookie settings
            </button>
          </p>
          {invalidLink && !sent && (
            <Notice kind="alert">
              This link is invalid. Request a new one.
            </Notice>
          )}
          {sent ? (
            <Link to="/login" className="ss-button ss-button--primary">
              Go to sign in
            </Link>
          ) : (
            <form onSubmit={submit} noValidate>
              {needsEmail && (
                <Input
                  id="email"
                  label="Email address"
                  type="email"
                  autoComplete="email"
                  required
                  error={form.formState.errors.email?.message}
                  {...form.register('email')}
                />
              )}
              {needsPassword && (
                <Input
                  id="password"
                  label="Password"
                  type="password"
                  required
                  autoComplete={
                    mode === 'login' ? 'current-password' : 'new-password'
                  }
                  aria-describedby={
                    mode !== 'login' ? 'password-hint' : undefined
                  }
                  error={passwordError}
                  {...form.register('password')}
                />
              )}
              {needsPassword && mode !== 'login' && !passwordError && (
                <p className="form-hint" id="password-hint">
                  At least 12 characters, including a letter and a number.
                </p>
              )}
              {mode === 'login' && (
                <Link to="/forgot-password" className="forgot-link">
                  Forgot password?
                </Link>
              )}
              <Button
                type="submit"
                disabled={
                  form.formState.isSubmitting ||
                  invalidLink ||
                  (mode === 'login' && auth.loading)
                }
              >
                {form.formState.isSubmitting ? 'One moment…' : action}
              </Button>
            </form>
          )}
          {mode === 'login' && (
            <>
              {options.data?.google && (
                <>
                  <div className="auth-divider">
                    <span>or</span>
                  </div>
                  <a
                    href="/api/v1/auth/google"
                    className="ss-button ss-button--outline"
                  >
                    <strong aria-hidden>G</strong> Continue with Google
                  </a>
                </>
              )}
              {options.data?.etsy && (
                <a
                  href="/api/v1/auth/etsy"
                  className="ss-button ss-button--outline"
                >
                  Continue with Etsy
                </a>
              )}
              <p className="auth-links">
                New to Kazlytics? <Link to="/signup">Create an account</Link>
              </p>
              <p className="auth-links">
                <Link to="/resend-verification">Resend verification email</Link>
              </p>
            </>
          )}
          {invalidLink && !sent && (
            <p>
              <Link
                to={
                  mode === 'reset' ? '/forgot-password' : '/resend-verification'
                }
              >
                Request a new link
              </Link>
            </p>
          )}
        </div>
      </section>
    </main>
  )
}
