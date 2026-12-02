import { test, expect, type Page } from '@playwright/test'

/**
 * Daylo draws its own checkbox and radio (.app-checkbox and .app-radio in index.css). In
 * Windows' high contrast, which the WebView2 of the Store copy follows, the engine forces
 * the colours and drops the background image: the chosen radio looked the same as the
 * empty one, and the white tick vanished on a light theme. There the controls go back to
 * the platform's own, which draws its state in the system's colours.
 *
 * Read from the computed style, in a real engine: jsdom applies no stylesheet, so a test
 * there would pass with the CSS gone.
 */

async function openExport(page: Page) {
  const gear = page.locator('[data-testid="settings-button"]:visible')
  if ((await gear.count()) > 0) {
    await gear.click()
  } else {
    await page.locator('[aria-label="More options"]:visible').click()
    await page.getByRole('menu').getByText('Settings', { exact: true }).click()
  }
  await page.getByTestId('settings-export').click()
  await expect(page.getByRole('radio', { name: /json/i })).toBeVisible()
}

async function openActivityForm(page: Page) {
  await page.getByTestId('add-activity-button').click()
  await expect(page.getByTestId('log-for-date-checkbox')).toBeVisible()
}

const appearance = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).appearance)

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
})

test.describe('the app draws its own controls', () => {
  test('radios in Export', async ({ page }) => {
    await openExport(page)
    expect(await appearance(page, 'input[type="radio"]')).toBe('none')
  })

  test('the checkbox in the activity form', async ({ page }) => {
    await openActivityForm(page)
    expect(await appearance(page, '[data-testid="log-for-date-checkbox"]')).toBe('none')
  })
})

test.describe('in high contrast the platform draws them', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' })
  })

  test('radios in Export', async ({ page }) => {
    await openExport(page)
    expect(await appearance(page, 'input[type="radio"]')).toBe('auto')
  })

  test('the checkbox in the activity form', async ({ page }) => {
    await openActivityForm(page)
    expect(await appearance(page, '[data-testid="log-for-date-checkbox"]')).toBe('auto')
  })
})
