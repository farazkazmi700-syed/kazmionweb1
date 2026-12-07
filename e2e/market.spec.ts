import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { testEnv } from '../scripts/test-services.mjs'

test('filters and compares products, saves a listing, opens its shop and watches it', async ({
  page,
}, info) => {
  const email = 'market-' + randomUUID() + '@example.test'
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
    const navigation = page.getByRole('navigation', { name: 'Workspace' })
    await navigation.getByRole('link', { name: 'Product Finder' }).click()
    await page.getByLabel('Product keyword').fill('ceramic mug')
    await page
      .getByRole('combobox', { name: 'Category', exact: true })
      .selectOption('ceramics')
    await page
      .getByRole('combobox', { name: 'Format', exact: true })
      .selectOption('physical')
    await page.getByRole('button', { name: 'Search products' }).click()
    await expect(page).toHaveURL(/q=ceramic\+mug/)
    await page.getByRole('button', { name: 'Filters', exact: true }).click()
    await page.getByLabel('Min. price (USD)').fill('20')
    await page.getByRole('button', { name: 'Apply filters' }).click()
    await expect(page).toHaveURL(/minPrice=20/)
    const region = page.getByRole('region', { name: 'Product search results' })
    await expect(
      region.getByRole('link', { name: /Ceramic Mug/ }).first(),
    ).toBeVisible()
    await page.screenshot({ path: info.outputPath('product-finder.png') })
    await region
      .getByRole('checkbox', { name: /^Compare.*Ceramic Mug/ })
      .nth(0)
      .check()
    await region
      .getByRole('checkbox', { name: /^Compare.*Ceramic Mug/ })
      .nth(1)
      .check()
    await page
      .getByRole('button', { name: 'Compare (2/4)', exact: true })
      .click()
    const compare = page.getByRole('dialog', { name: 'Compare products' })
    await expect(
      compare.getByRole('columnheader', { name: /Ceramic Mug/ }),
    ).toHaveCount(2)
    await compare.getByRole('button', { name: 'Close dialog' }).click()
    const title = await region
      .getByRole('link', { name: /Ceramic Mug/ })
      .first()
      .textContent()
    await region
      .getByRole('link', { name: /Ceramic Mug/ })
      .first()
      .click()
    const drawer = page.getByRole('dialog', { name: 'Listing detail' })
    await expect(drawer.getByRole('heading', { name: title! })).toBeVisible()
    await drawer
      .getByRole('button', { name: 'Est. monthly sales', exact: true })
      .click()
    await expect(
      drawer.getByRole('heading', { name: 'Similar listings' }),
    ).toBeVisible()
    await page.screenshot({ path: info.outputPath('product-detail.png') })
    await drawer.getByRole('button', { name: 'Save product' }).click()
    const save = page.getByRole('dialog', { name: 'Save product' })
    await save.getByLabel('List name').fill('Ceramic shortlist')
    await save
      .getByRole('button', { name: 'Save product', exact: true })
      .click()
    await expect(save.getByText('Product saved.')).toBeVisible()
    await save.getByRole('button', { name: 'Done', exact: true }).click()
    const shopLink = drawer.locator('.market-drawer-hero').getByRole('link')
    const shop = await shopLink.textContent()
    await shopLink.click()
    await expect(
      page.getByRole('heading', { name: shop!, exact: true }),
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Performance over time' }),
    ).toBeVisible()
    await page
      .getByRole('button', { name: 'Watch ' + shop, exact: true })
      .click()
    await expect(
      page.getByRole('button', { name: 'Unwatch ' + shop, exact: true }),
    ).toBeVisible()
    await page.screenshot({ path: info.outputPath('shop-analyzer.png') })
    await navigation.getByRole('link', { name: 'Shop Finder' }).click()
    await page.getByLabel('Shop search').fill('ceramic')
    await page
      .getByRole('combobox', { name: 'Search by', exact: true })
      .selectOption('niche')
    await page.getByRole('button', { name: 'Search shops' }).click()
    await expect(page).toHaveURL(/mode=niche/)
    await expect(
      page
        .getByRole('region', { name: 'Shop search results' })
        .getByRole('link')
        .first(),
    ).toBeVisible()
    await page.getByRole('link', { name: 'Research library' }).click()
    await expect(
      page.getByRole('heading', { name: 'Ceramic shortlist' }),
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: title!, exact: true }),
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: shop!, exact: true }),
    ).toBeVisible()
  } finally {
    fixture('delete')
  }
})
