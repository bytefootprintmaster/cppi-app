import { test, expect } from '@playwright/test'
import { createProject, deleteProject, openProject, uniqueName } from './helpers'

test.describe('Inbound project email workflow', () => {
  test('shows the project address and issues a new one', async ({ page }) => {
    const name = uniqueName('Inbound')
    await createProject(page, name)

    try {
      await openProject(page, name, 'Email')

      const aliasCard = page.getByText('Project email address', { exact: true })
      const gate = page.getByText(/Inbound project email is part of a higher plan/)
      await expect(aliasCard.or(gate)).toBeVisible({ timeout: 20_000 })

      // On this workspace the feature is included, so the address card is shown.
      if (await aliasCard.isVisible()) {
        const alias = page.locator('.inbound-alias-value')
        await expect(alias).toBeVisible()
        const before = (await alias.textContent())?.trim() ?? ''
        expect(before.length).toBeGreaterThan(0)
        expect(before).toContain('@')

        // Issuing a new address rotates it through a confirmation dialog.
        await page.getByRole('button', { name: 'New address' }).click()
        await page
          .getByRole('dialog', { name: 'New email address' })
          .getByRole('button', { name: 'Issue a new address' })
          .click()
        await expect(alias).not.toHaveText(before, { timeout: 20_000 })

        await expect(page.getByText('Received', { exact: true })).toBeVisible()
      }
    } finally {
      // Deleting the project discards its alias and any received messages.
      await deleteProject(page, name)
    }
  })
})
