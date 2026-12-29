import { test, expect, type Locator, type Page } from './test'
import { PHONE, SCREENS, openAt, settle } from './large-text'

/**
 * The question before importing, on a phone held sideways with large text.
 *
 * The confirm dialog had no height of its own. In a window 360 pixels tall with text at
 * 180%, Replace all was pushed below the bottom of the screen, where nothing could reach
 * it, and at 640x336 the question for Merge went the same way from 150%. What is asked now
 * scrolls inside the dialog, and the two buttons that answer it stay in the window.
 */

const IMPORT = SCREENS.find((screen) => screen.name === 'Import')!

const backup = {
  name: 'daylo-backup.json',
  mimeType: 'application/json',
  buffer: Buffer.from(
    JSON.stringify({
      activities: [
        {
          id: 'b1',
          name: 'Swim',
          color: '#3B82F6',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      logs: [
        {
          id: 'bl1',
          activityId: 'b1',
          date: '2026-01-02',
          completed: true,
          createdAt: '2026-01-02T00:00:00.000Z',
        },
      ],
    })
  ),
}

/** The answering buttons that are not wholly inside the window, with where they are. */
const answersOutside = (page: Page) =>
  page.getByRole('alertdialog').evaluate((dialog) =>
    ['confirm-dialog-confirm', 'confirm-dialog-cancel'].flatMap((id) => {
      const r = dialog.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect()
      return r.top >= 0 && r.bottom <= window.innerHeight
        ? []
        : [`${id}: ${Math.round(r.top)} to ${Math.round(r.bottom)} of ${window.innerHeight}`]
    })
  )

/**
 * Whether more of what is asked waits below the bottom of its box, and whether the fade over
 * that edge is shown. The fade says there is more: shown while there is, and only then. And
 * nothing else marks the edge: the line over the buttons it replaced is gone.
 */
const fadeAtTheEdge = (page: Page) =>
  page.locator('#confirm-dialog-message').evaluate((node) => {
    let box = node.parentElement!
    while (!['auto', 'scroll'].includes(getComputedStyle(box).overflowY)) box = box.parentElement!
    const fade = document.querySelector('[data-testid="confirm-dialog-more"]')
    const shown =
      fade !== null &&
      getComputedStyle(fade).display !== 'none' &&
      parseFloat(getComputedStyle(fade).opacity) > 0
    const buttons = document.querySelector('[data-testid="confirm-dialog-confirm"]')!.parentElement!
    return {
      moreBelow: box.scrollTop + box.clientHeight < box.scrollHeight - 1,
      fade: shown,
      line: parseFloat(getComputedStyle(buttons).borderTopWidth) > 0,
    }
  })

/** Over the box that scrolls the question, the wheel turned all the way down. */
async function wheelToTheEnd(page: Page) {
  const over = await page.locator('#confirm-dialog-message').evaluate((node) => {
    let box = node.parentElement!
    while (!['auto', 'scroll'].includes(getComputedStyle(box).overflowY)) box = box.parentElement!
    const r = box.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.move(over.x, over.y)
  await page.mouse.wheel(0, 3000)
  await settle(page)
}

/**
 * Scrolled to with the wheel over the question, as a person would, and not with
 * scrollIntoView: a box that clips without scrolling can still be scrolled by script, and a
 * test that did it that way would pass a dialog nobody can scroll.
 */
async function wheelUntilSeen(page: Page, target: Locator) {
  // Over the top of what holds the question: the box that scrolls it, or the dialog when
  // nothing does. Not over the title, which the first scroll may have taken out of sight.
  const over = await page.locator('#confirm-dialog-message').evaluate((node) => {
    let up = node.parentElement
    while (up && up.getAttribute('role') !== 'alertdialog') {
      if (['auto', 'scroll'].includes(getComputedStyle(up).overflowY)) break
      up = up.parentElement
    }
    const r = up!.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: Math.max(r.top, 0) + 12 }
  })
  await page.mouse.move(over.x, over.y)
  await page.mouse.wheel(0, -2000)
  for (let step = 0; step < 40; step++) {
    if ((await target.evaluate(seenAt)) >= 0.9) return
    await page.mouse.wheel(0, 30)
    await settle(page)
  }
  expect(
    await target.evaluate(seenAt),
    'how much of it the wheel brings into sight'
  ).toBeGreaterThanOrEqual(0.9)
}

/** How much of `node` is on the screen, inside every box that clips it. */
function seenAt(node: Element): number {
  const r = node.getBoundingClientRect()
  let top = Math.max(r.top, 0)
  let bottom = Math.min(r.bottom, window.innerHeight)
  for (let up = node.parentElement; up; up = up.parentElement) {
    if (getComputedStyle(up).overflowY === 'visible') continue
    const clip = up.getBoundingClientRect()
    top = Math.max(top, clip.top)
    bottom = Math.min(bottom, clip.bottom)
  }
  return Math.max(0, bottom - top) / r.height
}

for (const [width, height] of [
  [800, 360],
  [640, 336],
] as const) {
  for (const scale of [1.5, 1.8, 2]) {
    test.describe(`at ${width}x${height}, with text at ${scale * 100}%`, () => {
      test.use({ viewport: { width, height }, ...PHONE })

      for (const mode of ['merge', 'replace'] as const) {
        test(`the question for ${mode} keeps its answers in the window`, async ({ page }) => {
          await openAt(page, IMPORT, scale)
          await page.locator('input[type="file"]').setInputFiles(backup)
          if (mode === 'replace') await page.getByRole('radio', { name: /Replace all/ }).check()
          await page.getByRole('button', { name: 'Import Data' }).click()
          const dialog = page.getByRole('alertdialog')
          await expect(dialog).toBeVisible()
          await settle(page)

          expect(await answersOutside(page)).toEqual([])
          // At the top: the fade is there exactly when more waits below.
          const atTop = await fadeAtTheEdge(page)
          expect(atTop.fade, 'the fade, shown when more waits below').toBe(atTop.moreBelow)
          expect(atTop.line).toBe(false)
          // Too low a window for the icon: it only decorates, and takes room from the text.
          await expect(dialog.getByTestId('confirm-dialog-icon')).toBeHidden()
          // Where growth saw it: Replace at 800x360 and 180% does not fit.
          if (mode === 'replace' && width === 800 && scale === 1.8) {
            expect(atTop).toEqual({ moreBelow: true, fade: true, line: false })
          }

          // The rest of what is asked can be scrolled to, the copy's button included, and
          // the answers are still where they were. Not all of it, by 0.9: the scrolled box
          // can cut a fraction of a pixel off an edge. The trial click is what matters for
          // the button: a press lands on it there.
          await wheelUntilSeen(page, dialog.locator('#confirm-dialog-message p').last())
          if (mode === 'replace') {
            const save = dialog.getByRole('button', { name: 'Save a copy of what is here first' })
            await wheelUntilSeen(page, save)
            await save.click({ trial: true })
          }
          expect(await answersOutside(page)).toEqual([])

          // At the end there is nothing more below, and no fade over the last line.
          await wheelToTheEnd(page)
          expect(await fadeAtTheEdge(page)).toEqual({ moreBelow: false, fade: false, line: false })
        })
      }
    })
  }
}

async function askToReplace(page: Page, scale: number) {
  await openAt(page, IMPORT, scale)
  await page.locator('input[type="file"]').setInputFiles(backup)
  await page.getByRole('radio', { name: /Replace all/ }).check()
  await page.getByRole('button', { name: 'Import Data' }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await settle(page)
}

// A question that fits has nothing below its edge, and no fade.
test.describe('a question that fits', () => {
  test.use({ viewport: { width: 800, height: 900 }, ...PHONE })

  test('shows no fade', async ({ page }) => {
    await openAt(page, IMPORT, 1)
    await page.locator('input[type="file"]').setInputFiles(backup)
    await page.getByRole('button', { name: 'Import Data' }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await settle(page)

    expect(await fadeAtTheEdge(page)).toEqual({ moreBelow: false, fade: false, line: false })
  })

  // Turned on its side while open: the fade comes when the question stops fitting, and goes
  // when it fits again.
  test('shows it once the window is too short, and takes it away again', async ({ page }) => {
    await askToReplace(page, 1.8)
    expect(await fadeAtTheEdge(page)).toEqual({ moreBelow: false, fade: false, line: false })

    await page.setViewportSize({ width: 800, height: 360 })
    await settle(page)
    expect(await fadeAtTheEdge(page)).toEqual({ moreBelow: true, fade: true, line: false })

    await page.setViewportSize({ width: 800, height: 900 })
    await settle(page)
    expect(await fadeAtTheEdge(page)).toEqual({ moreBelow: false, fade: false, line: false })
  })
})

// In forced colors (Windows' high contrast) the fade would be a plain block over the text,
// in the system's colour. It is not drawn there; the scrollbar the system draws says it.
test.describe('in forced colors', () => {
  test.use({ viewport: { width: 800, height: 360 }, ...PHONE })

  test('the fade is not drawn over the text', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' })
    await askToReplace(page, 1.8)

    const state = await fadeAtTheEdge(page)
    expect(state.moreBelow).toBe(true)
    expect(state.fade).toBe(false)
  })
})

// Held upright, or on a desktop, the window is tall enough and the icon is there as before.
for (const [where, viewport, phone] of [
  ['a phone held upright', { width: 390, height: 844 }, true],
  ['a desktop', { width: 1280, height: 800 }, false],
] as const) {
  test.describe(`on ${where}`, () => {
    test.use({ viewport, ...(phone ? PHONE : {}) })

    test('the question shows its icon', async ({ page }) => {
      await askToReplace(page, 1)
      await expect(page.getByTestId('confirm-dialog-icon').locator('svg')).toBeVisible()
    })
  })
}

// Where it changes: a window a little lower than 480 px has no icon, one a little taller has.
test.describe('around 480 px of height', () => {
  test.use({ viewport: { width: 800, height: 470 }, ...PHONE })

  test('the icon goes below and comes back above', async ({ page }) => {
    await askToReplace(page, 1)
    await expect(page.getByTestId('confirm-dialog-icon')).toBeHidden()
    await page.setViewportSize({ width: 800, height: 490 })
    await expect(page.getByTestId('confirm-dialog-icon').locator('svg')).toBeVisible()
  })
})
