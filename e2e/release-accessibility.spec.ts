import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { testEnv } from '../scripts/test-services.mjs'

test('checks release entry points for serious accessibility findings', async ({
  page,
}, info) => {
  const email = 'release-accessibility-' + randomUUID() + '@example.test'
  const fixture = (mode: string) =>
    execFileSync(
      process.execPath,
      ['apps/api/test/browser-shop-fixture.mjs', mode, email],
      {
        env: { ...process.env, ...testEnv },
      },
    )
  fixture('admin')
  try {
    await page.goto('/login')
    await page.getByLabel('Email address').fill(email)
    await page.getByLabel('Password', { exact: true }).fill('BrowserShops123!')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL('**/app')
    for (const route of [
      '/app',
      '/app/keywords',
      '/app/keywords/library',
      '/app/products',
      '/app/market-shops',
      '/app/market-library',
      '/app/optimizer',
      '/app/watch',
      '/app/profit',
      '/app/assistant',
      '/app/shops',
      '/app/billing',
      '/app/settings',
      '/app/settings/connections',
      '/app/admin',
      '/',
      '/features',
      '/pricing',
      '/sku-generator',
      '/blog',
      '/help',
      '/contact',
    ]) {
      await page.goto(route)
      await expect(
        page.getByRole('main').getByRole('heading', { level: 1 }),
      ).toBeVisible()
      if (route === '/app' || route === '/app/market-shops') {
        await info.attach(route.slice(route.lastIndexOf('/') + 1), {
          body: await page.screenshot(),
          contentType: 'image/png',
        })
      }
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect
        .soft(
          violations
            .filter(
              ({ impact }) => impact === 'serious' || impact === 'critical',
            )
            .map(({ id, nodes }) => ({
              id,
              targets: nodes.map(({ target }) => target),
            })),
          route,
        )
        .toEqual([])
    }
  } finally {
    fixture('delete')
  }
})
