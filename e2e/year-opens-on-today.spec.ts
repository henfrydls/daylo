import { test, expect, type Page } from './test'

/**
 * The year opens on today (#357). Between 1024 and 1150px, and between 640 and 852px, the
 * year is wider than its card and scrolls sideways. It opened on January, so in the second
 * half of the year today was out of view, with nothing to say it was there.
 *
 * Now each heatmap opens scrolled so today's column is in view with the weeks before it on
 * its left: on opening the year, in "All activities" and in "By activity". Only then. What
 * the person scrolled stays where they put it when a day is logged or the window is
 * resized. Another year opens on January, and a year that fits does not move.
 */

// Late in December: at 1100px the year is cut by its last three weeks, so this is a day the
// year opened without.
const TODAY = '2026-12-23'

async function openTheYear(
  page: Page,
  width: number,
  weekStart: 'sunday' | 'monday' = 'sunday',
  today = TODAY
) {
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`))
  await page.addInitScript((weekStart) => {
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
          logs: ['2026-12-21', '2026-12-22', '2026-03-02'].map((date, i) => ({
            id: `l${i}`,
            activityId: 'a1',
            date,
            completed: true,
            createdAt: at,
          })),
          weekStart,
        },
        version: 0,
      })
    )
  }, weekStart)
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/')
  await expect(page.locator('[data-testid="app-header"]')).toBeVisible()
  await page.getByRole('button', { name: 'Year', exact: true }).first().click()
  await expect(page.getByTestId('year-heatmap').first()).toBeVisible()
}

/**
 * Where a heatmap is scrolled to, and where today's day sits in what it shows. Once the
 * view's entrance is over: it opens with a scale, and the rectangles include it meanwhile.
 */
async function where(page: Page, which = 0) {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running')
  )
  return page
    .getByTestId('year-heatmap')
    .nth(which)
    .evaluate((scroller, today) => {
      const box = scroller.getBoundingClientRect()
      const day = scroller.querySelector(`[data-date="${today}"]`)?.getBoundingClientRect()
      return {
        scrollLeft: scroller.scrollLeft,
        overflows: scroller.scrollWidth > scroller.clientWidth,
        // Today's left and right edges, in pixels from the heatmap's own left edge.
        todayFrom: day ? day.left - box.left : null,
        todayTo: day ? day.right - box.left : null,
        width: scroller.clientWidth,
      }
    }, TODAY)
}

/** Today whole and in view, with at least eight weeks before it to its left (14px a week). */
async function expectTodayInView(page: Page, which = 0) {
  const at = await where(page, which)
  expect(at.overflows).toBe(true)
  expect(at.scrollLeft).toBeGreaterThan(0)
  expect(at.todayFrom).not.toBeNull()
  expect(at.todayFrom!).toBeGreaterThanOrEqual(8 * 14)
  expect(at.todayTo!).toBeLessThanOrEqual(at.width)
}

for (const width of [1100, 700]) {
  test.describe(`${width}px wide`, () => {
    test('All activities opens on today', async ({ page }) => {
      await openTheYear(page, width)
      await expectTodayInView(page)
    })

    test('By activity opens every row on today', async ({ page }) => {
      await openTheYear(page, width)
      await page.getByRole('button', { name: 'By activity' }).first().click()
      const rows = page.getByTestId('year-heatmap')
      await expect(rows).toHaveCount(3)
      for (const which of [0, 1, 2]) await expectTodayInView(page, which)
    })
  })
}

// The letters of the days are in the heatmap that scrolls, and they stay at its left
// edge: opened scrolled, they would otherwise be gone from the first look.
test('keeps the letters of the days in view', async ({ page }) => {
  await openTheYear(page, 700)
  await expectTodayInView(page)
  const scroller = page.getByTestId('year-heatmap').first()
  const letters = page.getByTestId('weekday-letters').first()
  const [box, them] = await Promise.all([scroller.boundingBox(), letters.boundingBox()])
  expect(them!.x).toBeGreaterThanOrEqual(box!.x - 0.5)
  expect(them!.x).toBeLessThan(box!.x + 4)
  await expect(letters).toBeInViewport()
})

test('with the week starting on Monday too', async ({ page }) => {
  await openTheYear(page, 1100, 'monday')
  await expectTodayInView(page)
})

test('without an animation, moving the page, or taking the focus', async ({ page }) => {
  await openTheYear(page, 1100)
  const focused = await page.evaluate(() => document.activeElement?.textContent ?? null)
  // Read at once: an animated scroll would still be near January.
  expect(
    await page
      .getByTestId('year-heatmap')
      .first()
      .evaluate((el) => el.scrollLeft)
  ).toBeGreaterThan(0)
  await expectTodayInView(page)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  expect(await page.evaluate(() => document.activeElement?.textContent ?? null)).toBe(focused)
  expect(
    await page
      .getByTestId('year-heatmap')
      .first()
      .evaluate((el) => getComputedStyle(el).scrollBehavior)
  ).not.toBe('smooth')
})

test.describe('what does not bring it back to today', () => {
  test.beforeEach(async ({ page }) => {
    await openTheYear(page, 1100)
    await page
      .getByTestId('year-heatmap')
      .first()
      .evaluate((el) => (el.scrollLeft = 0))
  })

  test('choosing a day', async ({ page }) => {
    await page.locator('[data-testid="day-cell"][data-date="2026-01-07"]').click()
    // The click itself can nudge it a little, on main as well (31px here): what matters is
    // that it is not sent back to December.
    expect((await where(page)).scrollLeft).toBeLessThan(100)
  })

  test('resizing the window', async ({ page }) => {
    await page.setViewportSize({ width: 1060, height: 900 })
    await page.setViewportSize({ width: 1120, height: 900 })
    expect((await where(page)).scrollLeft).toBe(0)
  })
})

test('another year opens on January, and this one on today again', async ({ page }) => {
  await openTheYear(page, 1100)
  await page.getByRole('button', { name: 'Previous year' }).click()
  await expect(page.getByTestId('year-title')).toHaveText('2025')
  expect((await where(page)).scrollLeft).toBe(0)

  await page.getByRole('button', { name: 'Next year' }).click()
  await expect(page.getByTestId('year-title')).toHaveText('2026')
  await expectTodayInView(page)
})

test('a year that fits does not move', async ({ page }) => {
  await openTheYear(page, 1440)
  const at = await where(page)
  expect(at.overflows).toBe(false)
  expect(at.scrollLeft).toBe(0)
})

/**
 * Today's ring, and any ring, is a 2px shadow around the day, and the heatmap clips what
 * lies outside it. On the last week of the year, the week of these days, the ring was cut on
 * the right; on a row with no month names above it, on the top. Read on 2026-12-30, at the
 * widths of the two ranges and in both modes, once the heatmap is scrolled as far as it goes.
 */
test.describe("today's ring on the last week of the year", () => {
  for (const width of [1100, 700]) {
    for (const mode of ['All activities', 'By activity']) {
      test(`${width}px, ${mode}`, async ({ page }) => {
        await openTheYear(page, width, 'sunday', '2026-12-30')
        await page.getByRole('button', { name: mode }).first().click()
        await page.waitForFunction(() =>
          document.getAnimations().every((animation) => animation.playState !== 'running')
        )
        const rings = await page.getByTestId('year-heatmap').evaluateAll((all) =>
          all.map((scroller) => {
            const box = scroller.getBoundingClientRect()
            const day = scroller.querySelector('[data-date="2026-12-30"]')!.getBoundingClientRect()
            // The top from the first row of the same week, the Sunday: a ring there, today
            // on a Sunday or a day chosen, is the one the top edge would cut.
            const first = scroller
              .querySelector('[data-date="2026-12-27"]')!
              .getBoundingClientRect()
            return {
              right: box.left + scroller.clientWidth - (day.right + 2),
              top: first.top - 2 - box.top,
            }
          })
        )
        for (const ring of rings) {
          expect(ring.right).toBeGreaterThanOrEqual(-0.5)
          expect(ring.top).toBeGreaterThanOrEqual(-0.5)
        }
      })
    }
  }

  // The room for the ring is taken from the gap after the letters, so the year starts to
  // scroll at the same width as before. The width itself depends on the font of the
  // letters (with DejaVu Sans, the CI's, main already scrolled by 1px at 1151 and 853px),
  // so what is checked is the space the letters and the days leave: the gap after the
  // letters and the room on the right add up to the 8px gap there was before.
  for (const mode of ['All activities', 'By activity']) {
    test(`the gaps still add up to 8px, ${mode}`, async ({ page }) => {
      await openTheYear(page, 1100, 'sunday', '2026-12-30')
      await page.getByRole('button', { name: mode }).first().click()
      await page.waitForFunction(() =>
        document.getAnimations().every((animation) => animation.playState !== 'running')
      )
      const gaps = await page.getByTestId('year-heatmap').evaluateAll((all) =>
        all.map((scroller) => {
          scroller.scrollLeft = 0
          const letters = scroller.querySelector('[data-testid="weekday-letters"]')!
          const lettersEnd =
            letters.getBoundingClientRect().right -
            parseFloat(getComputedStyle(letters).paddingRight)
          const days = [...scroller.querySelectorAll('[data-date]')].map((day) =>
            day.getBoundingClientRect()
          )
          const first = Math.min(...days.map((day) => day.left))
          const last = Math.max(...days.map((day) => day.right))
          // The end of what scrolls, from the grid's own box: scrollWidth is rounded to a
          // whole pixel.
          const end = letters.nextElementSibling!.getBoundingClientRect().right
          return first - lettersEnd + (end - last)
        })
      )
      expect(gaps.length).toBeGreaterThan(0)
      for (const gap of gaps) expect(gap).toBeCloseTo(8, 1)
    })
  }
})

/**
 * The letters stick to the left edge, so a day can lie under them. The arrows move the
 * focus a week at a time, and the browser scrolls a focused day into view only as far as the
 * edge of the heatmap, which is under the letters. So the heatmap keeps the letters' width
 * (and the ring's) as scroll padding, and the day with the focus is always to their right.
 */
test('the day with the focus is never under the letters', async ({ page }) => {
  await openTheYear(page, 1100, 'sunday', '2026-12-30')
  await page.locator('[data-testid="day-cell"][data-date="2026-12-30"]').click()
  const scroller = page.getByTestId('year-heatmap').first()
  const start = await scroller.evaluate((el) => el.scrollLeft)
  expect(start).toBeGreaterThan(0)

  let scrolled = false
  for (let press = 0; press < 60 && !scrolled; press++) {
    await page.keyboard.press('ArrowLeft')
    const at = await scroller.evaluate((el) => {
      const day = document.activeElement!.getBoundingClientRect()
      const letters = el.querySelector('[data-testid="weekday-letters"]')!.getBoundingClientRect()
      return { scrollLeft: el.scrollLeft, gap: day.left - 2 - letters.right }
    })
    expect(at.gap, `after ${press + 1} presses`).toBeGreaterThanOrEqual(-0.5)
    scrolled = at.scrollLeft !== start
  }
  expect(scrolled).toBe(true)
})
