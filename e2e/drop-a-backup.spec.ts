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

/**
 * Drags something over `selector` and lets it go there: a backup file, a link, or plain
 * text. Says whether each event was prevented.
 */
const dropOn = (
  page: Page,
  selector: string,
  what: 'file' | 'link' | 'text' | 'linux-file' | 'linux-link' = 'file'
) =>
  page.evaluate(
    ({ selector, text, what }) => {
      const target = document.querySelector(selector)
      if (!target) throw new Error(`nothing matches ${selector}`)
      const data = new DataTransfer()
      if (what === 'file') {
        data.items.add(new File([text], 'daylo-backup.json', { type: 'application/json' }))
      } else if (what === 'linux-file' || what === 'linux-link') {
        // What WebKitGTK hands the page for a file from the desktop: its address and no
        // file (WebKit bugs 323277 and 320301).
        const address =
          what === 'linux-file' ? 'file:///home/someone/daylo-backup.json' : 'https://example.com/'
        data.setData('text/uri-list', address)
        data.setData('text/html', `<a href="${address}">daylo-backup.json</a>`)
        // A link carries text as well; a file never does (measured with a real X11 drag).
        if (what === 'linux-link') data.setData('text/plain', address)
      } else if (what === 'link') {
        data.setData('text/uri-list', 'https://example.com/')
        data.setData('text/plain', 'https://example.com/')
      } else {
        data.setData('text/plain', 'Read')
      }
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
    { selector, text: BACKUP, what }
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

test("text dragged into a field is the field's, and a file is not", async ({ page }) => {
  await page.getByRole('button', { name: '+ Add' }).click()
  const field = '[data-testid="activity-name-input"]'
  await expect(page.locator(field).first()).toBeVisible()

  const text = await dropOn(page, field, 'text')
  expect(text.over.prevented).toBe(false)
  expect(text.drop.prevented).toBe(false)

  const file = await dropOn(page, field, 'file')
  expect(file.drop.prevented).toBe(true)
})

test('a link let go on the calendar opens nothing', async ({ page }) => {
  const address = page.url()

  const { over, drop } = await dropOn(page, '[data-testid="app-header"]', 'link')

  expect(over).toEqual({ prevented: true, effect: 'none' })
  expect(drop.prevented).toBe(true)
  expect(page.url()).toBe(address)
})

/**
 * A backup from a Linux desktop. WebKitGTK gives the page its address and not the file,
 * and only a file input's own default takes it, so the input covers the zone and is left
 * that default. What the engine then does with it follows only a real drag, which a test
 * cannot make (it was measured on WebKitGTK 2.52.3 with a real X11 drag); what decides it
 * is that nothing prevents the drop, and that is what is read here.
 */
test.describe('a backup from a Linux desktop', () => {
  const INPUT = `${DIALOG} input[type="file"]`

  test.beforeEach(async ({ page }) => {
    await page.getByRole('button', { name: 'Import your backup' }).click()
    await expect(page.locator(DIALOG)).toBeVisible()
  })

  test('is let go on the file input, which covers the whole zone', async ({ page }) => {
    // Measured together and once the dialog has stopped growing in.
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== 'running')
    )
    const { zone, input, under } = await page.evaluate(() => {
      const label = document.querySelector('[role="dialog"] label:has(input[type="file"])')!
      const box = label.getBoundingClientRect()
      const own = label.querySelector('input[type="file"]')!.getBoundingClientRect()
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      const edge = (r: DOMRect) => [r.left, r.top, r.right, r.bottom].map(Math.round)
      return {
        zone: edge(box),
        input: edge(own),
        under: hit instanceof HTMLInputElement ? hit.type : hit?.tagName,
      }
    })
    // Its border included: a drop on the border is the input's too.
    expect(input).toEqual(zone)
    // What is under the middle of the zone is the input.
    expect(under).toBe('file')
  })

  test('is left to that input, dragged and let go', async ({ page }) => {
    const { over, drop } = await dropOn(page, INPUT, 'linux-file')
    expect(over.prevented).toBe(false)
    expect(drop.prevented).toBe(false)
  })

  test('but a link let go there opens nothing', async ({ page }) => {
    const address = page.url()
    const { over, drop } = await dropOn(page, INPUT, 'linux-link')
    expect(over).toEqual({ prevented: true, effect: 'none' })
    expect(drop.prevented).toBe(true)
    expect(page.url()).toBe(address)
  })

  test('and a backup that carries its file is read by the zone, as before', async ({ page }) => {
    const { drop } = await dropOn(page, INPUT, 'file')
    expect(drop.prevented).toBe(true)
    await expect(page.locator(DIALOG)).toContainText('1 activity')
  })

  test('and outside the zone it is still kept out', async ({ page }) => {
    const { over, drop } = await dropOn(page, `${DIALOG} h2`, 'linux-file')
    expect(over).toEqual({ prevented: true, effect: 'none' })
    expect(drop.prevented).toBe(true)
  })
})
