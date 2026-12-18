import { test, expect, type Page } from './test'

/**
 * The pills in the header (#325), in Chromium: a newer version ("Update", and from 1024px
 * "Daylo X is out") and what changed ("What's new"). They live in a header that on a phone
 * already holds the title, the run and the corner, so the questions are whether they fit
 * there with a long run, in the widest common font, and whether anything moves around them.
 *
 * Daylo runs here with a false Tauri bridge that answers how this copy was installed and
 * which version is published, as e2e/app.spec.ts fakes it: everything above it is the app.
 */

/** The widest of the common system fonts, the one CI draws the page in. */
const DEJAVU = "body{font-family:'DejaVu Sans',sans-serif}"

/**
 * A copy with one habit, a run of `run` days up to today, and `lastVersionRan` as given:
 * an older version makes this launch the first after an update.
 */
async function seed(page: Page, { run, lastVersionRan }: { run: number; lastVersionRan?: string }) {
  await page.addInitScript(
    ([days, last]) => {
      if (sessionStorage.getItem('seeded')) return
      sessionStorage.setItem('seeded', '1')
      const date = (back: number) => {
        const d = new Date()
        d.setDate(d.getDate() - back)
        const pad = (n: number) => String(n).padStart(2, '0')
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
      }
      const state: Record<string, unknown> = {
        activities: [
          {
            id: 'a1',
            name: 'Read',
            color: '#10B981',
            createdAt: '2020-01-01T00:00:00.000Z',
            updatedAt: '2020-01-01T00:00:00.000Z',
          },
        ],
        logs: Array.from({ length: days as number }, (_, back) => ({
          id: `l${back}`,
          activityId: 'a1',
          date: date(back),
          completed: true,
          createdAt: '2020-01-01T00:00:00.000Z',
        })),
        firstOpenedAt: date(days as number),
        // Nothing else owed: no reminder offer, no question with stars.
        reminderOffered: true,
        feedbackInviteSeen: true,
        checkinEnabled: false,
      }
      if (last !== null) state.lastVersionRan = last
      localStorage.setItem('simple-calendar-storage', JSON.stringify({ state, version: 0 }))
    },
    [run, lastVersionRan ?? null] as const
  )
}

/**
 * The false bridge. `apk`: the loose Android APK, which asks the manifest. `appimage` and
 * `deb`: a desktop, which asks the updater plugin. `latest` is the version published.
 */
async function bridge(page: Page, install: 'apk' | 'appimage' | 'deb', latest: string) {
  await page.addInitScript(
    ([how, newest]) => {
      let next = 1
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          metadata: {
            currentWindow: { label: 'main' },
            currentWebview: { windowLabel: 'main', label: 'main' },
          },
          transformCallback(callback: unknown) {
            const id = next++
            ;(window as unknown as Record<string, unknown>)[`_${id}`] = callback
            return id
          },
          unregisterCallback() {},
          invoke(command: string) {
            switch (command) {
              case 'install_format':
                return how === 'apk' ? Promise.reject('not registered here') : Promise.resolve(how)
              case 'install_source':
                return Promise.resolve('apk')
              case 'latest_version':
                return Promise.resolve(newest)
              case 'plugin:app|version':
                return Promise.resolve('0.0.1')
              case 'plugin:updater|check':
                return Promise.resolve({
                  rid: 1,
                  currentVersion: '0.0.1',
                  version: newest,
                  date: null,
                  body: '',
                  rawJson: {},
                })
              case 'checkin_fields':
                return Promise.resolve(null)
              default:
                return Promise.resolve(null)
            }
          },
        },
      })
    },
    [install, latest] as const
  )
}

/** Every animation in the page finished, so what is measured is where things land. */
const still = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))

/**
 * What the phone's header row holds, measured: each control's box, whether any two of
 * them overlap or one leaves the screen, and whether a word in the pill is cut.
 */
