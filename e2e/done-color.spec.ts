import { test, expect } from '@playwright/test'

/**
 * The color of a completed day (#207), chosen in Settings and kept: the month behind the
 * panel changes as it is pressed, and the choice is still there after a reload.
 */

const today = new Date()
const pad = (n: number) => String(n).padStart(2, '0')
const TENTH = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-10`

test.beforeEach(async ({ page }) => {
  await page.addInitScript((date) => {
    // Only the first time: a reload has to find what the app wrote, not the seed again.
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    localStorage.setItem(
      'simple-calendar-storage',
      JSON.stringify({
        state: {
          activities: [
            {
              id: 'a1',
              name: 'Read',
              color: '#10B981',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          logs: [{ id: 'l1', activityId: 'a1', date, completed: true, createdAt: date }],
        },
        version: 0,
      })
    )
  }, TENTH)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  await expect(page.locator('[data-testid="app-header"]')).toBeVisible()
})

const tenth = (page: import('@playwright/test').Page) =>
  page.getByRole('button', { name: new RegExp(`^${TENTH},`) })

test('a done day is green until something else is chosen, and keeps the choice', async ({
  page,
}) => {
  await expect(tenth(page)).toHaveCSS('background-color', 'rgb(236, 253, 245)')

  await page.locator('[data-testid="settings-button"]:visible').click()
  await page.getByRole('radio', { name: 'Pink' }).check()
  await expect(tenth(page)).toHaveCSS('background-color', 'rgb(255, 241, 242)')

  await page.reload()
  await expect(page.locator('[data-testid="app-header"]')).toBeVisible()
  await expect(tenth(page)).toHaveCSS('background-color', 'rgb(255, 241, 242)')
})

test('None leaves a done day white, as the month was', async ({ page }) => {
  await page.locator('[data-testid="settings-button"]:visible').click()
  await page.getByRole('radio', { name: 'None' }).check()
  await expect(tenth(page)).toHaveCSS('background-color', 'rgb(255, 255, 255)')
})
