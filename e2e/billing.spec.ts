import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { testEnv } from '../scripts/test-services.mjs'

const fixture = (mode: string, email: string) =>
  execFileSync(
    process.execPath,
    ['apps/api/test/browser-shop-fixture.mjs', mode, email],
    { env: { ...process.env, ...testEnv } },
  )
const address = () => 'billing-browser-' + randomUUID() + '@example.test'
async function signIn(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill('BrowserShops123!')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL('**/app')
}

test('shows plan usage, configures notifications, exports and deletes the fixture account', async ({
  page,
}, info) => {
  const email = address()
  fixture('create', email)
  try {
    await signIn(page, email)
    const billing = await page.goto('/app/billing')
    expect(billing?.status()).toBe(200)
    await expect(
      page.getByRole('heading', { name: 'Pro plan usage' }),
    ).toBeVisible()
    await expect(page.getByText('0 / 75')).toBeVisible()
    await page.getByRole('radio', { name: 'Yearly' }).check()
    await expect(
      page.getByText('Paid checkout is currently unavailable.'),
    ).toBeVisible()
    await page.screenshot({
      path: info.outputPath('billing-usage.png'),
      fullPage: true,
    })
    await page.setViewportSize({ width: 375, height: 812 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375)
    expect(
      (await new AxeBuilder({ page }).analyze()).violations.filter(
        (entry) => entry.impact === 'critical' || entry.impact === 'serious',
      ),
    ).toEqual([])
    await page.goto('/app/settings')
    await page.getByLabel('Display name').fill('Juniper Studio')
    await page
      .getByRole('checkbox', { name: 'Send competitor watch emails' })
      .uncheck()
    await page.getByRole('button', { name: 'Save profile' }).click()
    await expect(page.getByText('Profile saved.')).toBeVisible()
    const pending = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export account data' }).click()
    const download = await pending
    expect(download.suggestedFilename()).toBe('kazlytics-account.json')
    const target = info.outputPath('account-export.json')
    await download.saveAs(target)
    expect(JSON.parse(await readFile(target, 'utf8')).account).toMatchObject({
      displayName: 'Juniper Studio',
      watchEmailEnabled: false,
    })
    await page
      .getByRole('button', { name: 'Delete account', exact: true })
      .click()
    await page.getByLabel('Your account email').fill(email)
    await page.getByLabel('Type DELETE').fill('DELETE')
    await page
      .getByRole('button', { name: 'Permanently delete account', exact: true })
      .click()
    await expect(page).toHaveURL(/\/login$/)
  } finally {
    fixture('delete', email)
  }
})

test('admins can find accounts and apply an audited plan override', async ({
  page,
}, info) => {
  const email = address()
  const seller = address()
  fixture('admin', email)
  fixture('create', seller)
  try {
    await signIn(page, email)
    await page.getByRole('link', { name: 'Admin', exact: true }).click()
    await expect(
      page.getByText('PostgreSQL: ready. Redis: ready.'),
    ).toBeVisible()
    await page.screenshot({
      path: info.outputPath('admin-operations.png'),
      fullPage: true,
    })
    await page.getByLabel('Search by email').fill(seller)
    await page.getByRole('button', { name: 'Search users' }).click()
    await page.getByLabel('Plan override for ' + seller).selectOption('STARTER')
    await page.getByRole('button', { name: 'Save override' }).click()
    await expect(
      page.getByText(seller + ' · Starter · USER', { exact: true }),
    ).toBeVisible()
    await expect(
      page
        .getByRole('region', { name: 'Recent administrative changes' })
        .getByRole('listitem')
        .first(),
    ).toContainText('none → STARTER')
  } finally {
    fixture('delete', seller)
    fixture('delete', email)
  }
})

test('generates an SKU and links to the prerendered inventory guide', async ({
  page,
}) => {
  await page.goto('/sku-generator')
  await page.getByLabel('Product code').fill('cerámic mug')
  await page.getByLabel('Variant code').fill('blue / 12 oz')
  await page.getByLabel('Shop prefix').fill('Juniper')
  await page.getByRole('button', { name: 'Generate SKU' }).click()
  await expect(
    page.getByText('JUNIPER-CERAMIC-MUG-BLUE-12-OZ', { exact: true }),
  ).toBeVisible()
  const guide = await page.goto('/blog/inventory-skus')
  expect(guide?.status()).toBe(200)
  await expect(
    page.getByRole('heading', { name: 'Start with a stable product code' }),
  ).toBeVisible()
})

test('compares the configured public monthly and yearly prices', async ({
  page,
}) => {
  await page.route('**/api/v1/billing/catalog', (route) =>
    route.fulfill({
      json: {
        data: {
          checkoutEnabled: true,
          offers: [
            {
              plan: 'GROWTH',
              interval: 'month',
              amountMinor: 1000,
              currency: 'USD',
            },
            {
              plan: 'GROWTH',
              interval: 'year',
              amountMinor: 10000,
              currency: 'USD',
            },
          ],
        },
      },
    }),
  )
  await page.goto('/pricing')
  await expect(page.getByText('$10.00 / month', { exact: true })).toBeVisible()
  await page.getByRole('radio', { name: 'Yearly' }).check()
  await expect(
    page.getByText('$100.00 / year · Save 16%', { exact: true }),
  ).toBeVisible()
})
