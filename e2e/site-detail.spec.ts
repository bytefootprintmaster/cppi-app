import { test, expect } from '@playwright/test'
import { createProject, deleteProject, uniqueName } from './helpers'

test.describe('Project detail workflow', () => {
  test('opens a project and moves through its tabs', async ({ page }) => {
    const name = uniqueName('Detail')
    await createProject(page, name, 'Ottawa')

    try {
      const card = page.getByRole('link', { name: `Open ${name}` })
      await card.click()

      await expect(page.getByRole('heading', { name })).toBeVisible()

      const tabs = page.getByRole('tab')
      expect(await tabs.count()).toBeGreaterThan(3)

      for (const label of ['Timeline', 'Files', 'Remarks', 'Overview']) {
        const tab = page.getByRole('tab', { name: label })
        if ((await tab.count()) > 0) {
          await tab.click()
          await expect(page.getByRole('tabpanel')).toBeVisible()
        }
      }
    } finally {
      // Clean up the project we created, leaving the workspace unchanged.
      await deleteProject(page, name)
    }
  })
})