const phoneRow = (page: Page) =>
  page.evaluate(() => {
    const seen = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].find(
        (e) => e.getClientRects().length > 0
      ) ?? null
    const pill = seen('[data-testid="whats-new-pill"], [data-testid="update-pill"]')
    const boxes = [
      seen('[data-testid="app-header"] h1'),
      pill,
      seen('[data-testid="streak-chip"]'),
      seen('[data-testid="settings-button"], [data-testid="more-options"] > button'),
    ].map((e) => (e === null ? null : e.getBoundingClientRect()))
    const [title, pillBox, chip, corner] = boxes
    const overlap = (a: DOMRect | null, b: DOMRect | null) =>
      a !== null && b !== null && a.right > b.left + 0.5
    const cut =
      pill === null
        ? null
        : [...pill.querySelectorAll<HTMLElement>('span')]
            .filter((e) => e.getClientRects().length > 0)
            .some((e) => e.scrollWidth > e.clientWidth + 0.5)
    return {
      pill: pill === null ? null : { name: pill.getAttribute('aria-label'), text: pill.innerText },
      cut,
      overlaps: [overlap(title, pillBox), overlap(pillBox, chip), overlap(chip, corner)],
      offScreen: boxes.some((b) => b !== null && (b.left < 0 || b.right > window.innerWidth)),
      // The row with the title, the run and the corner: one line is the 44px of a control.
      row: Math.round(
        document.querySelector('[data-testid="app-header"]')!.getBoundingClientRect().height
      ),
      boxes: boxes.map((b) => (b === null ? null : [Math.round(b.left), Math.round(b.right)])),
      chipText: chip === null ? null : seen('[data-testid="streak-chip"]')!.innerText,
    }
  })

const RUN = 1000

// 390: the narrowest width at which the words of "What's new" fit beside such a run.
for (const width of [320, 360, 390]) {
  test.describe(`at ${width}px, with a run of ${RUN} days`, () => {
    test.use({ viewport: { width, height: 760 }, isMobile: true, hasTouch: true })

    test('the header without a pill, to measure against', async ({ page }) => {
      await seed(page, { run: RUN })
      await page.goto('/')
      await page.addStyleTag({ content: DEJAVU })
      await expect(page.locator('[data-testid="streak-chip"]:visible')).toContainText(`${RUN}`)
      await still(page)
      const row = await phoneRow(page)
      expect(row.pill).toBeNull()
      expect(row.row).toBe(44)
    })

    test('"What\'s new" fits beside the run and the corner, and keeps its name', async ({
      page,
    }) => {
      await seed(page, { run: RUN, lastVersionRan: '0.0.1' })
      await page.goto('/')
      await page.addStyleTag({ content: DEJAVU })
      await expect(page.locator('[data-testid="whats-new-pill"]:visible')).toBeVisible()
      await expect(page.locator('[data-testid="streak-chip"]:visible')).toContainText(`${RUN}`)
      await still(page)

      const row = await phoneRow(page)
      expect(row).toMatchObject({
        cut: false,
        overlaps: [false, false, false],
        offScreen: false,
        row: 44,
      })
      expect(row.pill!.name).toMatch(/^What's new in \d+\.\d+\.\d+$/)
      // Its icon alone below 390px, where the words do not fit.
      expect(row.pill!.text).toBe(width >= 390 ? "What's new" : '')
      expect(row.chipText).toContain(`${RUN} days`)
    })

    test('"Update" fits beside the run and the corner, and keeps its name', async ({ page }) => {
      await seed(page, { run: RUN })
      await bridge(page, 'apk', '99.0.0')
      await page.goto('/')
      await page.addStyleTag({ content: DEJAVU })
      await expect(page.locator('[data-testid="update-pill"]:visible')).toBeVisible()
      await still(page)

      const row = await phoneRow(page)
      expect(row).toMatchObject({
        cut: false,
        overlaps: [false, false, false],
        offScreen: false,
        row: 44,
      })
      expect(row.pill!.name).toBe('Daylo 99.0.0 is out. Update')
      // Its icon alone below 360px, where the word does not fit.
      expect(row.pill!.text).toBe(width >= 360 ? 'Update' : '')
    })
  })
}

/** Where everything in the header is, and where the calendar starts, rounded to the pixel. */
const layout = (page: Page) =>
  page.evaluate(() => {
    const header = document.querySelector('header')!
    const boxes = [...header.querySelectorAll<HTMLElement>('button, h1')]
      .filter((e) => e.getClientRects().length > 0)
      .map((e) => {
        const b = e.getBoundingClientRect()
        return `${e.getAttribute('data-testid') ?? e.tagName}:${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.width)},${Math.round(b.height)}`
      })
    const card = document.querySelector('[data-testid="calendar-card"]')!.getBoundingClientRect()
    return { header: boxes, calendarTop: Math.round(card.top) }
  })

/** From here on every write is refused, as by a full disk, and one write is asked for. */
async function aWriteFails(page: Page) {
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('quota exceeded', 'QuotaExceededError')
    }
  })
  // A change to the store that leaves the header and the top of the calendar where they are.
  await page.evaluate(() => {
    ;[...document.querySelectorAll<HTMLElement>('[aria-label="Previous month"]')]
      .find((e) => e.getClientRects().length > 0 && !e.closest('[inert]'))!
      .click()
  })
}

