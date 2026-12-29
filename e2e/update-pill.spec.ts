import { test, expect, type Page } from './test'
import { daySheetTakesPresses } from './day-sheet-takes-presses'
import { emulateTextZoom, zoomText } from './large-text'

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
async function seed(
  page: Page,
  {
    run,
    lastVersionRan,
    endsYesterday = false,
  }: { run: number; lastVersionRan?: string; endsYesterday?: boolean }
) {
  await page.addInitScript(
    ([days, last, fromYesterday]) => {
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
          date: date(fromYesterday ? back + 1 : back),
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
    [run, lastVersionRan ?? null, endsYesterday] as const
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
    // Cut: the word or the icon reaching past the inside of the box drawn around them. Not
    // scrollWidth, which also counts the wave around What's new, a decoration drawn on
    // purpose outside the pill (::after) that cuts nothing.
    const cut =
      pill === null
        ? null
        : [...pill.querySelectorAll<HTMLElement>('span')]
            .filter((e) => e.getClientRects().length > 0 && e.children.length > 0)
            .some((box) => {
              const style = getComputedStyle(box)
              const outer = box.getBoundingClientRect()
              const left = outer.left + parseFloat(style.paddingLeft)
              const right = outer.right - parseFloat(style.paddingRight)
              return [...box.children]
                .filter((child) => child.getClientRects().length > 0)
                .some((child) => {
                  const r = child.getBoundingClientRect()
                  return r.left < left - 0.5 || r.right > right + 0.5
                })
            })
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

/**
 * Whether the pill shows its word, and whether the word would fit: the room the row leaves
 * it (the row less the run, the corner and the gaps) against the width of the pill with its
 * word, which the pill keeps measured in a copy nobody sees.
 */
const room = (page: Page) =>
  page.evaluate(() => {
    const pill = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-testid="whats-new-pill"], [data-testid="update-pill"]'
      ),
    ].find((e) => e.getClientRects().length > 0)!
    const row = pill.parentElement!
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0
    const others = [...row.children].filter((e) => e !== pill) as HTMLElement[]
    const free =
      row.getBoundingClientRect().width -
      others.reduce((sum, e) => sum + e.getBoundingClientRect().width, 0) -
      gap * others.length
    const withWord = pill
      .querySelector<HTMLElement>('[data-testid="pill-with-word"]')!
      .getBoundingClientRect().width
    return { free: Math.round(free), withWord: Math.round(withWord) }
  })

/**
 * The word, where the case is settled whatever the font: "Update" and "What's new" beside a
 * run of 5 days from 360px, and only the icon beside 1000 days at 320px (and "What's new"
 * at 360px too, measured in DejaVu Sans). The rest is whatever fits, checked against the room.
 */
const WORD: Record<string, boolean | undefined> = {
  'update 5 360': true,
  'update 5 390': true,
  'whats-new 5 360': true,
  'whats-new 5 390': true,
  'update 1000 320': false,
  'whats-new 1000 320': false,
  'whats-new 1000 360': false,
}

