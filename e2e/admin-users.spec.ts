import { test, expect } from '@playwright/test'
import { uniqueEmail, uniqueName } from './helpers'

test.describe('Admin · Users & roles workflow', () => {
  test('lists the team and searches them', async ({ page }) => {
    await page.goto('/admin/users')
    await expect(page.getByRole('heading', { name: 'Users & roles' })).toBeVisible()
    await expect(page.getByText('Team')).toBeVisible()

    await page.getByLabel('Search users by name or email').fill('zzz-no-such-user-xyz')
    await expect(page.getByText('No users found')).toBeVisible()
    await page.getByLabel('Search users by name or email').fill('')
  })

  test('adds a user and removes them again', async ({ page }) => {
    const name = uniqueName('User')
    const email = uniqueEmail('user')

    await page.goto('/admin/users')
    await page.getByRole('button', { name: 'Add user' }).click()

    const dialog = page.getByRole('dialog', { name: 'Add user' })
    await expect(dialog).toBeVisible()
    await dialog.getByPlaceholder('e.g. Site Manager').fill(name)
    await dialog.getByPlaceholder('user@company.com').fill(email)
    await dialog.getByLabel('Role').selectOption('viewer')
    await dialog.getByPlaceholder('Create a password').fill('E2e-password-123')
    await dialog.getByRole('button', { name: 'Create user' }).click()
    await expect(dialog).toBeHidden({ timeout: 15_000 })

    // The new person is in the team table.
    const row = page.locator('tr', { hasText: email })
    await expect(row).toBeVisible({ timeout: 15_000 })

    // Clean up: remove the throwaway account.
    await row.getByRole('button', { name: 'More actions' }).click()
    await page.getByRole('menuitem', { name: 'Remove' }).click()
    await page
      .getByRole('dialog', { name: 'Remove user' })
      .getByRole('button', { name: 'Remove user' })
      .click()

    await expect(page.locator('tr', { hasText: email })).toHaveCount(0, { timeout: 15_000 })
  })
})
