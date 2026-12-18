import { test, expect, devices } from './test'
import { daySheetTakesPresses } from './day-sheet-takes-presses'

/**
 * The day sheet coming and going, measured frame by frame.
 *
 * Henfry, with 1.4.1 on a phone: it appears and disappears at once. Nothing in jsdom could
 * have said so, because there the transition is a class name; and nothing in the tests of
 * the component could either, because they all rendered it with a day already chosen,
 * which is a sheet that has no first frame to be off the screen in.
 *
 * So this records the sheet's own transform on every frame from inside the page, the same
 * way the carousel's landing is measured, and asks the only two questions that matter: did
 * it travel on the way in, and was it still there travelling on the way out.
 */
test.use({ ...devices['Pixel 7'], isMobile: true, hasTouch: true })

const SHEET = '[data-testid="quicklog-modal"]'
/**
 * A day in the month grid: they have no test id, but their label is a date. Read by its
 * ending, which is "activity completed" on a day with one done, and leaving out the phone's
 * Today bar, whose label ends the same way.
 */
const DAY = 'button[aria-label$=" completed"]:not([data-testid="log-today-bar"])'

/**
 * Where the sheet is on the screen, every frame, from inside the page.
 *
 * Its top edge rather than its transform: Tailwind moves this one with the `translate`
 * property and not with `transform`, so `getComputedStyle(node).transform` is `none` for
 * the whole journey and reads as a sheet that never moved. The rectangle does not care
 * which property put it there, which is the reason to ask the rectangle.
 */
async function watch(page: import('@playwright/test').Page) {
  await page.evaluate((selector) => {
    const w = window as unknown as { __seen: number[] }
    w.__seen = []
    const tick = () => {
      const node = document.querySelector(selector)
      if (node) w.__seen.push(Math.round(node.getBoundingClientRect().top))
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, SHEET)
}

const seen = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { __seen: number[] }).__seen)

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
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
  // Daylo opens on today, so the clock decides which month's days are on screen, and which
  // of them is the first. Pinned, so the same day is tapped whatever month this runs in.
  // Only Date is pinned: timers and animations run as they would.
  await page.clock.setFixedTime(new Date('2026-11-13T12:00:00'))
  await page.goto('/')
  // Month, because the days live there: the year on a phone is twelve cards and no squares.
  await expect(page.locator(DAY).first()).toBeVisible()
})

test('the day sheet comes up from under the edge instead of being there', async ({ page }) => {
  await watch(page)

  await page.locator(DAY).first().click()
  await expect(page.locator(SHEET)).toBeVisible()
  await page.waitForTimeout(500)

  const frames = await seen(page)
  const distinct = new Set(frames)

  // More than one place: a sheet that is simply there has one top edge for its whole life.
  expect(distinct.size).toBeGreaterThan(2)
  // It starts lower down the screen than it finishes, by a good part of the phone.
  expect(frames[0] - frames[frames.length - 1]).toBeGreaterThan(80)
})

test('the day sheet goes back down instead of vanishing', async ({ page }) => {
  await page.locator(DAY).first().click()
  await expect(page.locator(SHEET)).toBeVisible()
  await page.waitForTimeout(500)

  await watch(page)
  await page.getByRole('button', { name: 'Close quick log' }).click()
  await page.waitForTimeout(400)

  const frames = await seen(page)
  const distinct = new Set(frames)

  // It was still on the page, moving, after the day was cleared. Before this it was taken
  // off the page by its parent and by itself, both at once, so there were no frames at all.
  expect(distinct.size).toBeGreaterThan(2)
  // Downwards this time, off the bottom of the phone.
  expect(frames[frames.length - 1] - frames[0]).toBeGreaterThan(80)
  await expect(page.locator(SHEET)).toBeHidden()
})

/**
 * A day that has not happened yet (#211), in a real browser: jsdom fires a change on a
 * disabled box, so whether a press on the row really does nothing is only known here.
 */
