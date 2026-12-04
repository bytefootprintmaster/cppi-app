import { test, expect } from '@playwright/test'

test.describe('Regulations workflow', () => {
  test('browses jurisdictions, searches and opens a document', async ({ page }) => {
    await page.goto('/regulations')
    await expect(page.getByRole('heading', { name: 'Regulations' })).toBeVisible()

    // Pick a jurisdiction that has an ingested corpus.
    const jurisdictions = page.locator('.reg-jurisdictions button')
    await expect(jurisdictions.first()).toBeVisible({ timeout: 15_000 })
    await jurisdictions.first().click()

    // Its documents render as cards you can open.
    await expect(page.locator('.reg-doc-title').first()).toBeVisible({ timeout: 15_000 })

    // Search within that jurisdiction.
    const search = page.getByLabel(/Search this jurisdiction/)
    await search.fill('permit')
    await page.getByRole('button', { name: 'Search' }).click()
    await expect(page.locator('.reg-doc-title').first()).toBeVisible({ timeout: 15_000 })

    // Open the first hit in the reader, then close it.
    await page.locator('.reg-doc-title').first().click()
    const reader = page.getByRole('dialog')
    await expect(reader).toBeVisible({ timeout: 15_000 })
    await page.keyboard.press('Escape')
    await expect(reader).toBeHidden()
  })
})
