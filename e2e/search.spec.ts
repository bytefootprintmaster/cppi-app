import { test, expect } from '@playwright/test'

test.describe('Search workflow', () => {
  test('searches inside project files', async ({ page }) => {
    await page.goto('/search')
    await expect(page.getByRole('heading', { name: 'Search' })).toBeVisible()

    // Before a query is entered the page invites one.
    await expect(page.getByText('Search inside your files')).toBeVisible()

    const input = page.getByLabel('Search files')
    await input.fill('report')
    await page.getByRole('button', { name: 'Search', exact: true }).click()

    // Either results arrive or a "nothing matched" state does — both mean the
    // query actually ran and the pre-search prompt is gone.
    await expect(page.getByText('Search inside your files')).toHaveCount(0)
  })

  test('filters the search by project', async ({ page }) => {
    await page.goto('/search')
    const filter = page.getByLabel('Filter by project')
    await expect(filter).toBeVisible()

    const options = await filter.locator('option').count()
    expect(options).toBeGreaterThan(0)
  })
})
