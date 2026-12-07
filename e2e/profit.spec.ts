import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { browserRedisUrl, testEnv } from '../scripts/test-services.mjs'

test('imports cost CSV, recalculates a demo loss, filters the report and exports orders', async ({
  page,
}, info) => {
  const email = 'profit-browser-' + randomUUID() + '@example.test'
  const env = { ...process.env, ...testEnv, REDIS_URL: browserRedisUrl }
  const fixture = (mode: string) =>
    execFileSync(
      process.execPath,
      ['apps/api/test/browser-shop-fixture.mjs', mode, email],
      { env },
    )
  fixture('create')
  let worker: ReturnType<typeof spawn> | undefined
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
    const nav = page.getByRole('navigation', { name: 'Workspace' })
    await nav.getByRole('link', { name: 'Connected shops' }).click()
    await page.getByRole('button', { name: 'Connect demo shop' }).click()
    worker = spawn(process.execPath, ['apps/worker/dist/main.js'], {
      env,
      stdio: 'ignore',
    })
    await expect(page.getByText(/Last synced/)).toBeVisible()
    await nav.getByRole('link', { name: 'Profit reports' }).click()
    await expect(
      page.getByRole('heading', { name: 'Profit reports' }),
    ).toBeVisible()
    await expect(page.getByText(/lack matching costs/)).toBeVisible()
    const listing = page.getByRole('combobox', { name: 'Listing', exact: true })
    await listing.selectOption({ label: 'Botanical stationery set' })
    const listingId = await listing.inputValue()
    const today = new Date().toISOString().slice(0, 10)
    await page.getByLabel('Choose cost CSV').setInputFiles({
      name: 'costs.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        `listing_id,currency,unit_cost,effective_on\r\n${listingId},USD,90.00,${today}\r\n`,
      ),
    })
    await page.getByRole('button', { name: 'Import costs' }).click()
    await expect(page.getByText('1 cost rows saved.')).toBeVisible()
    const losses = page
      .getByRole('heading', { name: 'Loss-making products' })
      .locator('..')
    await expect(losses).toContainText('Botanical stationery set · -$67.56')
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export CSV' }).click()
    expect((await download).suggestedFilename()).toBe('kazlytics-orders.csv')
    await page.getByRole('button', { name: 'Last 7 days' }).click()
    await expect(page.getByText(/through .* UTC/)).toBeVisible()
    await expect(
      page.getByRole('table', { name: 'Profit by listing' }),
    ).toContainText('Botanical stationery set')
    await page.screenshot({
      path: info.outputPath('kazlytics-profit-reports.png'),
      fullPage: true,
    })
    await page.setViewportSize({ width: 375, height: 812 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375)
  } finally {
    if (worker && worker.exitCode === null && worker.signalCode === null) {
      await new Promise<void>((resolve) => {
        worker!.once('exit', () => resolve())
        worker!.kill('SIGTERM')
      })
    }
    fixture('delete')
  }
})
