import { test, expect } from '@playwright/test'

test.describe('Settings workflow', () => {
  test('shows the integration settings', async ({ page }) => {
    await page.goto('/settings')
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
    await expect(page.getByText('Integrate')).toBeVisible()

    // Gmail and Drive are the two integrations this workspace can connect.
    await expect(page.getByText('Gmail', { exact: true })).toBeVisible()
    await expect(page.getByText('Google Drive', { exact: true })).toBeVisible()
  })
})
