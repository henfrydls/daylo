import { test, expect, devices, type Page } from './test'

const { userAgent, deviceScaleFactor } = devices['Pixel 7']
test.use({
  userAgent,
  deviceScaleFactor,
  isMobile: true,
  hasTouch: true,
  viewport: { width: 412, height: 839 },
})

async function asTheAndroidApp(page: Page) {
  await page.route(/checkin\.henfrydls\.com/, (route) => route.abort())
  await page.addInitScript(() => {
    const callbacks = new Map<number, (m: unknown) => void>()
    const listeners: Array<{ event: string; channel: number }> = []
    let next = 1
    let index = 0
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        transformCallback: (cb: (m: unknown) => void) => {
          const id = next++
          callbacks.set(id, cb)
          return id
        },
        unregisterCallback: (id: number) => callbacks.delete(id),
        invoke: (command: string, args?: { event?: string; handler?: { id: number } }) => {
          if (
            command === 'plugin:app|register_listener' ||
            command === 'plugin:notification|register_listener'
          ) {
            listeners.push({ event: args?.event ?? '', channel: args?.handler?.id ?? -1 })
            return Promise.resolve()
          }
          if (command === 'plugin:app|remove_listener') return Promise.resolve()
          return Promise.resolve(
            command === 'reminders_available' ||
              command === 'plugin:notification|is_permission_granted'
              ? true
              : null
          )
        },
      },
      __back: () => {
        let heard = 0
        for (const { event, channel } of listeners) {
          const cb = callbacks.get(channel)
          if (event !== 'back-button' || cb === undefined) continue
          cb({ index: index++, message: { canGoBack: false } })
          heard++
        }
        return heard
      },
    })
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: { permission: 'granted' },
    })
    localStorage.setItem(
      'simple-calendar-storage',
      JSON.stringify({
        state: {
          activities: [
            {
              id: 'a1',
              name: 'Read',
              color: '#10B981',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          logs: [],
          reminderOffered: true,
          feedbackInviteSeen: true,
          checkinEnabled: false,
        },
        version: 0,
      })
    )
  })
  await page.goto('/')
}

const pressBack = (page: Page) =>
  page.evaluate(() => (window as unknown as { __back: () => number }).__back())

/**
 * The three dots on an Android phone that is turned (68 in the list after 1.6.7). The
 * header holds one menu for a phone held upright and one for a wider window, and only one
 * is drawn. Turned with the menu open, the one that was open went on being open out of
 * sight, on the back stack: the next back closed it, and nothing seen changed.
 */
test('turning the phone closes the menu, and the next back is for what is seen', async ({
  page,
}) => {
  await asTheAndroidApp(page)
  const drawn = () =>
    page
      .locator('[role="menu"]')
      .evaluateAll((menus) => menus.filter((m) => m.getClientRects().length > 0).length)

  await page.locator('[aria-label="More options"]:visible').click()
  await expect(page.locator('[role="menu"]')).toHaveCount(1)
  expect(await drawn()).toBe(1)

  await page.setViewportSize({ width: 839, height: 412 })

  // Gone, and not open out of sight.
  await expect(page.locator('[role="menu"]')).toHaveCount(0)

  // The menu that is seen now opens, and one back takes it away.
  await page.locator('[aria-label="More options"]:visible').click()
  await expect(page.locator('[role="menu"]')).toHaveCount(1)
  expect(await drawn()).toBe(1)
  expect(await pressBack(page)).toBeGreaterThan(0)
  await expect(page.locator('[role="menu"]')).toHaveCount(0)
})
