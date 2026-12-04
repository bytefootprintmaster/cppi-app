import { test, expect } from '@playwright/test'
import { uniqueEmail } from './helpers'

test.describe('Admin · Invitations workflow', () => {
  test('creates an invitation and revokes it', async ({ page }) => {
    const email = uniqueEmail('invite')

    await page.goto('/admin/invites')
    await expect(page.getByRole('heading', { name: 'Invitations' })).toBeVisible()

    await page.getByRole('button', { name: 'New invitation' }).click()
    const dialog = page.getByRole('dialog', { name: 'New invitation' })
    await expect(dialog).toBeVisible()
    await dialog.getByLabel(/Restrict to email/).fill(email)
    await dialog.getByLabel('Note (optional)').fill('E2E automated invite')
    await dialog.getByRole('button', { name: 'Create invitation' }).click()
    await expect(dialog).toBeHidden()

    // The new invitation shows up in the list.
    const row = page.locator('tr', { hasText: email })
    await expect(row).toBeVisible({ timeout: 15_000 })

    // Clean up: revoke it through the row's overflow menu. Revoking marks the
    // record revoked — the app keeps it for the audit trail rather than deleting it.
    await row.getByRole('button', { name: 'More actions' }).click()
    await page.getByRole('menuitem', { name: 'Revoke' }).click()
    await page
      .getByRole('dialog', { name: 'Revoke invitation' })
      .getByRole('button', { name: 'Revoke link' })
      .click()

    await expect(page.locator('tr', { hasText: email }).getByText('revoked')).toBeVisible({
      timeout: 15_000
    })
  })
})
