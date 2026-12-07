import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { testEnv } from '../scripts/test-services.mjs'

test('optimizes a demo listing and observes its changes, alerts and trends', async ({
  page,
  context,
}, info) => {
  const email = 'phase5-browser-' + randomUUID() + '@example.test'
  const fixture = (mode: string) =>
    execFileSync(
      process.execPath,
      ['apps/api/test/browser-shop-fixture.mjs', mode, email],
      {
        env: { ...process.env, ...testEnv },
      },
    )
  fixture('create')
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/login')
    await page.getByLabel('Email address').fill(email)
    await page.getByLabel('Password', { exact: true }).fill('BrowserShops123!')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    const nav = page.getByRole('navigation', { name: 'Workspace' })
    await nav.getByRole('link', { name: 'Product Finder' }).click()
    await page.getByLabel('Product keyword').fill('ceramic mug')
    await page.getByRole('button', { name: 'Search products' }).click()
    const results = page.getByRole('region', { name: 'Product search results' })
    const listing = results.getByRole('link', { name: /Ceramic Mug/ }).first()
    const title = await listing.textContent()
    await listing.click()
    const drawer = page.getByRole('dialog', { name: 'Listing detail' })
    const watch = drawer.getByRole('button', {
      name: 'Watch ' + title,
      exact: true,
    })
    await watch.click()
    await expect(
      drawer.getByRole('button', { name: 'Unwatch ' + title, exact: true }),
    ).toBeVisible()
    await drawer.getByRole('link', { name: 'Optimize listing' }).click()
    await expect(
      page.getByRole('heading', { name: 'Listing Optimizer' }),
    ).toBeVisible()
    await expect(page.getByLabel('Etsy listing URL or ID')).toHaveValue(
      /^demo-/,
    )
    await page.getByLabel('Focus phrase (optional)').fill('pottery gift')
    await page.getByRole('button', { name: 'Analyze listing' }).click()
    await expect(
      page.getByRole('region', { name: 'Original score' }),
    ).toBeVisible()
    const draft = page.getByLabel('Draft title')
    await expect(draft).toHaveValue(title!)
    const originalScore = await page
      .getByRole('region', { name: 'Original score' })
      .locator('h3 strong')
      .textContent()
    const edited = 'Pottery gift · Handmade ceramic mug'
    await draft.fill(edited)
    await expect(
      page.getByRole('region', { name: 'Draft score' }).locator('h3 strong'),
    ).not.toHaveText(originalScore!)
    await page.getByRole('button', { name: 'Copy title' }).click()
    await expect(page.getByText('Title copied.')).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      edited,
    )
    await page.getByRole('button', { name: 'Generate 3 titles' }).click()
    await expect(
      page.getByRole('button', { name: 'Use in draft' }),
    ).toHaveCount(3)
    await expect(page.getByText(/74 of 75 weekly credits/)).toBeVisible()
    await page.screenshot({
      path: info.outputPath('listing-optimizer.png'),
      fullPage: true,
    })
    const optimizerA11y = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(optimizerA11y.violations).toEqual([])
    await nav.getByRole('link', { name: 'Competitor Watch' }).click()
    const items = page.getByRole('region', { name: 'Watched items' })
    await expect(
      items.getByRole('link', { name: title!, exact: true }),
    ).toBeVisible()
    await items.getByRole('checkbox', { name: 'Email digest' }).click()
    await expect(
      items.getByRole('checkbox', { name: 'Email digest' }),
    ).toBeChecked()
    await page.getByRole('button', { name: 'Advance demo day' }).click()
    const feed = page.getByRole('region', { name: 'Change feed' })
    await expect(
      feed.getByRole('heading', { name: 'Weekly summary' }),
    ).toBeVisible()
    await expect(
      feed.getByRole('button', { name: /Mark \d+ alerts read/ }),
    ).toBeEnabled()
    await feed
      .getByRole('combobox', { name: 'Change type' })
      .selectOption('PRICE_CHANGE')
    await expect(feed.getByText(/Price change · /)).toBeVisible()
    await expect(feed.getByText(/Tags changed · /)).toHaveCount(0)
    await items.getByRole('button', { name: 'Trend', exact: true }).click()
    await expect(
      page
        .getByRole('region', { name: 'Watch trends' })
        .getByRole('figure', { name: 'Estimated listing sales' }),
    ).toBeVisible()
    await page.screenshot({
      path: info.outputPath('competitor-watch.png'),
      fullPage: true,
    })
    const watchA11y = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(watchA11y.violations).toEqual([])
    await feed.getByRole('button', { name: /Mark \d+ alerts read/ }).click()
    await expect(
      feed.getByRole('button', { name: 'No unread alerts' }),
    ).toBeDisabled()
    await page.setViewportSize({ width: 390, height: 844 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390)
    await page.screenshot({
      path: info.outputPath('competitor-watch-mobile.png'),
      fullPage: true,
    })
  } finally {
    fixture('delete')
  }
})
