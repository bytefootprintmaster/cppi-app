import { test, expect } from '@playwright/test'
import { createProject, deleteProject, uniqueName } from './helpers'

test.describe('Projects workflow', () => {
  test('creates a project and cleans it up', async ({ page }) => {
    const name = uniqueName('Project')
    await createProject(page, name)
    await deleteProject(page, name)
  })

  test('searches and filters the project list', async ({ page }) => {
    const name = uniqueName('List')
    await createProject(page, name)
    try {
      await page.goto('/sites')
      await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible()

      // Search narrows to the project we just created.
      await page.getByLabel('Search projects').fill(name)
      await expect(page.getByRole('link', { name: `Open ${name}` })).toBeVisible()

      // A term that cannot exist shows the explicit empty state.
      await page.getByLabel('Search projects').fill('zzz-no-such-project-xyz')
      await expect(page.getByText('No matching projects')).toBeVisible()

      // Status filter and sort stay on the same project.
      await page.getByLabel('Search projects').fill('')
      await page.getByLabel('Filter by status').selectOption('planning')
      await page.getByLabel('Sort projects').selectOption('name')
      await expect(page.getByRole('link', { name: `Open ${name}` })).toBeVisible()
    } finally {
      await deleteProject(page, name)
    }
  })
})
