import { test, expect, type Page } from './test'
import { asTheAndroidApp } from './large-text'

/**
 * Windows' high contrast, which the WebView2 of the Store copy follows, paints every
 * background in the system's colour. Where a fill is what the eye reads, that left nothing:
 * the whole year one colour, the five boxes of the legend alike, every colour to choose from
 * the same, the switches without a track or a knob, and the weekly strips a row of equal
 * boxes. Those fills keep their colours there now (`forced-color-adjust: none`).
 *
 * Each test reads the fills once as they are and once with forced colors on, in a real
 * engine, and asks for the same colours. jsdom applies no stylesheet, so the unit tests can
 * only read the class.
 */

const today = new Date()
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const daysAgo = (n: number) =>
  iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - n))

// Two activities, done on different days, so the year has more than one level and the
// strips more than one shade.
const DONE = {
  a1: [0, 1, 2, 3, 8, 15, 16, 30],
  a2: [0, 2, 8, 40],
}

async function twoActivities(page: Page) {
  const logs = Object.entries(DONE).flatMap(([activityId, ago]) =>
    ago.map((n) => ({
      id: `${activityId}-${n}`,
      activityId,
      date: daysAgo(n),
      completed: true,
      createdAt: daysAgo(n),
    }))
  )
  await page.addInitScript((logs) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    const at = '2026-01-01T00:00:00.000Z'
    localStorage.setItem(
      'simple-calendar-storage',
      JSON.stringify({
        state: {
          activities: [
            { id: 'a1', name: 'Read', color: '#10B981', createdAt: at, updatedAt: at },
            { id: 'a2', name: 'Run', color: '#8B5CF6', createdAt: at, updatedAt: at },
          ],
          logs,
        },
        version: 0,
      })
    )
  }, logs)
}

const fills = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((all) => all.map((el) => getComputedStyle(el).backgroundColor))

/**
 * The fills as they are, then with forced colors on: the same. `several` asks for more than
 * one colour among them, so a test cannot pass on fills that were all alike to begin with.
 */
async function keepsItsColours(page: Page, selector: string, several = true) {
  await expect(page.locator(selector).first()).toBeVisible()
  await page.emulateMedia({ forcedColors: 'none' })
  const before = await fills(page, selector)
  if (several) expect(new Set(before).size).toBeGreaterThan(1)

  await page.emulateMedia({ forcedColors: 'active' })
  expect(await fills(page, selector)).toEqual(before)
}

test.describe('on a desktop', () => {
  test.beforeEach(async ({ page }) => {
    await twoActivities(page)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    await expect(page.locator('[data-testid="app-header"]')).toBeVisible()
  })

  test('the year', async ({ page }) => {
    await page.getByRole('button', { name: 'Year', exact: true }).first().click()
    await keepsItsColours(page, '[data-testid="day-cell"]')
  })

  test('the legend', async ({ page }) => {
    await page.getByRole('button', { name: 'Year', exact: true }).first().click()
    await keepsItsColours(page, '[aria-label="Activity level legend"] [role="listitem"]:visible')
  })

  test('the colours to choose from', async ({ page }) => {
    await page.getByTestId('add-activity-button').click()
    await keepsItsColours(page, '[role="radiogroup"] [role="radio"][aria-label$="color"]')
  })
})

test('on a phone, the weeks of each activity', async ({ page }) => {
  await twoActivities(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.locator('[data-testid="app-header"]')).toBeVisible()
  await page.getByRole('button', { name: 'Year', exact: true }).click()
  await page.getByRole('button', { name: 'By activity' }).click()
  await keepsItsColours(page, '[data-testid="week-block"]')
})

// The switches are only in the app: reminders and the check-in. The Android app as e2e
// knows it has the reminder on and the check-in off, so both states are there.
test('in the app, the switches on and off', async ({ page }) => {
  await asTheAndroidApp(page, { reminderOn: true, checkin: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.locator('[data-testid="app-header"]')).toBeVisible()
  await page.locator('[aria-label="More options"]:visible').click()
  await page.getByRole('menu').getByText('Settings', { exact: true }).click()

  const tracks = '[role="switch"] > span'
  await expect(page.locator(tracks).first()).toBeVisible()
  const states = await page
    .locator('[role="switch"]')
    .evaluateAll((all) => all.map((el) => el.getAttribute('aria-checked')))
  expect(new Set(states)).toEqual(new Set(['true', 'false']))

  await keepsItsColours(page, tracks)
  // The knob is white in both states: one colour, kept.
  await keepsItsColours(page, `${tracks} > span`, false)
})
