import { test, expect } from './test'

/**
 * Names in the desktop sidebar (#216). Edit and delete only show on hover or focus, but
 * they kept their width while hidden, and names were cut at about fourteen characters.
 * Now they sit over the end of the row when shown, so the name has the whole row.
 */

const NAME = 'Dormir antes de medianoche'
/** Cut at "Dormir antes d" before: fourteen characters was all the row left a name. */
const MIDDLE = 'Dormir antes de 12'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ([name, middle]) => {
      localStorage.setItem(
        'simple-calendar-storage',
        JSON.stringify({
          state: {
            activities: [name, middle, 'Read'].map((n, i) => ({
              id: `a${i}`,
              name: n,
              color: '#10B981',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            })),
            logs: [],
          },
          version: 0,
        })
      )
    },
    [NAME, MIDDLE]
  )
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
})

const row = (page: import('@playwright/test').Page) =>
  page.locator('[data-testid="activity-item"]:visible').filter({ hasText: NAME })

test('a name of eighteen characters is not cut while nothing is hovered', async ({ page }) => {
  const name = page
    .locator('[data-testid="activity-item"]:visible')
    .filter({ hasText: MIDDLE })
    .getByText(MIDDLE)
  await expect(name).toBeVisible()
  await page.mouse.move(640, 790)
  expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false)
})

test('a name too long for the row still says itself in full on hover', async ({ page }) => {
  await expect(row(page).getByText(NAME)).toHaveAttribute('title', NAME)
})

test('on hover, edit and delete are there and can be pressed', async ({ page }) => {
  await row(page).hover()
  const edit = row(page).getByRole('button', { name: `Edit ${NAME}` })
  const remove = row(page).getByRole('button', { name: `Delete ${NAME}` })
  await expect(edit).toBeVisible()
  await expect(edit).toHaveCSS('opacity', '1')
  for (const button of [edit, remove]) {
    const hit = await button.evaluate((el) => {
      const b = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
    })
    expect(hit).toBe(true)
  }
  await edit.click()
  await expect(page.getByRole('dialog', { name: /edit/i })).toBeVisible()
})

type Page = import('@playwright/test').Page
type Locator = import('@playwright/test').Locator

/** Once the sheet has come up and nothing on the page moves any more. */
async function still(page: Page, what: Locator) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  let before = await what.boundingBox()
  await expect
    .poll(async () => {
      const now = await what.boundingBox()
      const same = JSON.stringify(now) === JSON.stringify(before)
      before = now
      return same
    })
    .toBe(true)
}

/**
 * A point on the name, `back` pixels before its end, and whether the name is what is under
 * it there: measured and asked in one go, so nothing can move in between.
 */
const onTheName = (name: Locator, back: number) =>
  name.evaluate((el, back) => {
    const b = el.getBoundingClientRect()
    const p = { x: b.right - back, y: b.top + b.height / 2 }
    return { ...p, isName: el.contains(document.elementFromPoint(p.x, p.y)) }
  }, back)

/**
 * On a tablet there is no hover, so `group-hover` never applies: from 640 to 1023 the list
 * is in the Activities sheet, and from 1024 (an iPad Pro held sideways) in the sidebar.
 * Hidden there, edit and delete were invisible and still took a tap; over the end of the
 * row, a tap on a name would have opened them. Where nothing can hover, they are shown and
 * keep their own place, as on a phone.
 */