const sites = [
  { name: 'a phone', viewport: { width: 360, height: 760 }, touch: true, install: 'apk' as const },
  {
    name: 'a desktop',
    viewport: { width: 1280, height: 800 },
    touch: false,
    install: 'appimage' as const,
  },
]

for (const site of sites) {
  test.describe(`on ${site.name}, with the update pill up`, () => {
    test.use({ viewport: site.viewport, isMobile: site.touch, hasTouch: site.touch })

    /**
     * The card that says a write failed is drawn over the header (#330) and covers the pill
     * while it is up. Nothing under it may move when it comes or when it goes: not the
     * header, not the calendar. On main the update card on a desktop was in the page, the
     * failed write took it down, and the calendar went up 86 pixels.
     */
    test('nothing moves when the save notice comes and goes', async ({ page }) => {
      await seed(page, { run: 5 })
      await bridge(page, site.install, '99.0.0')
      await page.goto('/')
      await page.addStyleTag({ content: DEJAVU })
      await expect(page.locator('[data-testid="update-pill"]:visible')).toBeVisible()
      await still(page)
      const before = await layout(page)

      await aWriteFails(page)
      const notice = page.getByTestId('save-notice')
      await expect(notice).toBeVisible()
      // Not `still`: the ring round its cross runs for its ten seconds. Its arrival is over
      // well within this.
      await page.waitForTimeout(500)
      const during = await layout(page)

      await notice.getByRole('button', { name: 'Dismiss' }).click()
      await expect(notice).toHaveCount(0)
      await still(page)
      const after = await layout(page)

      expect(during).toEqual(before)
      expect(after).toEqual(before)
      await expect(page.locator('[data-testid="update-pill"]:visible')).toBeVisible()
    })
  })
}

test.describe('on a desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('the pill says the version, and opens the sheet with Update', async ({ page }) => {
    await seed(page, { run: 5 })
    await bridge(page, 'appimage', '99.0.0')
    await page.goto('/')
    const pill = page.locator('[data-testid="update-pill"]:visible')
    await expect(pill).toHaveText('Daylo 99.0.0 is out', { useInnerText: true })

    await pill.click()

    const sheet = page.getByRole('dialog', { name: 'Daylo 99.0.0 is out' })
    await expect(sheet).toBeVisible()
    await expect(sheet.getByRole('button', { name: 'Update', exact: true })).toBeVisible()
  })

  test('on a .deb the sheet sends to the downloads page, in one line', async ({ page }) => {
    await seed(page, { run: 5 })
    await bridge(page, 'deb', '99.0.0')
    await page.goto('/')
    await page.locator('[data-testid="update-pill"]:visible').click()

    const button = page.getByTestId('update-sheet-download')
    await expect(button).toHaveText('Downloads page')
    await still(page)
    // One line: the height of the button beside it.
    const heights = await page.evaluate(() =>
      ['update-sheet-download', 'update-sheet-later'].map((id) =>
        Math.round(document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().height)
      )
    )
    expect(heights[0]).toBe(heights[1])
  })

  // The bar keeps its height with the pill in it at the widths where the subtitle and the
  // pill compete for the row (#325's design: at 800px the subtitle went to a second line).
  for (const width of [800, 1023, 1024, 1280]) {
    test(`at ${width}px the header keeps its height with the pill`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await seed(page, { run: 5 })
      await bridge(page, 'appimage', '99.0.0')
      await page.goto('/')
      await page.addStyleTag({ content: DEJAVU })
      await expect(page.locator('[data-testid="update-pill"]:visible')).toBeVisible()
      await still(page)

      const height = await page.evaluate(() =>
        Math.round(document.querySelector('header')!.getBoundingClientRect().height)
      )
      expect(height).toBe(77)
    })
  }
})
