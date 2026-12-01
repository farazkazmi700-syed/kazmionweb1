import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { browserRedisUrl, testEnv } from '../scripts/test-services.mjs'

test('connects a demo shop, watches sync, switches shops and disconnects', async ({
  page,
}, info) => {
  const email = 'shops-' + randomUUID() + '@example.test'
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
    await page.goto('/login')
    await page.getByLabel('Email address').fill(email)
    await page.getByLabel('Password', { exact: true }).fill('BrowserShops123!')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page
      .getByRole('navigation', { name: 'Workspace' })
      .getByRole('link', { name: 'Connected shops' })
      .click()
    await page.getByRole('button', { name: 'Connect demo shop' }).click()
    await expect(page.getByText(/Sync queued/)).toBeVisible()
    worker = spawn(process.execPath, ['apps/worker/dist/main.js'], {
      env,
      stdio: 'ignore',
    })
    await expect(page.getByText(/Last synced/)).toBeVisible()
    const juniper = page
      .getByRole('article')
      .filter({ hasText: 'Juniper Paper Studio' })
    await expect(juniper.locator('dd')).toHaveText(['1', '1', '1', '1'])
    fixture('second')
    await page.reload()
    const active = page.getByRole('combobox', { name: 'Active shop' })
    await active.selectOption({ label: 'Cedar Fixture Studio' })
    const chosen = await active.inputValue()
    await page.reload()
    await expect(active).toHaveValue(chosen)
    await page.screenshot({ path: info.outputPath('connected-shops.png') })
    await juniper
      .getByRole('button', { name: 'Disconnect', exact: true })
      .click()
    await page
      .getByRole('button', { name: 'Disconnect shop', exact: true })
      .click()
    await expect(
      juniper.getByText('Disconnected', { exact: true }),
    ).toBeVisible()
    await expect(juniper.locator('dd')).toHaveText(['1', '1', '1', '1'])
    await juniper.getByRole('button', { name: 'Delete retained data' }).click()
    await page.getByRole('button', { name: 'Delete data', exact: true }).click()
    await expect(juniper).toHaveCount(0)
    await expect(active).toHaveValue(chosen)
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
