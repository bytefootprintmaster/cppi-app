import { test, expect } from '@playwright/test'

test.describe('Site reports workflow', () => {
  test('shows received reports from the field app', async ({ page }) => {
    await page.goto('/site-reports')
    await expect(page.getByRole('heading', { name: 'Site reports' })).toBeVisible()
    await expect(page.getByText('Received reports')).toBeVisible()

    // Refreshing re-reads the inbox without changing the page.
    await page.getByRole('button', { name: 'Refresh' }).click()
    await expect(page.getByText('Received reports')).toBeVisible()
  })
})
