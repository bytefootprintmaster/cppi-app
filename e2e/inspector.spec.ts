import { test, expect } from '@playwright/test'

test.describe('Site inspector workflow', () => {
  test('presents the field capture tiles and reports list', async ({ page }) => {
    await page.goto('/inspector')

    // The four capture actions a worker uses on site.
    await expect(page.getByRole('button', { name: /Dictate/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Camera/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Files/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Execute/ })).toBeVisible()

    // "Dictate" opens the remarks sheet, which closes on Escape.
    await page.getByRole('button', { name: /Dictate/ }).click()
    const remarks = page.getByRole('dialog', { name: 'Remarks' })
    await expect(remarks).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(remarks).toBeHidden()

    // Previous reports is reachable from the field shell.
    await page.getByRole('link', { name: 'My previous reports' }).click()
    await expect(page.getByRole('heading', { name: 'My reports' })).toBeVisible()
  })
})
