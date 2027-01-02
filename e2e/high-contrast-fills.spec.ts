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

// Held in the middle of a year. On the real date, in the first weeks of January the year on
// screen had only today's days in it, all at one level, and nothing to tell apart.
const today = new Date(2026, 5, 15, 12)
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
  await page.clock.setFixedTime(today)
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

/**
 * An empty day is an outline under forced colors, in a light and in a dark theme: the
 * system's background, a 1px border of another colour, the same size as a day that was
 * done, and a colour none of the done ones has. The size is compared with a done day on
 * the same screen and not with the same day without forced colors: the whole block moves
 * by a fraction of a pixel when they come on, the legend's empty box too, which always had
 * its border. Daylo's light gray was the brightest
 * thing on a dark high-contrast screen, ahead of the days that were done.
 */
async function emptyIsAnOutline(page: Page, empty: string, done: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await expect(page.locator(empty).first()).toBeVisible()
    await page.emulateMedia({ forcedColors: 'active', colorScheme })
    const look = await page
      .locator(empty)
      .first()
      .evaluate((el) => {
        const style = getComputedStyle(el)
        return {
          fill: style.backgroundColor,
          width: style.borderTopWidth,
          line: style.borderTopColor,
        }
      })
    expect(look.width, colorScheme).toBe('1px')
    expect(look.line, colorScheme).not.toBe(look.fill)
    expect(await fills(page, done), colorScheme).not.toContain(look.fill)
    // Within 0.05px: the grid rounds its columns differently, and a border that added to
    // the box would add 2px.
    const box = await page.locator(empty).first().boundingBox()
    const doneBox = await page.locator(done).first().boundingBox()
    expect(box?.width, colorScheme).toBeCloseTo(doneBox?.width ?? 0, 1)
    expect(box?.height, colorScheme).toBeCloseTo(doneBox?.height ?? 0, 1)
  }
}

const DAY = '[data-testid="day-cell"]'
const LEGEND = '[aria-label="Activity level legend"] [role="listitem"]:visible'
const WEEK = '[data-testid="week-block"]'

test.describe('on a desktop', () => {
  test.beforeEach(async ({ page }) => {
    await twoActivities(page)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    await expect(page.locator('[data-testid="app-header"]')).toBeVisible()
  })

  test.describe('the year', () => {
    test.beforeEach(async ({ page }) => {
      await page.getByRole('button', { name: 'Year', exact: true }).first().click()
    })

    test('keeps the colours of the days that were done', async ({ page }) => {
      await keepsItsColours(page, `${DAY}:not([data-level="0"])`)
    })

    test('draws an empty day as an outline', async ({ page }) => {
      await emptyIsAnOutline(page, `${DAY}[data-level="0"]`, `${DAY}:not([data-level="0"])`)
    })

    test('keeps the colours of the legend, and its empty box is an outline', async ({ page }) => {
      await keepsItsColours(page, `${LEGEND}:not(:first-child)`)
      await emptyIsAnOutline(page, `${LEGEND}:first-child`, `${LEGEND}:not(:first-child)`)
    })
  })

  test('the colours to choose from', async ({ page }) => {
    await page.getByTestId('add-activity-button').click()
    await keepsItsColours(page, '[role="radiogroup"] [role="radio"][aria-label$="color"]')
  })

  test('the colour dot of each activity in the list', async ({ page }) => {
    await keepsItsColours(page, '[data-testid="activity-item"] [style*="background-color"]:visible')
  })
})

test.describe('on a phone, the weeks of each activity', () => {
  test.beforeEach(async ({ page }) => {
    await twoActivities(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await expect(page.locator('[data-testid="app-header"]')).toBeVisible()
    await page.getByRole('button', { name: 'Year', exact: true }).click()
    await page.getByRole('button', { name: 'By activity' }).click()
  })

  test('keep the colours of the weeks with days in them', async ({ page }) => {
    await keepsItsColours(page, `${WEEK}:not([data-days="0"])`)
  })

  test('draw an empty week as an outline', async ({ page }) => {
    await emptyIsAnOutline(page, `${WEEK}[data-days="0"]`, `${WEEK}:not([data-days="0"])`)
  })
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
