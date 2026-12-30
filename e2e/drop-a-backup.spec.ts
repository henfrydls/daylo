import { test, expect, type Page } from './test'

/**
 * A backup dropped on the import dialog is read, and a file let go anywhere else stays
 * out of the app.
 *
 * On the desktop the drop reached Tauri and never the page (#357): the zone's handlers
 * never ran. With Tauri's drop handling off, the page gets the file, and a drop nobody
 * takes would be the webview's default, which opens the file in place of Daylo. This
 * drives the page's half in a real engine, with React's own event delegation in the way:
 * the window's guard must leave the zone its drop and take every other one. The engine's
 * default itself only follows a real drag, which a test cannot make; what decides whether
 * it happens is whether the drop was prevented, and that is what is read.
 */

const DIALOG = '[role="dialog"][aria-labelledby^="modal-title"]'
const BACKUP = JSON.stringify({
  activities: [
    {
      id: 'b1',
      name: 'Swim',
      color: '#3B82F6',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  logs: [],
})

/** Drags a backup over `selector` and lets it go there. Says whether each was prevented. */
const dropOn = (page: Page, selector: string) =>
  page.evaluate(
    ({ selector, text }) => {
      const target = document.querySelector(selector)
      if (!target) throw new Error(`nothing matches ${selector}`)
      const data = new DataTransfer()
      data.items.add(new File([text], 'daylo-backup.json', { type: 'application/json' }))
      const fire = (type: string) => {
        const event = new DragEvent(type, {
          bubbles: true,
          cancelable: true,
          dataTransfer: data,
        })
        target.dispatchEvent(event)
        return { prevented: event.defaultPrevented, effect: data.dropEffect }
      }
      return { over: fire('dragover'), drop: fire('drop') }
    },
    { selector, text: BACKUP }
  )

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 })
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('[data-testid="app-header"]')).toBeVisible()
})

test('a backup dropped on the zone is read', async ({ page }) => {
  await page.getByRole('button', { name: 'Import your backup' }).click()
  await expect(page.locator(DIALOG)).toBeVisible()

  const { drop } = await dropOn(page, `${DIALOG} label:has(input[type="file"])`)

  expect(drop.prevented).toBe(true)
  await expect(page.getByText('Import mode:')).toBeVisible()
  await expect(page.locator(DIALOG)).toContainText('1 activity')
})

test('a file let go beside the zone, in the dialog, opens nothing', async ({ page }) => {
  await page.getByRole('button', { name: 'Import your backup' }).click()
  await expect(page.locator(DIALOG)).toBeVisible()
  const address = page.url()

  const { over, drop } = await dropOn(page, `${DIALOG} h2`)

  expect(over).toEqual({ prevented: true, effect: 'none' })
  expect(drop.prevented).toBe(true)
  await expect(page.getByText('Import mode:')).toHaveCount(0)
  expect(page.url()).toBe(address)
})

test('a file let go on the calendar, with no dialog open, opens nothing', async ({ page }) => {
  const address = page.url()

  const { over, drop } = await dropOn(page, '[data-testid="app-header"]')

  expect(over).toEqual({ prevented: true, effect: 'none' })
  expect(drop.prevented).toBe(true)
  expect(page.url()).toBe(address)
  await expect(page.locator(DIALOG)).toHaveCount(0)
})
