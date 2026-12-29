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
 * Whether what is asked is taller than its box, and whether the line over the buttons is
 * drawn. The line says there is more above it: drawn when there is, and only then.
 */
const lineOverButtons = (page: Page) =>
  page.getByTestId('confirm-dialog-confirm').evaluate((confirm) => {
    const buttons = confirm.parentElement!
    const asked = buttons.previousElementSibling!
    return {
      overflows: asked.scrollHeight > asked.clientHeight + 1,
      line: parseFloat(getComputedStyle(buttons).borderTopWidth) > 0,
    }
  })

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
          const { overflows, line } = await lineOverButtons(page)
          expect(line, 'the line over the buttons, drawn when what is asked overflows').toBe(
            overflows
          )
          // Where growth saw it: Replace at 800x360 and 180% does not fit.
          if (mode === 'replace' && width === 800 && scale === 1.8) expect(overflows).toBe(true)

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
        })
      }
    })
  }
}

// A question that fits draws no line over its buttons.
test.describe('a question that fits', () => {
  test.use({ viewport: { width: 800, height: 900 }, ...PHONE })

  test('draws no line over the buttons', async ({ page }) => {
    await openAt(page, IMPORT, 1)
    await page.locator('input[type="file"]').setInputFiles(backup)
    await page.getByRole('button', { name: 'Import Data' }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await settle(page)

    expect(await lineOverButtons(page)).toEqual({ overflows: false, line: false })
  })

  // Turned on its side while open: the line comes when the question stops fitting, and goes
  // when it fits again.
  test('draws it once the window is too short, and takes it away again', async ({ page }) => {
    await openAt(page, IMPORT, 1.8)
    await page.locator('input[type="file"]').setInputFiles(backup)
    await page.getByRole('radio', { name: /Replace all/ }).check()
    await page.getByRole('button', { name: 'Import Data' }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await settle(page)
    expect(await lineOverButtons(page)).toEqual({ overflows: false, line: false })

    await page.setViewportSize({ width: 800, height: 360 })
    await settle(page)
    expect(await lineOverButtons(page)).toEqual({ overflows: true, line: true })

    await page.setViewportSize({ width: 800, height: 900 })
    await settle(page)
    expect(await lineOverButtons(page)).toEqual({ overflows: false, line: false })
  })
})
