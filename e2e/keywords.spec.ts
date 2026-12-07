import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { testEnv } from '../scripts/test-services.mjs'

test('researches, filters, saves, exports and tracks a keyword', async ({
  page,
}, info) => {
  const email = 'keywords-' + randomUUID() + '@example.test'
  const fixture = (mode: string) =>
    execFileSync(
      process.execPath,
      ['apps/api/test/browser-shop-fixture.mjs', mode, email],
      { env: { ...process.env, ...testEnv } },
    )
  fixture('create')
  try {
    await page.goto('/login')
    await page.getByLabel('Email address').fill(email)
    await page.getByLabel('Password', { exact: true }).fill('BrowserShops123!')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page
      .getByRole('navigation', { name: 'Workspace' })
      .getByRole('link', { name: 'Keyword Finder' })
      .click()
    await page.getByRole('link', { name: 'Keyword library' }).click()
    await page.getByRole('button', { name: 'New list' }).click()
    await page.getByLabel('List name').fill('Ceramics')
    await page.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Ceramics' })).toBeVisible()
    await page.getByRole('link', { name: 'Back to Keyword Finder' }).click()
    const keyword = page.getByRole('combobox', { name: 'Keyword', exact: true })
    await keyword.fill('ceram')
    await expect(
      page.getByRole('option', { name: 'ceramic mug', exact: true }),
    ).toBeVisible()
    await keyword.press('ArrowDown')
    await keyword.press('Enter')
    await expect(keyword).toHaveValue('ceramic mug')
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Keyword results' }),
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'ceramic mug', exact: true }),
    ).toBeVisible()
    await page.screenshot({ path: info.outputPath('keyword-finder.png') })
    await page
      .getByRole('button', { name: 'Save ceramic mug', exact: true })
      .click()
    await page
      .getByRole('dialog')
      .getByRole('combobox', { name: 'Choose a list' })
      .selectOption({ label: 'Ceramics' })
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Save keyword', exact: true })
      .click()
    await expect(page.getByText('Keyword saved to your list.')).toBeVisible()
    await page
      .getByRole('button', { name: 'Est. searches', exact: true })
      .click()
    await expect(page).toHaveURL(/sort=volume/)
    await page.getByRole('button', { name: 'Filters', exact: true }).click()
    await page.getByLabel('Min. niche score').fill('0')
    await page.getByRole('button', { name: 'Apply filters' }).click()
    await expect(page).toHaveURL(/minScore=0/)
    await page.getByRole('button', { name: 'Save search', exact: true }).click()
    await page.getByLabel('Search name').fill('Ceramic demand')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Save search', exact: true })
      .click()
    await expect(page.getByText('Search saved to your library.')).toBeVisible()
    const pending = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export CSV' }).click()
    const artifact = await pending
    expect(artifact.suggestedFilename()).toBe('sellerscope-keywords.csv')
    const csvPath = info.outputPath('keyword-export.csv')
    await artifact.saveAs(csvPath)
    expect(await readFile(csvPath, 'utf8')).toContain('Est. monthly searches')
    await page.getByRole('link', { name: 'Keyword library' }).click()
    await page.getByRole('button', { name: 'Rename Ceramic demand' }).click()
    await page.getByLabel('Search name').fill('Ceramic ideas')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Save changes' })
      .click()
    await page.getByRole('button', { name: 'Run Ceramic ideas' }).click()
    await expect(page).toHaveURL(/minScore=0/)
    await page.getByRole('link', { name: 'Keyword library' }).click()
    await page.getByRole('link', { name: 'ceramic mug', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Trend and seasonality' }),
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Long-tail variations' }),
    ).toBeVisible()
    await page
      .getByRole('button', { name: 'Track keyword', exact: true })
      .click()
    await expect(
      page.getByRole('button', { name: 'Stop tracking', exact: true }),
    ).toBeVisible()
    await page.screenshot({ path: info.outputPath('keyword-detail.png') })
  } finally {
    fixture('delete')
  }
})
