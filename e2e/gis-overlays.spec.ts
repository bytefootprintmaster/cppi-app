import { test, expect } from '@playwright/test'
import { createLocatedProject, deleteProject, uniqueName } from './helpers'

test.describe('GIS overlay workflow', () => {
  test('draws the municipal overlay layers and toggles one', async ({ page }) => {
    // The portfolio map only renders once a project is located, so seed one.
    const name = uniqueName('GIS')
    await createLocatedProject(page, name)

    try {
      await page.goto('/')
      await page.getByRole('tab', { name: 'Map' }).click()

      const toggles = page.locator('.map-layer-toggles')
      await expect(toggles).toBeVisible({ timeout: 20_000 })

      // The pack is grouped into named sections, each holding switchable layers.
      await expect(toggles.locator('.map-layer-section').first()).toBeVisible()
      const layer = toggles.locator('button.map-layer-toggle').first()
      await expect(layer).toBeVisible()

      const before = await layer.getAttribute('aria-pressed')
      await layer.click()
      await expect(layer).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true')
    } finally {
      await deleteProject(page, name)
    }
  })
})
