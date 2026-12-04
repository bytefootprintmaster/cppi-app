import { test, expect } from '@playwright/test'
import { CREDENTIALS, signIn } from './helpers'

// This spec proves the sign-in screen itself, so it starts with no session.
test.describe('Sign-in workflow', () => {
  test('rejects a wrong password', async ({ page }) => {
    await page.goto('/login')
    await page.getByPlaceholder('you@company.com').fill('nobody@example.com')
    await page.getByPlaceholder('Enter your password').fill('not-the-right-password')
    await page.getByRole('button', { name: 'Sign in with password' }).click()

    await expect(page.locator('.alert.alert-error')).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
  })

  test('signs in with valid credentials', async ({ page }) => {
    await signIn(page)

    // The token is what the rest of the app (and our stored session) relies on.
    const token = await page.evaluate(() => window.localStorage.getItem('cppi.token'))
    expect(token).toBeTruthy()
  })

  test('signs back out to the login screen', async ({ page }) => {
    await signIn(page)

    await page.getByRole('button', { name: 'Sign out' }).click()

    await expect(page).toHaveURL(/\/login/)
    const token = await page.evaluate(() => window.localStorage.getItem('cppi.token'))
    expect(token).toBeNull()
  })

  test('has a stable credential constant for the suite', () => {
    expect(CREDENTIALS.email).toContain('@')
  })
})
