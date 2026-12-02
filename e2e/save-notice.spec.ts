import { test, expect, devices, type Page } from '@playwright/test'

/**
 * The card that says a write failed, in Chromium: the engine of the Android WebView and of
 * WebView2. It anchors the scroll by itself, which WebKitGTK does not, and an earlier
 * version of this card that compensated the scroll by hand moved the calendar twice here.
 *
 * The card is now always fixed at the top of the screen and never takes space in the page,
 * so the questions are only these: is it on screen, can it be pressed where it is drawn,
 * and did nothing on the page move when it came. Asked with the Year view scrolled to the
 * bottom and with the day sheet open, the two moments a write is likeliest to fail.
 */
test.use({
  ...devices['Pixel 7'],
  viewport: { width: 390, height: 640 },
  isMobile: true,
  hasTouch: true,
})

const CARD = '[data-testid="save-notice"]'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'simple-calendar-storage',
      JSON.stringify({
        state: {
          activities: ['Read', 'Walk', 'Stretch', 'Water'].map((name, i) => ({
            id: `a${i + 1}`,
            name,
            color: '#10B981',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          })),
          logs: [],
        },
        version: 0,
      })
    )
  })
  await page.goto('/')
})

/** From here on every write is refused, as by a full disk. */
const breakTheDisk = (page: Page) =>
  page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('quota exceeded', 'QuotaExceededError')
    }
  })

/**
 * Whether the card is inside the window, and whether a press at the middle of it, of its
 * Export and of its cross lands on the card and not on something drawn over it.
 */
const pressable = (page: Page) =>
  page.evaluate((selector) => {
    const card = document.querySelector(selector) as HTMLElement
    const hit = (el: Element) => {
      const b = el.getBoundingClientRect()
      const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
      return top !== null && card.contains(top)
    }
    const box = card.getBoundingClientRect()
    return {
      inWindow: box.top >= 0 && box.bottom <= window.innerHeight,
      card: hit(card),
      exportButton: hit(card.querySelector('[data-testid="save-notice-export"]')!),
      cross: hit(card.querySelector('[data-testid="save-notice-dismiss"]')!),
    }
  }, CARD)

const all = { inWindow: true, card: true, exportButton: true, cross: true }

test('with the Year view scrolled to the bottom, it is on screen and nothing moves', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Year', exact: true }).first().click()
  await expect(page.locator('[data-testid="month-card-name"]:visible').first()).toBeVisible()
  await page.waitForTimeout(600)
  await page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight))
  await page.waitForTimeout(300)
  const september = () =>
    page.evaluate(() => {
      const seen = [...document.querySelectorAll('[data-testid="month-card-name"]')].find(
        (e) =>
          e.textContent?.trim() === 'Sep' && e.getClientRects().length > 0 && !e.closest('[inert]')
      )
      return Math.round(seen!.getBoundingClientRect().top)
    })
  const before = await september()
  const scrolled = await page.evaluate(() => window.scrollY)
  expect(scrolled).toBeGreaterThan(0)

  await breakTheDisk(page)
  // A write from a control that is out of view, and that does not change the page's height.
  await page.evaluate(() => {
    const prev = [...document.querySelectorAll<HTMLElement>('[aria-label="Previous year"]')].find(
      (e) => e.getClientRects().length > 0 && !e.closest('[inert]')
    )
    prev!.click()
  })

  await expect(page.locator(CARD)).toBeVisible()
  await page.waitForTimeout(300)
  expect(await pressable(page)).toEqual(all)
  expect(await september()).toBe(before)
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled)

  await page.locator(CARD).getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.locator(CARD)).toHaveCount(0)
  expect(await september()).toBe(before)
})

test('with the day sheet open, it is over the sheet and Export opens over it', async ({ page }) => {
  await page.getByTestId('log-today-bar').first().click()
  const sheet = page.getByTestId('quicklog-modal')
  await expect(sheet).toBeVisible()
  await expect(sheet).toHaveAttribute('data-armed', 'true')

  await breakTheDisk(page)
  await page.getByTestId('quicklog-activity-checkbox').first().click()

  await expect(page.locator(CARD)).toBeVisible()
  await page.waitForTimeout(300)
  expect(await pressable(page)).toEqual(all)
  await expect(page.getByRole('alert', { name: /could not save/ })).toBeVisible()

  await page.locator(CARD).getByRole('button', { name: 'Export' }).click()
  await expect(page.getByRole('dialog', { name: /export/i })).toBeVisible()
  await expect(sheet).toBeVisible()
})
