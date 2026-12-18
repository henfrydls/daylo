import { test, expect } from './test'

/**
 * Names in the desktop sidebar (#216). Edit and delete only show on hover or focus, but
 * they kept their width while hidden, and names were cut at about fourteen characters.
 * Now they sit over the end of the row when shown, so the name has the whole row.
 */

const NAME = 'Dormir antes de medianoche'
/** Cut at "Dormir antes d" before: fourteen characters was all the row left a name. */
const MIDDLE = 'Dormir antes de 12'
/** Too long even for two lines at the widest a row gets on a touch screen. */
const LONGEST = 'Tomar la pastilla de la presion con el desayuno y la cena todos los dias sin falta'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ([name, middle, longest]) => {
      localStorage.setItem(
        'simple-calendar-storage',
        JSON.stringify({
          state: {
            activities: [name, middle, 'Read', longest].map((n, i) => ({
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
    [NAME, MIDDLE, LONGEST]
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

test('with a mouse the bin is on the row, and the form has no Delete activity', async ({
  page,
}) => {
  await row(page).hover()
  await expect(row(page).getByRole('button', { name: `Delete ${NAME}` })).toBeVisible()
  await row(page)
    .getByRole('button', { name: `Edit ${NAME}` })
    .click()
  const form = page.getByRole('dialog', { name: /edit/i })
  await expect(form).toBeVisible()
  await expect(form.getByRole('button', { name: 'Save Changes' })).toBeVisible()
  await expect(form.getByRole('button', { name: 'Delete activity' })).toBeHidden()
})

test('with a mouse a long name stays on one line', async ({ page }) => {
  const name = row(page).getByText(NAME)
  await expect(name).toBeVisible()
  expect(await lines(name)).toBe(1)
})

// It was 8 pixels taller than the row it replaces: Undo's 32 pixels inside the row's
// padding, where the name's line is 24. Everything under it, down to "Show less", moved.
test('with a mouse the struck row is as tall as the row was, and nothing under it moves', async ({
  page,
}) => {
  const below = page.locator('[data-testid="activity-item"]:visible').filter({ hasText: 'Read' })
  await expect(below).toBeVisible()
  const was = (await row(page).boundingBox())!.height
  const belowWas = (await below.boundingBox())!.y
  await row(page).hover()
  await row(page)
    .getByRole('button', { name: `Delete ${NAME}` })
    .click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click()
  const gone = page.locator('[data-testid="activity-gone"]:visible')
  await expect(gone).toContainText(NAME)
  expect((await gone.boundingBox())!.height).toBe(was)
  expect((await below.boundingBox())!.y).toBe(belowWas)
  // Still a target a mouse can find: 32 pixels high, though it takes the name's 24.
  const undo = gone.getByRole('button', { name: `Undo deleting ${NAME}` })
  expect((await undo.boundingBox())!.height).toBeGreaterThanOrEqual(32)
})

/** How many lines a name takes, by its height against its line height. */
const lines = (name: import('@playwright/test').Locator) =>
  name.evaluate((el) => {
    const line = parseFloat(getComputedStyle(el).lineHeight)
    return Math.round(el.getBoundingClientRect().height / line)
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
 * row, a tap on a name would have opened them. Where nothing can hover, the pencil is shown
 * and keeps its own place, as on a phone, and is the one button: deleting is in its form.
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

    /**
     * One button, the pencil: the bin is in the form it opens, so the name keeps its room
     * (#333). Two buttons of 44 took 92 pixels, and at 1280 cut a name of fifteen letters.
     */
    test(`at ${width}, the row has one button, the pencil, of 44 pixels`, async ({ page }) => {
      const item = await openList(page, width, NAME)
      const buttons = item.locator('button:visible')
      await expect(buttons).toHaveCount(1)
      await expect(buttons).toHaveAccessibleName(`Edit ${NAME}`)
      const size = (await buttons.boundingBox())!
      expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
      await expect(item.getByTestId('activity-delete')).toBeHidden()
    })

    test(`at ${width}, Delete activity asks over the form, Cancel goes back to it, Delete leaves Undo`, async ({
      page,
    }) => {
      const item = await openList(page, width, NAME)
      await item.getByRole('button', { name: `Edit ${NAME}` }).tap()
      const form = page.getByRole('dialog', { name: /edit/i })
      const question = page.getByRole('alertdialog')
      const remove = form.getByRole('button', { name: 'Delete activity' })
      await expect(remove).toBeVisible()
      // Its own height, not its box: the form comes in scaled, at 95% for a moment.
      expect(
        await remove.evaluate((el) => (el as HTMLElement).offsetHeight)
      ).toBeGreaterThanOrEqual(44)

      await remove.tap()
      await expect(question).toBeVisible()
      await expect(question.getByText(`Delete "${NAME}"?`)).toBeVisible()
      await expect(form).toBeVisible()
      await question.getByRole('button', { name: 'Cancel' }).tap()
      await expect(question).toHaveCount(0)
      await expect(form).toBeVisible()
      await expect(remove).toBeVisible()

      await remove.tap()
      await question.getByRole('button', { name: 'Delete', exact: true }).tap()
      await expect(question).toHaveCount(0)
      await expect(form).toHaveCount(0)
      const gone = page.locator('[data-testid="activity-gone"]:visible')
      await expect(gone).toContainText(NAME)
      await expect(gone.getByRole('button', { name: `Undo deleting ${NAME}` })).toBeVisible()
    })

    /** Its comment says so: nothing under the finger moves until it goes. */
    for (const name of [NAME, MIDDLE]) {
      test(`at ${width}, the struck row of "${name}" is as tall as the row was`, async ({
        page,
      }) => {
        const item = await openList(page, width, name)
        await still(page, item)
        const was = (await item.boundingBox())!.height
        // And as much room for the name, so a name breaks where it did, whatever its length.
        const room = (row: Locator) => row.locator('div.flex-1').first().boundingBox()
        const hadRoom = (await room(item))!.width
        await item.getByRole('button', { name: `Edit ${name}` }).tap()
        await page.getByRole('button', { name: 'Delete activity' }).tap()
        await page
          .getByRole('alertdialog')
          .getByRole('button', { name: 'Delete', exact: true })
          .tap()
        const gone = page.locator('[data-testid="activity-gone"]:visible')
        await expect(gone).toContainText(name)
        await still(page, gone)
        expect((await gone.boundingBox())!.height).toBe(was)
        expect((await room(gone))!.width).toBe(hadRoom)
      })
    }
  }

  test('at 1280, a name of twenty-six letters reads in full, on two lines', async ({ page }) => {
    const name = (await openList(page, 1280, NAME)).getByText(NAME)
    await still(page, name)
    const cut = await name.evaluate(
      (el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight
    )
    expect(cut).toBe(false)
    expect(await lines(name)).toBe(2)
  })

  test('at 1280, a name too long for two lines stops at two, before the pencil', async ({
    page,
  }) => {
    const item = await openList(page, 1280, LONGEST)
    const name = item.getByText(LONGEST)
    await still(page, name)
    expect(await lines(name)).toBe(2)
    const edit = (await item.getByRole('button', { name: `Edit ${LONGEST}` }).boundingBox())!
    const box = (await name.boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(edit.x)
    const row = (await item.boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(row.y + row.height)
  })
})

/** The list where a finger finds it: the sidebar from 1024, the Activities sheet below. */
async function openList(page: Page, width: number, name: string) {
  await page.setViewportSize({ width, height: 1000 })
  if (width < 1024) await page.getByTestId('fab-button').tap()
  const item = page.locator('[data-testid="activity-item"]:visible').filter({ hasText: name })
  await expect(item).toBeVisible()
  return item
}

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
