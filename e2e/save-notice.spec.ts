import { test, expect, devices, type Page } from './test'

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
  // A year is not always as tall as the one before it: 2027 is drawn 12 px taller than
  // 2026, with or without the card. Going back from 2027, the page got shorter and the
  // scroll at the bottom came up with it, the card or not. So the year is held, at one whose
  // previous year is no shorter.
  await page.clock.setFixedTime(new Date('2026-06-15T12:00:00'))
  await page.reload()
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

  await page.locator(CARD).getByRole('button', { name: 'Export a backup' }).click()
  await expect(page.getByRole('dialog', { name: /export/i })).toBeVisible()
  await expect(sheet).toBeVisible()
})

/**
 * Below 1024px the Activities button is in the bar at the top (#209), and the card used to
 * cover it whole on a phone (#323). Now the card keeps clear of it: on a phone it is short
 * and ends above the row with the button, and from 640px it sits at the left. Checked at
 * each width the bar changes at, with the run's chip in the header (the widest header) and
 * without it, by pressing the button's left edge, middle and right edge.
 */
const dayBack = (back: number) => {
  const d = new Date()
  d.setDate(d.getDate() - back)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

for (const run of [false, true]) {
  for (const width of [320, 360, 640, 768, 820, 1023]) {
    test(`at ${width}px${run ? ' with a run in the header' : ''}, the Activities button stays pressable`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      // Planted before the app runs, after the seed above: a page.evaluate here would be
      // written over by the app's own flush on the way out of the page.
      await page.addInitScript(
        ([logs]) => {
          const raw = JSON.parse(localStorage.getItem('simple-calendar-storage')!)
          raw.state.logs = logs
          localStorage.setItem('simple-calendar-storage', JSON.stringify(raw))
        },
        [
          run
            ? [1, 2, 3].map((back) => ({
                id: `l${back}`,
                activityId: 'a1',
                date: dayBack(back),
                completed: true,
                createdAt: '2026-01-01T00:00:00.000Z',
              }))
            : [],
        ]
      )
      await page.reload()
      // In the widest of the common system fonts, the one CI and many Linux machines draw
      // the page in: with it the sentence needs more room, and at 320px it took a third
      // line and came down over the button while a narrower font passed here.
      await page.addStyleTag({ content: "body{font-family:'DejaVu Sans',sans-serif}" })
      const button = page.locator('[data-testid="fab-button"]:visible')
      await expect(button).toHaveAccessibleName('Activities')
      await expect(page.locator('[data-testid="streak-chip"]:visible')).toHaveCount(run ? 1 : 0)
      await page.waitForTimeout(600)

      await breakTheDisk(page)
      await page.getByRole('button', { name: 'Year', exact: true }).first().click()
      await expect(page.locator(CARD)).toBeVisible()
      await page.waitForTimeout(300)

      const free = await page.evaluate(() => {
        const button = [...document.querySelectorAll('[data-testid="fab-button"]')].find(
          (e) => e.getClientRects().length > 0
        )!
        const b = button.getBoundingClientRect()
        return [b.x + 4, b.x + b.width / 2, b.x + b.width - 4].map((x) => {
          const top = document.elementFromPoint(x, b.y + b.height / 2)
          return top !== null && button.contains(top)
        })
      })
      expect(free).toEqual([true, true, true])
      // On a phone the card ends above the row with the button, with room between them,
      // not on its edge.
      if (width < 640) {
        const gap = await page.evaluate(() => {
          const button = [...document.querySelectorAll('[data-testid="fab-button"]')].find(
            (e) => e.getClientRects().length > 0
          )!
          const card = document.querySelector('[data-testid="save-notice"]')!
          return button.getBoundingClientRect().top - card.getBoundingClientRect().bottom
        })
        expect(gap).toBeGreaterThanOrEqual(4)
      }
      expect(await pressable(page)).toEqual(all)
    })
  }
}

/**
 * The card goes by itself after ten seconds, and a ring around its cross empties over them
 * (#330). Here the questions are the ones jsdom cannot answer: with the letters at 130 %,
 * as Android's font size makes them (only the text grows, not the boxes: text-size-adjust
 * with the phone emulated, see the design round of #330), can the cross and Export still be
 * pressed where they are drawn, and does the ring take nothing from the cross's 44px.
 */
