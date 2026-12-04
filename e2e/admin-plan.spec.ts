import { test, expect } from '@playwright/test'

test.describe('Admin · Plan & packaging workflow', () => {
  test('shows the workspace plan and the packaging ladder', async ({ page }) => {
    await page.goto('/admin/plan')
    await expect(page.getByRole('heading', { name: 'Plan & packaging' })).toBeVisible()

    await expect(page.getByText('This workspace', { exact: true })).toBeVisible()
    await expect(page.getByText('Current plan')).toBeVisible()

    // The three sellable phases are rendered as cards.
    await expect(page.locator('.plan-card').first()).toBeVisible()
    // Exactly one of them is the workspace's current plan.
    await expect(page.getByText('Current', { exact: true })).toBeVisible()
  })
})
