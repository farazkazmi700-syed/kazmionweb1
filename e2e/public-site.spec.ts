import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { testEnv } from '../scripts/test-services.mjs'

const publicPages = [
  '/',
  '/features',
  '/pricing',
  '/about',
  '/contact',
  '/tools',
  '/sku-generator',
  '/blog',
  '/blog/inventory-skus',
  '/help',
  '/etsy-keyword-research',
  '/etsy-product-research',
  '/etsy-listing-optimizer',
  '/etsy-competitor-analysis',
  '/etsy-profit-calculator',
  '/blog/etsy-keyword-signals',
  '/blog/etsy-listing-costs',
  '/legal',
  '/privacy',
  '/terms',
  '/cookies',
  '/data-deletion',
]
const widths = [320, 375, 430, 768, 1366, 1920]
const siteAudit = process.env.KAZLYTICS_SITE_AUDIT === '1'
const origin = 'https://kazlytics.example'
const auditTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

test('public pages render without JavaScript, link internally and return accurate status codes', async ({
  request,
  browser,
}) => {
  const titles = new Set<string>()
  const visited = new Set<string>()
  for (const route of publicPages) {
    const response = await request.get(route)
    expect(response.status(), route).toBe(200)
    const html = await response.text()
    const title = html.match(/<title>(.+)<\/title>/)?.[1]
    expect(title, route).toBeTruthy()
    expect(titles.has(title!), route).toBe(false)
    titles.add(title!)
    expect(html.match(/<h1>/g), route).toHaveLength(1)
    expect(html).toContain('name="description"')
    for (const [, href] of html.matchAll(/href="(\/[^"]*)"/g)) visited.add(href)
  }
  for (const href of visited)
    expect((await request.get(href)).status(), href).toBe(200)
  for (const code of [403, 404, 500, 503]) {
    const error = await request.get('/' + code)
    expect(error.status()).toBe(code)
    expect(error.headers()['x-robots-tag']).toContain('noindex')
  }
  expect((await request.get('/this-page-does-not-exist')).status()).toBe(404)
  expect((await request.get('/app/unknown')).status()).toBe(404)
  const canonicalRedirect = await request.get('/features/', { maxRedirects: 0 })
  expect(canonicalRedirect.status()).toBe(308)
  expect(canonicalRedirect.headers().location).toBe('/features')
  const app = await request.get('/app/admin')
  expect(app.headers()['x-robots-tag']).toContain('noindex')
  expect(app.headers()['content-security-policy']).toContain(
    "frame-ancestors 'none'",
  )
  const context = await browser.newContext({ javaScriptEnabled: false })
  try {
    const page = await context.newPage()
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Research. Rank.Profit.',
    )
  } finally {
    await context.close()
  }
})

test('all public pages fit the requested portrait and landscape viewport sizes', async ({
  page,
}, info) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'kazlytics-consent-v1',
      '{"analytics":false,"preferences":false,"marketing":false}',
    ),
  )
  for (const route of publicPages) {
    await page.goto(route)
    for (const width of widths) {
      for (const viewport of [
        { width, height: width + 96 },
        { width, height: Math.max(240, Math.round(width * 0.56)) },
      ]) {
        await page.setViewportSize(viewport)
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        )
        expect(overflow, `${route} ${viewport.width}×${viewport.height}`).toBe(
          false,
        )
      }
    }
  }
  await page.goto('/')
  await page.setViewportSize({ width: 1366, height: 900 })
  await page.screenshot({
    path: info.outputPath('kazlytics-home.png'),
    fullPage: true,
  })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.screenshot({
    path: info.outputPath('kazlytics-home-mobile.png'),
    fullPage: true,
  })
})

