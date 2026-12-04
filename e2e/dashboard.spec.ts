import { test, expect } from '@playwright/test'
import { createProject, deleteProject, uniqueName } from './helpers'

test.describe('Dashboard workflow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible()
  })

  test('shows the portfolio overview and switches Tracker/Map', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Customise KPIs' })).toBeVisible()
    // The page-action link lives in the top bar; the sidebar also has a
    // "Projects" link, so scope the assertion to the header.
    await expect(page.locator('.topbar').getByRole('link', { name: 'Projects' })).toBeVisible()

    await page.getByRole('tab', { name: 'Map' }).click()
    await expect(page.getByRole('tabpanel')).toBeVisible()
    await page.getByRole('tab', { name: 'Tracker' }).click()
    await expect(page.getByRole('tabpanel')).toBeVisible()
  })

  test('customises the dashboard KPIs', async ({ page }) => {
    await page.getByRole('button', { name: 'Customise KPIs' }).click()

    const dialog = page.getByRole('dialog', { name: 'Dashboard KPIs' })
    await expect(dialog).toBeVisible()

    await dialog.getByRole('button', { name: 'Save dashboard' }).click()
    await expect(dialog).toBeHidden()
  })

  test('navigates to the projects list', async ({ page }) => {
    await page.locator('.topbar').getByRole('link', { name: 'Projects' }).click()
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible()
  })

  test('searches the portfolio', async ({ page }) => {
    const name = uniqueName('Dash')
    await createProject(page, name)
    try {
      await page.goto('/')
      await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible()

      const search = page.getByLabel('Search projects')
      await search.fill(name)
      await expect(page.getByText(name).first()).toBeVisible()

      await search.fill('zzz-no-such-project-xyz')
      await expect(page.getByText('No matching projects').first()).toBeVisible()
    } finally {
      await deleteProject(page, name)
    }
  })
})
