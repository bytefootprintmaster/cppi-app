import { test, expect } from '@playwright/test'
import { createProject, deleteProject, uniqueName } from './helpers'

test.describe('Field capture workflow', () => {
  test('checks in, runs the shift timer and ends the visit', async ({ page }) => {
    const name = uniqueName('Field')
    await createProject(page, name)

    try {
      await page.goto('/inspector')

      // Arriving on a project checks the worker in automatically. Selecting it
      // from the picker is deterministic whether or not the geolocation lookup
      // auto-selects a lone project.
      await page.locator('.field-site').click()
      const picker = page.getByRole('dialog', { name: 'Which project are you at?' })
      await expect(picker).toBeVisible()
      const option = picker.getByRole('button', { name })
      await expect(option).toBeVisible({ timeout: 30_000 })
      await option.click()

      const banner = page.getByLabel('Work session')
      await expect(banner).toBeVisible({ timeout: 30_000 })
      await expect(banner).toContainText('Checked in')

      // Start the manual timer — the banner says the visit is now running.
      await banner.getByRole('button', { name: 'Start work' }).click()
      await expect(banner).toContainText('timer running')

      // Pause for a break, then resume.
      await banner.getByRole('button', { name: 'Pause' }).click()
      await banner.getByRole('button', { name: 'Short break' }).click()
      await expect(banner).toContainText('On a break')

      await banner.getByRole('button', { name: 'Resume' }).click()
      await expect(banner).toContainText('timer running')

      // End the shift — the visit closes and the banner reports it.
      await banner.getByRole('button', { name: 'End' }).click()
      await expect(banner).toContainText('Ended')
      await expect(banner).toContainText('worked')
    } finally {
      await deleteProject(page, name)
    }
  })
})
