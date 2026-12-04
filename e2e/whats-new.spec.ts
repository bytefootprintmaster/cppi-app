import { test, expect } from '@playwright/test'

test.describe("What's new workflow", () => {
  test('lists the latest releases from the sidebar', async ({ page }) => {
    await page.goto('/')

    // The changelog is reachable from the sidebar for every role, and is never
    // empty — the newest release always leads the list.
    await page.getByRole('link', { name: "What's new" }).click()
    await expect(page.getByRole('heading', { name: "What's new" })).toBeVisible()

    await expect(page.getByText('Latest', { exact: true })).toBeVisible()
    await expect(
      page.getByText('Field capture, contractors and municipal forms', { exact: true })
    ).toBeVisible()

    // Each change carries a tag and a user-facing sentence.
    await expect(page.getByText('Field capture —', { exact: false })).toBeVisible()
  })
})
