import { expect, type Page } from '@playwright/test'

/** Credentials for the bootstrap admin account (see `.env` BOOTSTRAP_ADMIN_*). */
export const CREDENTIALS = {
  email: process.env.E2E_EMAIL ?? 'harikrishnanmidhun2025@gmail.com',
  password: process.env.E2E_PASSWORD ?? 'Plesk..55!'
}

let seq = 0

/** A collision-proof name for anything a test creates and later cleans up. */
export function uniqueName(prefix: string): string {
  seq += 1
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(2, 14)
  return `E2E ${prefix} ${stamp}-${seq}`
}

/** A collision-proof email for throwaway users and invitations. */
export function uniqueEmail(prefix: string): string {
  seq += 1
  return `${prefix}-${Date.now().toString(36)}-${seq}@e2e.example.com`
}

/** Sign in through the real login form and wait for the dashboard to render. */
export async function signIn(page: Page, email = CREDENTIALS.email, password = CREDENTIALS.password) {
  await page.goto('/login')
  await page.getByPlaceholder('you@company.com').fill(email)
  await page.getByPlaceholder('Enter your password').fill(password)
  await page.getByRole('button', { name: 'Sign in with password' }).click()
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible({ timeout: 20_000 })
}

/**
 * Create a project from the Projects page and wait for its card to appear.
 * The header action is scoped deliberately: an empty portfolio renders a second
 * "New project" button inside the empty state.
 */
export async function createProject(page: Page, name: string, city = 'Toronto') {
  await page.goto('/sites')
  await page.locator('.topbar').getByRole('button', { name: 'New project' }).click()

  const dialog = page.getByRole('dialog', { name: 'New project' })
  await expect(dialog).toBeVisible()
  await dialog.getByPlaceholder('e.g. Riverside Apartments — Phase 2').fill(name)
  // A city is required so the map can place the pin.
  await dialog.getByPlaceholder('e.g. Toronto').fill(city)
  await dialog.getByRole('button', { name: 'Create project' }).click()

  await expect(page.getByRole('link', { name: `Open ${name}` })).toBeVisible({ timeout: 20_000 })
}

/**
 * Create a project that already carries a pin, as the signed-in admin, so map
 * surfaces render without waiting on the live geocoder. The auth token lives in
 * localStorage, so read it into the request's Authorization header first.
 */
export async function createLocatedProject(page: Page, name: string, city = 'Toronto') {
  await page.goto('/')
  const token = await page.evaluate(() => localStorage.getItem('cppi.token'))
  const response = await page.request.post('/api/sites', {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    data: { name, city, lat: 43.6532, lng: -79.3832 }
  })
  if (!response.ok()) throw new Error(`Could not create project ${name}: ${response.status()}`)
}

/**
 * Open a created project's detail page and optionally switch to one of its tabs.
 * The project heading confirms the page is the one we asked for before any tab
 * is clicked, so a slow load never turns into a wrong-element click.
 */
export async function openProject(page: Page, name: string, tab?: string) {
  await page.goto('/sites')
  await page.getByRole('link', { name: `Open ${name}` }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible({ timeout: 20_000 })
  if (tab) {
    await page.getByRole('tab', { name: tab }).click()
  }
}

/** Delete a project through its card overflow menu and wait for it to disappear. */
export async function deleteProject(page: Page, name: string) {
  await page.goto('/sites')
  const card = page.getByRole('link', { name: `Open ${name}` })
  await expect(card).toBeVisible({ timeout: 20_000 })
  await card.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page
    .getByRole('dialog', { name: 'Delete project' })
    .getByRole('button', { name: 'Delete project' })
    .click()
  await expect(page.getByRole('link', { name: `Open ${name}` })).toHaveCount(0, { timeout: 20_000 })
}