test('supports keyboard access, both themes, and exact minor-unit profit calculations', async ({
  page,
}) => {
  await page.goto('/etsy-profit-calculator')
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('link', { name: 'Skip to content' }),
  ).toBeFocused()
  await page.getByRole('button', { name: 'Reject non-essential' }).click()
  await page.getByLabel('Sale revenue').fill('35.24')
  await page.getByLabel('Marketplace fees').fill('3.01')
  await page.getByLabel('Ad cost').fill('2.03')
  await page.getByLabel('Shipping cost').fill('5.02')
  await page.getByLabel('Product cost').fill('9.09')
  await page.getByRole('button', { name: 'Calculate profit' }).click()
  await expect(page.locator('#profit-result')).toHaveText(
    'Estimated profit $16.09 · Margin 45.7%',
  )
  for (const theme of ['light', 'dark']) {
    await page.getByLabel('Appearance').selectOption(theme)
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    const issues = await new AxeBuilder({ page }).withTags(auditTags).analyze()
    expect(issues.violations, theme).toEqual([])
  }
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByLabel('Appearance').selectOption('system')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test('publishes canonical fixtures and enables GA only with consent', async ({
  page,
  request,
}) => {
  test.skip(!siteAudit, 'Requires KAZLYTICS_SITE_AUDIT=1 test fixtures')
  const robots = await (await request.get('/robots.txt')).text()
  expect(robots).toContain('Sitemap: ' + origin + '/sitemap.xml')
  expect(robots).toContain('Disallow: /app')
  const xml = await (await request.get('/sitemap.xml')).text()
  const entries = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => match[1],
  )
  expect(entries).toHaveLength(17)
  expect(entries).toContain('https://kazlytics.example/sku-generator')
  expect(entries).toContain('https://kazlytics.example/blog/inventory-skus')
  for (const canonical of entries) {
    const response = await request.get(new URL(canonical).pathname)
    expect(response.status()).toBe(200)
    expect(await response.text()).toContain(
      'rel="canonical" href="' + canonical + '"',
    )
  }
  const legal = await (await request.get('/privacy')).text()
  expect(legal).toContain('noindex,follow')
  expect(xml).not.toContain('/privacy')
  let calls = 0
  await page.route('https://www.googletagmanager.com/**', (route) => {
    calls++
    return route.fulfill({
      contentType: 'text/javascript',
      body: '/* consent test stub */',
    })
  })
  await page.goto('/?q=private-test-query')
  expect(calls).toBe(0)
  await expect(
    page.locator('meta[name="google-site-verification"]'),
  ).toHaveAttribute('content', 'local_test_fixture_only')
  const structured = await page
    .locator('script[type="application/ld+json"]')
    .textContent()
  const graph = JSON.parse(structured ?? '{}')['@graph'] as Record<
    string,
    unknown
  >[]
  expect(graph.map((item) => item['@type'])).toEqual([
    'Organization',
    'WebSite',
    'SoftwareApplication',
  ])
  await page.getByRole('button', { name: 'Reject non-essential' }).click()
  await page.reload()
  expect(calls).toBe(0)
  await page
    .getByRole('button', { name: 'Cookie settings', exact: true })
    .click()
  await page.getByRole('checkbox', { name: 'Analytics' }).check()
  await page.getByRole('button', { name: 'Save choices' }).click()
  await expect.poll(() => calls).toBe(1)
  const layer = await page.evaluate(() =>
    JSON.stringify((window as Window & { dataLayer?: unknown[] }).dataLayer),
  )
  expect(layer).toContain('page_view')
  expect(layer).not.toContain('private-test-query')
  await page
    .getByRole('button', { name: 'Cookie settings', exact: true })
    .click()
  await page.getByRole('checkbox', { name: 'Analytics' }).uncheck()
  await page.getByRole('button', { name: 'Save choices' }).click()
  await page.reload()
  expect(calls).toBe(1)
})

test('validates and delivers a deduplicated support message through Mailpit', async ({
  page,
  request,
}) => {
  test.skip(!siteAudit, 'Requires KAZLYTICS_SITE_AUDIT=1 test fixtures')
  const body = {
    email: randomUUID() + '@example.test',
    topic: 'support',
    message: 'Support fixture ' + randomUUID(),
  }
  const denied = await request.post('/api/v1/public/contact', { data: body })
  expect(denied.status()).toBe(403)
  await page.goto('/contact')
  await page.getByRole('button', { name: 'Reject non-essential' }).click()
  await page.getByLabel('Your email').fill(body.email)
  await page.getByLabel('Your message').fill(body.message)
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.getByText('Your message was sent.')).toBeVisible()
  const again = await request.post('/api/v1/public/contact', {
    headers: { Origin: 'http://localhost:4173' },
    data: body,
  })
  expect(again.status()).toBe(202)
  const poll = async () => {
    const response = await request.get('http://127.0.0.1:8025/api/v1/search', {
      params: {
        query: 'to:kazlytics-support@example.test ' + body.message.slice(-36),
      },
    })
    const json = await response.json()
    return json.messages_count
  }
  await expect.poll(poll).toBe(1)
})

test('keeps primary authenticated routes and navigation usable on narrow screens', async ({
  page,
}, info) => {
  const email = 'readiness-' + randomUUID() + '@example.test'
  const fixture = (mode: string) =>
    execFileSync(
      process.execPath,
      ['apps/api/test/browser-shop-fixture.mjs', mode, email],
      { env: { ...process.env, ...testEnv } },
    )
  fixture('create')
  try {
    await page.addInitScript(() =>
      localStorage.setItem(
        'kazlytics-consent-v1',
        '{"analytics":false,"preferences":false,"marketing":false}',
      ),
    )
    await page.goto('/login')
    await page.getByLabel('Email address').fill(email)
    await page.getByLabel('Password', { exact: true }).fill('BrowserShops123!')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page).toHaveURL(/\/app$/)
    for (const path of [
      '',
      '/shops',
      '/keywords',
      '/keywords/library',
      '/products',
      '/products/opportunities',
      '/market-shops',
      '/market-library',
      '/optimizer',
      '/watch',
      '/settings',
    ]) {
      await page.goto('/app' + path)
      await expect(page.locator('main h1').first()).toBeVisible()
      for (const width of widths) {
        for (const height of [
          width + 96,
          Math.max(240, Math.round(width * 0.56)),
        ]) {
          await page.setViewportSize({ width, height })
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
            path + ' ' + width + '×' + height,
          ).toBeLessThanOrEqual(width)
        }
      }
    }
    await page.setViewportSize({ width: 320, height: 700 })
    await page.getByRole('button', { name: 'Open navigation' }).click()
    const drawer = page.getByRole('dialog', { name: 'Workspace navigation' })
    await expect(drawer).toBeVisible()
    await drawer.getByRole('link', { name: 'Competitor Watch' }).click()
    await expect(
      page.getByRole('heading', { name: 'Competitor Watch' }),
    ).toBeVisible()
    await page.screenshot({
      path: info.outputPath('kazlytics-workspace-mobile.png'),
      fullPage: true,
    })
  } finally {
    fixture('delete')
  }
})
