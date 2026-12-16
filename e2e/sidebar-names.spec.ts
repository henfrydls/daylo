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
      if (width < 1024) await page.getByTestId('fab-button').tap()
      const item = page.locator('[data-testid="activity-item"]:visible').filter({ hasText: NAME })
      const name = item.getByText(NAME)
      await expect(name).toBeVisible()

      const box = (await name.boundingBox())!
      const y = box.y + box.height / 2
      // Up to its last pixels, the name itself is what is under the finger, not a button
      // hidden over it.
      expect(
        await name.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), {
          x: box.x + box.width - 4,
          y,
        })
      ).toBe(true)
      // A tap a little inside it: right at its end, Chromium moves a finger onto the edit
      // button that now starts there, in sight, as it does on a phone.
      await page.touchscreen.tap(box.x + box.width - 24, y)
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