test.describe('on a touch screen without hover', () => {
  test.use({ hasTouch: true, isMobile: true })

  for (const width of [800, 1280]) {
    test(`at ${width}, a tap on the end of a name opens nothing, and edit is there to tap`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 1000 })
      expect(await page.evaluate(() => matchMedia('(hover: hover)').matches)).toBe(false)
      expect(await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)).toBe(true)
      if (width < 1024) await page.getByTestId('fab-button').tap()
      const item = page.locator('[data-testid="activity-item"]:visible').filter({ hasText: NAME })
      const name = item.getByText(NAME)
      await expect(name).toBeVisible()
      await still(page, name)

      // Up to its last pixels, the name itself is what is under the finger, not a button
      // hidden over it.
      expect((await onTheName(name, 4)).isName).toBe(true)
      // A tap a little inside it: right at its end, Chromium moves a finger onto the edit
      // button that now starts there, in sight, as it does on a phone.
      const at = await onTheName(name, 24)
      expect(at.isName).toBe(true)
      await page.touchscreen.tap(at.x, at.y)
      await page.waitForTimeout(400)
      await expect(page.getByRole('dialog', { name: /edit/i })).toHaveCount(0)
      // The question before deleting is an alertdialog, not a dialog.
      await expect(page.getByRole('alertdialog')).toHaveCount(0)

      const edit = item.getByRole('button', { name: `Edit ${NAME}` })
      await expect(edit).toHaveCSS('opacity', '1')
      const size = (await edit.boundingBox())!
      expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
      await edit.tap()
      await expect(page.getByRole('dialog', { name: /edit/i })).toBeVisible()
    })
  }
})

/**
 * A touch laptop (a Surface, a touch Chromebook) hovers with its trackpad and has a finger
 * too. The finger lands without hovering first, and Chromium (so WebView2, Daylo on Windows)
 * moves the hover onto the row as it lands, before choosing what takes the tap: buttons
 * hidden over the end of the row would take it. So they are hidden only where there is no
 * touch screen at all. Playwright has no such laptop (a touch screen makes Chromium report
 * no hover), so the rule is read as it was built, and what it prevents is shown on a
 * computer without one.
 */
test.describe('on a touch laptop, which can hover', () => {
  test('the buttons are hidden over the row only where there is no touch screen', async ({
    page,
  }) => {
    const media = await page.evaluate(() => {
      // Tailwind 4 puts its rules in a layer, and nests the media queries inside them.
      const found: Record<string, string[]> = {}
      const inside = (rule: CSSRule): string[] =>
        rule instanceof CSSMediaRule
          ? [rule.conditionText, ...Array.from(rule.cssRules).flatMap(inside)]
          : rule instanceof CSSGroupingRule || rule instanceof CSSStyleRule
            ? Array.from(rule.cssRules).flatMap(inside)
            : []
      const walk = (rules: CSSRuleList, chain: string[]) => {
        for (const rule of Array.from(rules)) {
          if (rule instanceof CSSMediaRule) walk(rule.cssRules, [...chain, rule.conditionText])
          else if (rule instanceof CSSLayerBlockRule) walk(rule.cssRules, chain)
          else if (rule instanceof CSSStyleRule) {
            for (const name of ['opacity-0', 'absolute']) {
              if (rule.selectorText.includes(`no-touch\\:${name}`)) {
                found[name] = [...chain, ...Array.from(rule.cssRules).flatMap(inside)]
              }
            }
          }
        }
      }
      for (const sheet of Array.from(document.styleSheets)) walk(sheet.cssRules, [])
      return found
    })
    for (const name of ['opacity-0', 'absolute']) {
      const chain = (media[name] ?? []).join(' and ').replace(/\s+/g, ' ')
      expect(chain).toContain('hover: hover')
      expect(chain).toContain('not (any-pointer: coarse)')
    }
  })

  test('where there is none, a finger on the very end of a name would land on them', async ({
    page,
  }) => {
    expect(await page.evaluate(() => matchMedia('(hover: hover)').matches)).toBe(true)
    expect(await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)).toBe(false)
    const name = row(page).getByText(NAME)
    await expect(name).toBeVisible()
    await still(page, name)

    // Over the end of the name, hidden: why they are hidden only without a touch screen.
    const at = await onTheName(name, 4)
    expect(at.isName).toBe(false)
    const cdp = await page.context().newCDPSession(page)
    const finger = async (x: number, y: number) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await finger(at.x, at.y)
    await expect(page.getByRole('alertdialog')).toHaveCount(1)
  })

  test('a finger put down this way does press what it lands on', async ({ page }) => {
    const add = (await page.getByRole('button', { name: /add/i }).first().boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    const x = add.x + add.width / 2
    const y = add.y + add.height / 2
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.getByRole('dialog')).toHaveCount(1)
  })
})
