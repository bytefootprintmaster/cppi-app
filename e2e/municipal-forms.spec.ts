import { test, expect } from '@playwright/test'
import { createProject, deleteProject, openProject, uniqueName } from './helpers'

test.describe('Municipal forms workflow', () => {
  test('keeps project facts and opens a form to auto-fill', async ({ page }) => {
    const name = uniqueName('Forms')
    await createProject(page, name, 'Toronto')

    try {
      await openProject(page, name, 'Forms')

      // The knowledge-base card every form is filled from is always present.
      await expect(page.getByText('Project facts', { exact: true })).toBeVisible()

      const owner = `${name} Holdings`
      await page.getByLabel('Registered owner').fill(owner)
      await page.getByRole('button', { name: 'Save facts' }).click()
      await expect(page.locator('.toast-stack')).toContainText('Project facts saved')

      // When the jurisdiction has an ingested, fillable PDF, the Auto-fill button
      // opens the read-back dialog. Absent/disabled when nothing is ingested yet.
      const autoFill = page.getByRole('button', { name: 'Auto-fill' }).first()
      if ((await autoFill.isVisible().catch(() => false)) && (await autoFill.isEnabled().catch(() => false))) {
        await autoFill.click()
        const dialog = page.getByRole('dialog')
        await expect(dialog).toBeVisible({ timeout: 20_000 })
        await page.keyboard.press('Escape')
        await expect(dialog).toHaveCount(0, { timeout: 10_000 })
      }
    } finally {
      await deleteProject(page, name)
    }
  })
})