const bigText = (page: Page) =>
  page.addStyleTag({
    content: 'html{text-size-adjust:130%;-webkit-text-size-adjust:130%}',
  })

/** The card up after a refused write, with the letters at 130 % and the page at `width`. */
async function cardAt130(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 })
  await bigText(page)
  await page.waitForTimeout(300)
  await breakTheDisk(page)
  await page.getByRole('button', { name: 'Year', exact: true }).first().click()
  await expect(page.locator(CARD)).toBeVisible()
}

/**
 * Whether a press lands on the cross at its middle, on the ring's line, and 2px in from the
 * middle of each edge of its 44px box (its corners are rounded, so a press right in a
 * corner was never the cross's), and on Export at its middle.
 */
const crossAndExport = (page: Page) =>
  page.evaluate(() => {
    const cross = document.querySelector('[data-testid="save-notice-dismiss"]')!
    const link = document.querySelector('[data-testid="save-notice-export"]')!
    const lands = (el: Element, x: number, y: number) => {
      const top = document.elementFromPoint(x, y)
      return top !== null && el.contains(top)
    }
    const b = cross.getBoundingClientRect()
    const e = link.getBoundingClientRect()
    return {
      crossSize: b.width >= 44 && b.height >= 44,
      cross: [
        [b.x + b.width / 2, b.y + b.height / 2],
        [b.x + b.width / 2 + 15, b.y + b.height / 2],
        [b.x + 2, b.y + b.height / 2],
        [b.right - 2, b.y + b.height / 2],
        [b.x + b.width / 2, b.y + 2],
        [b.x + b.width / 2, b.bottom - 2],
      ].map(([x, y]) => lands(cross, x, y)),
      exportButton: lands(link, e.x + e.width / 2, e.y + e.height / 2),
    }
  })

for (const width of [320, 360]) {
  test(`at ${width}px with the letters at 130 %, the cross can be pressed, ring and all`, async ({
    page,
  }) => {
    await cardAt130(page, width)
    expect(await crossAndExport(page)).toEqual({
      crossSize: true,
      cross: [true, true, true, true, true, true],
      exportButton: true,
    })
    await page.locator(CARD).getByRole('button', { name: 'Dismiss' }).click()
    await expect(page.locator(CARD)).toHaveCount(0)
  })

  test(`at ${width}px with the letters at 130 %, Export a backup can be pressed`, async ({
    page,
  }) => {
    await cardAt130(page, width)
    expect((await crossAndExport(page)).exportButton).toBe(true)
    await page.locator(CARD).getByRole('button', { name: 'Export a backup' }).click()
    await expect(page.getByRole('dialog', { name: /export/i })).toBeVisible()
  })
}

/** The ring's animation as the engine runs it: its state, and how long it lasts. */
const ring = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-testid="save-notice-ring"]')!
    const [animation] = el.getAnimations()
    return {
      drawn: el.getClientRects().length > 0,
      playState: animation?.playState ?? null,
      duration: animation ? Number(animation.effect!.getTiming().duration) : null,
    }
  })

test('the ring empties over ten seconds, and stops while the pointer is on the card', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await breakTheDisk(page)
  await page.getByRole('button', { name: 'Year', exact: true }).first().click()
  await expect(page.locator(CARD)).toBeVisible()

  expect(await ring(page)).toEqual({ drawn: true, playState: 'running', duration: 10_000 })
  await page
    .locator(CARD)
    .getByText(/could not save/)
    .hover()
  await expect.poll(async () => (await ring(page)).playState).toBe('paused')
  await page.waitForTimeout(11_000)
  await expect(page.locator(CARD)).toBeVisible()
})

test('with less movement asked for, there is no ring, and the card still goes after ten seconds', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 360, height: 800 })
  await breakTheDisk(page)
  await page.getByRole('button', { name: 'Year', exact: true }).first().click()
  await expect(page.locator(CARD)).toBeVisible()

  expect((await ring(page)).drawn).toBe(false)
  await page.waitForTimeout(8_500)
  await expect(page.locator(CARD)).toBeVisible()
  await expect(page.locator(CARD)).toHaveCount(0, { timeout: 3_000 })
})
