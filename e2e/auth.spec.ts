import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'

const mailpit = 'http://127.0.0.1:8025'

async function messageLink(
  request: APIRequestContext,
  email: string,
  kind: 'verify-email' | 'reset-password',
) {
  let message = ''
  await expect
    .poll(async () => {
      const response = await request.get(mailpit + '/api/v1/search', {
        params: { query: 'to:' + email },
      })
      const results = (await response.json()) as {
        messages: { ID: string; Subject: string }[]
      }
      const subject =
        kind === 'verify-email'
          ? 'Verify your SellerScope email'
          : 'Reset your SellerScope password'
      message =
        results.messages.find((candidate) => candidate.Subject === subject)
          ?.ID ?? ''
      return message
    })
    .not.toBe('')
  const body = (await (
    await request.get(mailpit + '/api/v1/message/' + message)
  ).json()) as { Text: string }
  const link = body.Text.match(
    new RegExp('http://localhost:4173/' + kind + '#token=[a-zA-Z0-9_-]+'),
  )?.[0]
  expect(link).toBeTruthy()
  return link!
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Overview', exact: true }),
  ).toBeVisible()
}

test('signs up, verifies inbox, signs in, resets password and revokes all sessions', async ({
  page,
  request,
}, info) => {
  const email = 'playwright-' + randomUUID() + '@example.test'
  const password = 'PlaywrightPassword42!'
  const replacement = 'PlaywrightReplacement42!'

  await page.goto('/signup')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText(/receive a verification link/)).toBeVisible()
  await page.goto(await messageLink(request, email, 'verify-email'))
  await page.getByRole('button', { name: 'Verify email', exact: true }).click()
  await expect(page.getByText(/Your email is verified/)).toBeVisible()

  await signIn(page, email, password)
  await page.screenshot({ path: info.outputPath('workspace-overview.png') })
  await page.keyboard.press('Control+k')
  await expect(
    page.getByRole('dialog', { name: 'Search workspace' }),
  ).toBeVisible()
  await page
    .getByRole('dialog')
    .getByRole('link', { name: 'Account settings' })
    .click()
  await expect(page.getByText('This device')).toBeVisible()
  await page.screenshot({ path: info.outputPath('account-settings.png') })
  await page.getByRole('button', { name: 'Account menu' }).click()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)

  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await expect(
    page.getByRole('heading', { name: 'Reset your password' }),
  ).toBeVisible()
  await page.getByLabel('Email address').fill(email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByText(/receive a password reset link/)).toBeVisible()
  await page.goto(await messageLink(request, email, 'reset-password'))
  await page.getByLabel('Password', { exact: true }).fill(replacement)
  await page.getByRole('button', { name: 'Set new password' }).click()
  await expect(page.getByText(/Your password has been changed/)).toBeVisible()
  await signIn(page, email, replacement)
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('link', { name: 'Account settings' })
    .click()
  await page.getByRole('button', { name: 'Sign out everywhere' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.goto('/app')
  await expect(page).toHaveURL(/\/login$/)
})

test('links Google OAuth to the same verified email account', async ({
  page,
  request,
}, info) => {
  const email = info.config.metadata.googleEmail as string
  const password = 'GoogleLinkedFixture42!'
  const headers = { Origin: 'http://localhost:4173' }
  const registered = await request.post('/api/v1/auth/signup', {
    data: { email, password },
    headers,
  })
  expect(registered.status()).toBe(202)
  const verification = new URL(
    await messageLink(request, email, 'verify-email'),
  )
  const token = new URLSearchParams(verification.hash.slice(1)).get('token')
  expect(
    (
      await request.post('/api/v1/auth/verify-email', {
        data: { token },
        headers,
      })
    ).status(),
  ).toBe(204)
  const signedUp = await request.post('/api/v1/auth/login', {
    data: { email, password },
    headers,
  })
  expect(signedUp.status()).toBe(200)
  const existingId = (await signedUp.json()).data.user.id

  await page.goto('/login')
  const resumed = page.waitForResponse(
    (response) => response.url().endsWith('/auth/refresh') && response.ok(),
  )
  await page.getByRole('link', { name: 'Continue with Google' }).click()
  await expect(
    page.getByRole('heading', { name: 'Overview', exact: true }),
  ).toBeVisible()
  expect((await (await resumed).json()).data.user.id).toBe(existingId)
  await page.getByRole('button', { name: 'Account menu' }).click()
  await expect(page.getByText(email)).toBeVisible()
})

test('rejects a Google callback without matching OAuth state', async ({
  request,
}) => {
  const begin = await request.get('/api/v1/auth/google', { maxRedirects: 0 })
  const state = new URL(begin.headers().location).searchParams.get('state')!
  const altered = (state[0] === 'a' ? 'b' : 'a') + state.slice(1)
  const failure = await request.get('/api/v1/auth/google/callback', {
    params: { state: altered, code: 'fixture' },
    maxRedirects: 0,
  })
  expect(failure.status()).toBe(303)
  expect(failure.headers().location).toBe('/login?error=google')
})

test('has no serious axe findings on auth layouts and adapts to a narrow viewport', async ({
  page,
}, info) => {
  for (const route of [
    '/login',
    '/signup',
    '/forgot-password',
    '/resend-verification',
    '/verify-email',
    '/reset-password',
  ]) {
    await page.goto(route)
    await expect(page.locator('h1')).toBeVisible()
    const report = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(
      report.violations.filter(
        (violation) =>
          violation.impact === 'serious' || violation.impact === 'critical',
      ),
      route,
    ).toEqual([])
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/login')
  await expect(
    page.getByRole('heading', { name: 'Welcome back' }),
  ).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > innerWidth,
  )
  expect(overflow).toBe(false)
  await page.screenshot({ path: info.outputPath('mobile-sign-in.png') })
})