for (const width of [320, 360, 390]) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 760 }, isMobile: true, hasTouch: true })

    test('the header without a pill, to measure against', async ({ page }) => {
      await seed(page, { run: 1000 })
      await page.goto('/')
      await page.addStyleTag({ content: DEJAVU })
      await expect(page.locator('[data-testid="streak-chip"]:visible')).toContainText('1000')
      await still(page)
      const row = await phoneRow(page)
      expect(row.pill).toBeNull()
      expect(row.row).toBe(44)
    })

    for (const run of [5, 1000]) {
      for (const kind of ['update', 'whats-new'] as const) {
        const word = kind === 'update' ? 'Update' : "What's new"
        test(`"${word}" beside a run of ${run} days: its word if it fits, else its icon`, async ({
          page,
        }) => {
          if (kind === 'update') {
            await seed(page, { run })
            await bridge(page, 'apk', '99.0.0')
          } else {
            await seed(page, { run, lastVersionRan: '0.0.1' })
          }
          await page.goto('/')
          await page.addStyleTag({ content: DEJAVU })
          await expect(page.locator(`[data-testid="${kind}-pill"]:visible`)).toBeVisible()
          await expect(page.locator('[data-testid="streak-chip"]:visible')).toContainText(
            `${run} days`
          )
          await still(page)

          const row = await phoneRow(page)
          const { free, withWord } = await room(page)
          expect(row).toMatchObject({
            cut: false,
            overlaps: [false, false, false],
            offScreen: false,
            row: 44,
          })
          expect(row.pill!.name).toEqual(
            kind === 'update'
              ? 'Daylo 99.0.0 is out. Update'
              : expect.stringMatching(/^See what's new in Daylo \d+\.\d+\.\d+$/)
          )
          // Its word whenever there is room for it, and only then.
          const shown = row.pill!.text === word
          expect(row.pill!.text).toBe(shown ? word : '')
          expect(shown).toBe(free >= withWord)
          const settled = WORD[`${kind} ${run} ${width}`]
          if (settled !== undefined) expect(shown).toBe(settled)
        })
      }
    }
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

/**
 * The run that arrives after the pill (the owner's report, 29-dic): a copy with yesterday
 * done has no run in the header, so the pill measured a row with room for its word. Ticking
 * today brings the run in, a child the row did not have when the pill was measured, and the
 * pill kept its word and sat over "Daylo". It measures again whenever the row gains or
 * loses something.
 */
test.describe('the run that arrives after the pill', () => {
  for (const width of [320, 360]) {
    test.describe(`at ${width}px`, () => {
      test.use({ viewport: { width, height: 760 }, isMobile: true, hasTouch: true })

      test('ticking today with the pill up leaves nothing over anything', async ({ page }) => {
        await seed(page, { run: 1, endsYesterday: true, lastVersionRan: '0.0.1' })
        await page.goto('/')
        await page.addStyleTag({ content: DEJAVU })
        await expect(page.locator('[data-testid="whats-new-pill"]:visible')).toBeVisible()
        await expect(page.locator('[data-testid="streak-chip"]:visible')).toHaveCount(0)

        const today = await page.evaluate(() => {
          const d = new Date()
          const pad = (n: number) => String(n).padStart(2, '0')
          return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
        })
        await page.locator(`button[aria-label^="${today},"]:visible`).first().click()
        await daySheetTakesPresses(page)
        await page.getByTestId('quicklog-activity-checkbox').first().check()
        await page.keyboard.press('Escape')
        await expect(page.locator('[data-testid="quicklog-modal"]')).toBeHidden()
        await expect(page.locator('[data-testid="streak-chip"]:visible')).toContainText('2')
        await still(page)

        const row = await phoneRow(page)
        const { free, withWord } = await room(page)
        expect(row).toMatchObject({
          cut: false,
          overlaps: [false, false, false],
          offScreen: false,
          row: 44,
        })
        expect(row.pill!.text.includes("What's new")).toBe(free >= withWord)
      })
    })
  }
})

/**
 * The owner's condition for the megaphone (29-dic): on a phone, "What's new" whole whenever
 * it fits, and the circle with the megaphone only when the whole word does not. Never a cut
 * word, never the pill over the title. With no run, a run of 5 and one of four digits, at
 * 320 and 360px, and with the system's text at 100%, 130% and 150%.
 */
test.describe("What's new beside the run, with the system's text larger", () => {
  for (const width of [320, 360]) {
    for (const run of [0, 5, 1000]) {
      test.describe(`at ${width}px, ${run === 0 ? 'no run' : `a run of ${run}`}`, () => {
        test.use({ viewport: { width, height: 760 }, isMobile: true, hasTouch: true })

        test('the whole word if it fits, else the megaphone alone, at 100, 130 and 150%', async ({
          page,
        }) => {
          await page.addInitScript(emulateTextZoom, 1)
          await seed(page, {
            run: run === 0 ? 1 : run,
            endsYesterday: run === 0,
            lastVersionRan: '0.0.1',
          })
          await page.goto('/')
          await page.addStyleTag({ content: DEJAVU })
          await expect(page.locator('[data-testid="whats-new-pill"]:visible')).toBeVisible()
          const found: Record<string, unknown> = {}
          for (const scale of [1, 1.3, 1.5]) {
            await zoomText(page, scale)
            await still(page)
            const row = await phoneRow(page)
            const { free, withWord } = await room(page)
            const word = row.pill!.text.includes("What's new")
            found[`${scale * 100}%`] = {
              cut: row.cut,
              overlaps: row.overlaps,
              offScreen: row.offScreen,
              wordWhenItFits: word === free >= withWord,
              megaphoneWhenNot:
                word ||
                (await page
                  .locator('[data-testid="whats-new-pill"]:visible svg:visible')
                  .evaluate((svg) => Math.round(svg.getBoundingClientRect().width))) === 20,
            }
          }
          const fine = {
            cut: false,
            overlaps: [false, false, false],
            offScreen: false,
            wordWhenItFits: true,
            megaphoneWhenNot: true,
          }
          expect(found).toEqual({ '100%': fine, '130%': fine, '150%': fine })
        })
      })
    }
  }
})
