import { test, expect, type Page } from '@playwright/test'

/**
 * Where the button that opens the activities sits on a screen with no sidebar (#209): at
 * the top, beside Year and Month, unless somebody chose the bottom corner in Settings. The
 * choice is kept across a reload, and in either place the button covers no day once the
 * page is scrolled to where that day is.
 */

const BUTTON = '[data-testid="fab-button"]'
/** Every day of the month on the screen, by the name each one is read out with. */
const DAYS = 'button[aria-label^="20"]:visible'

/**
 * Presses one of the two places in Settings, the way a finger does: on the card. The
 * radio itself is drawn by its card and is not where the press lands.
 */
async function choose(page: Page, place: 'At the top' | 'Bottom corner') {
  await page.getByTestId('activities-button-place').getByText(place, { exact: true }).click()
  await expect(page.getByRole('radio', { name: place })).toBeChecked()
}

async function open(page: Page, width: number, height: number) {
  await page.addInitScript(() => {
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
          logs: [],
        },
        version: 0,
      })
    )
  })
  await page.setViewportSize({ width, height })
  await page.goto('/')
  await expect(page.locator('[data-testid="app-header"]')).toBeVisible()
}

type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** The days the button is drawn over, as their names. */
async function coveredDays(page: Page) {
  const button = (await page.locator(BUTTON).boundingBox())!
  const covered: string[] = []
  for (const day of await page.locator(DAYS).all()) {
    const box = await day.boundingBox()
    if (box !== null && overlap(button, box)) covered.push((await day.getAttribute('aria-label'))!)
  }
  return covered
}

test('is at the top, and the bottom corner chosen in Settings survives a reload', async ({
  page,
}) => {
  await open(page, 390, 844)
  await expect(page.locator(BUTTON)).toHaveCount(1)
  await expect(page.locator(BUTTON)).toHaveAccessibleName('Activities')
  await expect(page.getByTestId('app-bar').locator(BUTTON)).toBeVisible()
  expect((await page.locator(BUTTON).boundingBox())!.height).toBeGreaterThanOrEqual(44)

  await page.locator('[data-testid="settings-button"]:visible').click()
  await choose(page, 'Bottom corner')
  await expect(page.locator(BUTTON)).toHaveCount(1)
  await expect(page.locator(BUTTON)).toHaveAccessibleName('Open activities panel')

  await page.reload()
  await expect(page.locator('[data-testid="app-header"]')).toBeVisible()
  await expect(page.locator(BUTTON)).toHaveCount(1)
  await expect(page.locator(BUTTON)).toHaveAccessibleName('Open activities panel')
  await expect(page.locator(BUTTON)).toBeVisible()

  await page.locator('[data-testid="settings-button"]:visible').click()
  await expect(page.getByRole('radio', { name: 'Bottom corner' })).toBeChecked()
  await choose(page, 'At the top')
  await page.reload()
  await expect(page.locator('[data-testid="app-header"]')).toBeVisible()
  await expect(page.locator(BUTTON)).toHaveAccessibleName('Activities')
})

test('at the top it covers no day on the smallest phone', async ({ page }) => {
  await open(page, 360, 640)
  await expect(page.locator(DAYS).first()).toBeVisible()
  expect(await coveredDays(page)).toEqual([])
})

// In the corner it can cover a day on opening, which the row in Settings says. Scrolled to
// the end, the 64px under the calendar leave the last row clear of it.
test('in the corner, scrolled to the end, it covers no day', async ({ page }) => {
  await open(page, 360, 640)
  await page.locator('[data-testid="settings-button"]:visible').click()
  await choose(page, 'Bottom corner')
  await page.reload()
  await expect(page.locator(BUTTON)).toHaveAccessibleName('Open activities panel')
  await expect(page.locator(DAYS).first()).toBeVisible()

  // The wheel, as a person would scroll, and not scrollTo: what has to be proved is that
  // the page goes that far.
  await page.mouse.move(180, 400)
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 400)
  await page.waitForFunction(
    () => Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight
  )
  expect(await coveredDays(page)).toEqual([])
})

test('is not there at all beside the sidebar', async ({ page }) => {
  await open(page, 1280, 800)
  await expect(page.locator(BUTTON)).toBeHidden()
  await page.locator('[data-testid="settings-button"]:visible').click()
  await expect(page.getByRole('group', { name: 'Completed days' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Activities button' })).toHaveCount(0)
})
