import { test as setup, expect } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
import { CREDENTIALS } from './helpers'

export const STORAGE_STATE = fileURLToPath(new URL('./.auth/admin.json', import.meta.url))

/**
 * Signs the admin in once and saves the browser storage (which holds the
 * `cppi.token` localStorage entry) so the workflow specs can reuse it.
 */
setup('authenticate as the workspace admin', async ({ page }) => {
  await page.goto('/login')
  await page.getByPlaceholder('you@company.com').fill(CREDENTIALS.email)
  await page.getByPlaceholder('Enter your password').fill(CREDENTIALS.password)
  await page.getByRole('button', { name: 'Sign in with password' }).click()

  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible({ timeout: 20_000 })

  fs.mkdirSync(fileURLToPath(new URL('./.auth', import.meta.url)), { recursive: true })
  await page.context().storageState({ path: STORAGE_STATE })
})
