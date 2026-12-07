import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { testEnv } from '../scripts/test-services.mjs'

test.use({ trace: 'off' })

test('streams a sourced conversation and creates, tests, and revokes a scoped connection', async ({
  page,
}, info) => {
  const email = 'assistant-browser-' + randomUUID() + '@example.test'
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
    await page.goto('/login')
    await page.getByLabel('Email address').fill(email)
    await page.getByLabel('Password', { exact: true }).fill('BrowserShops123!')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page
      .getByRole('link', { name: 'Seller assistant', exact: true })
      .click()
    const credits = page.locator('.credits strong')
    await expect(credits).toHaveText('75')
    await page
      .getByLabel('Ask about your Etsy business')
      .fill('Find products for ceramic mug')
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(
      page.getByRole('table', { name: 'Sources and metrics for this answer' }),
    ).toBeVisible()
    await expect(
      page
        .getByRole('list', { name: 'Sources', exact: true })
        .getByRole('link')
        .first(),
    ).toHaveAttribute('href', /^\/app\/products\//)
    await expect(credits).toHaveText('73')
    await page.getByRole('button', { name: 'Rename', exact: true }).click()
    await page.getByLabel('Conversation title').fill('Ceramic research')
    await page.getByRole('button', { name: 'Save title' }).click()
    await expect(
      page.getByRole('heading', { name: 'Ceramic research' }),
    ).toBeVisible()
    await page.reload()
    await expect(
      page.getByRole('heading', { name: 'Ceramic research' }),
    ).toBeVisible()
    await page.screenshot({
      path: info.outputPath('seller-assistant.png'),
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
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await page
      .getByRole('button', { name: 'Delete conversation', exact: true })
      .click()
    await expect(
      page.getByRole('heading', { name: 'Ceramic research' }),
    ).toHaveCount(0)
    await page.getByRole('link', { name: 'Connect Claude / ChatGPT' }).click()
    await page.getByLabel('Token name').fill('Fixture client')
    await page.getByRole('checkbox', { name: 'Keyword estimates' }).check()
    await page.getByRole('button', { name: 'Generate token' }).click()
    await page.getByRole('button', { name: 'Test connection' }).click()
    await expect(page.getByText('Connected. 1 tool available.')).toBeVisible()
    await page.getByRole('button', { name: 'Hide token' }).click()
    await expect(page.getByLabel('Authorization header')).toHaveCount(0)
    await page.screenshot({
      path: info.outputPath('assistant-connections.png'),
      fullPage: true,
    })
    await page.getByRole('button', { name: 'Revoke Fixture client' }).click()
    await expect(page.getByText('No active tokens.')).toBeVisible()
  } finally {
    fixture('delete')
  }
})
