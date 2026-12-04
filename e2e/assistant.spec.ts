import { test, expect } from '@playwright/test'

test.describe('Assistant workflow', () => {
  test('loads and reports whether the assistant service is reachable', async ({ page }) => {
    await page.goto('/chat')
    await expect(page.getByRole('heading', { name: 'Assistant' })).toBeVisible()

    // The status pill is always present; its wording reflects reachability.
    const status = page.locator('.chat-status')
    await expect(status).toBeVisible()
    await expect(status).toHaveText(/Assistant (ready|offline)/)

    const offlineNotice = page.locator('.chat-service-notice')
    if (await offlineNotice.isVisible()) {
      // Locally the agent token is unset, so the composer is disabled and the
      // page explains why instead of pretending to answer.
      await expect(offlineNotice).toContainText('Assistant unavailable')
      await expect(page.getByRole('button', { name: 'Send message' })).toBeDisabled()
    } else {
      // With a live service the send control is available. The empty-state
      // prompt only shows until the conversation has any messages in it, so we
      // assert the composer itself rather than the prompt.
      await expect(page.getByLabel('Message the assistant')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Send message' })).toBeVisible()
    }
  })
})