test('a day that has not happened yet cannot be ticked, and says so', async ({ page }) => {
  // The clock above says Friday 13 November, so the 14th is tomorrow.
  await page.locator('button[aria-label^="2026-11-14,"]').click()
  await daySheetTakesPresses(page)
  const sheet = page.locator(SHEET)
  const box = sheet.getByTestId('quicklog-activity-checkbox')

  await expect(sheet.getByText("This day hasn't happened yet.")).toBeVisible()
  await expect(sheet).toHaveAccessibleDescription("This day hasn't happened yet.")
  await expect(box).toBeDisabled()

  // The row is a label: a press anywhere on it is what a finger does. Forced, because
  // Playwright will not press what it already sees is disabled, and a finger will.
  // One press: two would tick and untick, and look the same as none.
  await sheet.getByText('Read', { exact: true }).click({ force: true })

  await expect(box).not.toBeChecked()
  const logs = await page.evaluate(
    () => JSON.parse(localStorage.getItem('simple-calendar-storage') ?? '{}').state.logs
  )
  expect(logs).toEqual([])
})

// Only the line said so: the boxes looked like today's, and invited a press that did
// nothing. Now they are drawn faded, as a box that cannot be pressed, and the names are
// left as they are, to be read.
test("a day that has not happened yet draws its boxes faded, and today's as they were", async ({
  page,
}) => {
  const look = (box: import('@playwright/test').Locator) =>
    box.evaluate((el) => {
      const s = getComputedStyle(el)
      return `${s.borderColor} ${s.backgroundColor}`
    })
  /** A border and a fill from the palette, as the page computes them. */
  const palette = (border: string, fill: string) =>
    page.evaluate(
      ([border, fill]) => {
        const probe = document.createElement('div')
        probe.style.border = `1px solid var(--color-${border})`
        probe.style.backgroundColor = `var(--color-${fill})`
        document.body.append(probe)
        const s = getComputedStyle(probe)
        const seen = `${s.borderColor} ${s.backgroundColor}`
        probe.remove()
        return seen
      },
      [border, fill]
    )
  const sheet = page.locator(SHEET)
  const box = sheet.getByTestId('quicklog-activity-checkbox')

  await page.locator('button[aria-label^="2026-11-13,"]').click()
  await daySheetTakesPresses(page)
  await expect(box).toBeEnabled()
  const today = await look(box)
  const nameToday = await sheet
    .getByText('Read', { exact: true })
    .evaluate((el) => getComputedStyle(el).color)
  await page.getByRole('button', { name: 'Close quick log' }).click()

  await page.locator('button[aria-label^="2026-11-14,"]').click()
  await daySheetTakesPresses(page)
  await expect(box).toBeDisabled()
  expect(await look(box)).not.toBe(today)
  expect(await look(box)).toBe(await palette('gray-300', 'gray-100'))
  expect(
    await sheet.getByText('Read', { exact: true }).evaluate((el) => getComputedStyle(el).color)
  ).toBe(nameToday)
})

// One ticked on that day by an older version keeps its tick, in a lighter green than
// today's, so it still reads as ticked and as not to be pressed.
test('a day that has not happened yet keeps a tick from before, in a lighter green', async ({
  page,
}) => {
  // After the seed above, which runs again on the reload.
  await page.addInitScript(() => {
    const saved = JSON.parse(localStorage.getItem('simple-calendar-storage')!)
    saved.state.logs = [
      { id: 'l1', activityId: 'a1', date: '2026-11-14', completed: true, createdAt: '2026-11-10' },
    ]
    localStorage.setItem('simple-calendar-storage', JSON.stringify(saved))
  })
  await page.reload()
  await page.locator('button[aria-label^="2026-11-14,"]').click()
  await daySheetTakesPresses(page)
  const box = page.locator(SHEET).getByTestId('quicklog-activity-checkbox')
  await expect(box).toBeDisabled()
  await expect(box).toBeChecked()
  const seen = await box.evaluate((el) => {
    const s = getComputedStyle(el)
    return `${s.borderColor} ${s.backgroundColor}`
  })
  const lighter = await page.evaluate(() => {
    const probe = document.createElement('div')
    probe.style.border = '1px solid var(--color-emerald-400)'
    probe.style.backgroundColor = 'var(--color-emerald-400)'
    document.body.append(probe)
    const s = getComputedStyle(probe)
    const seen = `${s.borderColor} ${s.backgroundColor}`
    probe.remove()
    return seen
  })
  expect(seen).toBe(lighter)
})
