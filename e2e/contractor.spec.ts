import { test, expect } from '@playwright/test'
import { createProject, deleteProject, openProject, uniqueName } from './helpers'

test.describe('Contractor workflow', () => {
  test('issues a scope of work and an invoice', async ({ page }) => {
    const name = uniqueName('Contractor')
    await createProject(page, name)

    try {
      await openProject(page, name, 'Contractor')

      // The Scope of Work builder is a Growth-plan feature. Wait for the panel to
      // finish loading before deciding whether the builder or its gate is shown,
      // otherwise a slow fetch looks like a gated plan.
      const newScope = page.getByRole('button', { name: 'New scope' })
      const gate = page.getByText('The Scope of Work builder is part of the Growth plan')
      await expect(newScope.or(gate)).toBeVisible({ timeout: 20_000 })
      if (await newScope.isVisible()) {
        const scopeTitle = `${name} framing`
        await newScope.click()
        const dialog = page.getByRole('dialog', { name: 'New scope of work' })
        await expect(dialog).toBeVisible()
        await dialog.getByLabel('Title').fill(scopeTitle)
        await dialog.getByPlaceholder('Describe the work').first().fill('Frame the second floor')
        await dialog.getByRole('button', { name: 'Save scope' }).click()
        await expect(page.locator('.toast-stack')).toContainText('Scope of work created')
        await expect(page.getByText(scopeTitle)).toBeVisible({ timeout: 20_000 })
      } else {
        await expect(gate).toBeVisible()
      }

      // Invoicing is a Starter feature, so it is always present.
      const contractor = `${name} Ltd`
      await page.getByRole('button', { name: 'New invoice' }).click()
      const invoice = page.getByRole('dialog', { name: 'New invoice' })
      await expect(invoice).toBeVisible()
      await invoice.getByLabel('Contractor name').fill(contractor)
      await invoice.getByPlaceholder('Describe the work billed').first().fill('Progress draw 1')
      await invoice.getByRole('button', { name: 'Save invoice' }).click()
      await expect(invoice).toHaveCount(0, { timeout: 20_000 })
      await expect(page.getByText(contractor).first()).toBeVisible({ timeout: 20_000 })
    } finally {
      // Deleting the project removes the scope and the invoice with it.
      await deleteProject(page, name)
    }
  })
})
