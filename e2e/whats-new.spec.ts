import { test, expect, THIS_VERSION, type Page } from './test'

/**
 * The visual what's new, the same for every version: it names no row of Settings, and goes
 * where the version's scene says Show me goes. A version with nothing drawn shows its
 * sentence and has nothing here to check, so these skip.
 *
 * A copy just updated, with one habit: the pill is in the header, the sheet draws the scene
 * once in under five seconds and stays still, Show me opens Settings with the focus on
 * what is new and in sight, New is there once, and nothing goes to the network.
 */

async function updatedCopy(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    const state = {
      activities: [
        {
          id: 'a1',
          name: 'Read',
          color: '#10B981',
          createdAt: '2020-01-01T00:00:00.000Z',
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
      ],
      logs: [],
      lastVersionRan: '0.0.1',
      reminderOffered: true,
      feedbackInviteSeen: true,
      checkinEnabled: false,
    }
    localStorage.setItem('simple-calendar-storage', JSON.stringify({ state, version: 0 }))
  })
}

/** Every request that leaves this machine, for the whole test. */
function outside(page: Page) {
  const sent: string[] = []
  page.on('request', (request) => {
    const host = new URL(request.url()).hostname
    if (!['localhost', '127.0.0.1', '[::1]'].includes(host) && !request.url().startsWith('data:'))
      sent.push(request.url())
  })
  return sent
}

async function openTheSheet(page: Page) {
  await page.locator('[data-testid="whats-new-pill"]:visible').click()
  await expect(page.getByTestId('whats-new-sheet')).toBeVisible()
  const drawn = await page.getByTestId('whats-new-scene').count()
  test.skip(drawn === 0, `${THIS_VERSION} draws nothing: its sheet is its sentence`)
}

for (const viewport of [
  { width: 360, height: 740 },
  { width: 1200, height: 800 },
]) {
  test.describe(`at ${viewport.width} x ${viewport.height}`, () => {
    test.use({ viewport })

    test('draws once, stays still, and Show me lands on what is new', async ({ page }) => {
      const sent = outside(page)
      await updatedCopy(page)
      await page.goto('/')
      await openTheSheet(page)

      // Once, in under five seconds, and then still, with Play again.
      await expect(page.getByTestId('whats-new-sheet-again')).toBeVisible({ timeout: 5000 })
      await page.waitForTimeout(300)
      expect(
        await page.evaluate(
          () => document.getAnimations().filter((a) => a.playState === 'running').length
        )
      ).toBe(0)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
      ).toBe(true)

      await page.getByTestId('whats-new-sheet-show').click()
      await expect(page.getByTestId('settings')).toBeVisible()
      await expect(page.locator('.news-ring')).toHaveCount(1)
      const focused = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null
        const box = (element?.closest('fieldset, section') ?? element)!.getBoundingClientRect()
        return {
          inSettings: !!element?.closest('[data-testid="settings"]'),
          inSight: box.top >= 0 && box.bottom <= window.innerHeight,
        }
      })
      expect(focused).toEqual({ inSettings: true, inSight: true })
      expect(sent).toEqual([])
    })

    test('New is beside what is new once, and not after it was used', async ({ page }) => {
      await updatedCopy(page)
      await page.goto('/')
      await openTheSheet(page)
      await page.getByTestId('whats-new-sheet-close').click()

      const settingsButton = page.locator(
        '[data-testid="settings-button"]:visible, [data-testid="more-options"] > button:visible'
      )
      await settingsButton.first().click()
      const menuEntry = page.getByRole('menuitem', { name: 'Settings' })
      if (await menuEntry.isVisible().catch(() => false)) await menuEntry.click()
      const mark = page.locator('[data-new-here]')
      await expect(mark).toHaveCount(1)
      // Used: whatever the mark is beside, its group holds choices, and a person taps the
      // first one, which may be the one already chosen (Playwright's check() would then do
      // nothing at all, where a tap still counts as using it).
      const group = mark.locator('xpath=ancestor::fieldset[1]')
      await group.locator('label').first().click()
      await expect(mark).toHaveCount(0)

      await page.reload()
      await settingsButton.first().click()
      if (await menuEntry.isVisible().catch(() => false)) await menuEntry.click()
      await expect(page.getByTestId('settings')).toBeVisible()
      await expect(page.locator('[data-new-here]')).toHaveCount(0)
    })

    test('with less movement: nothing moves, two still pictures, no Play again', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await updatedCopy(page)
      await page.goto('/')
      await openTheSheet(page)
      await page.waitForTimeout(500)
      expect(
        await page.evaluate(
          () => document.getAnimations().filter((a) => a.playState === 'running').length
        )
      ).toBe(0)
      await expect(page.getByTestId('whats-new-sheet').getByText('Before')).toBeVisible()
      await expect(page.getByTestId('whats-new-sheet').getByText('Now')).toBeVisible()
      await expect(page.getByTestId('whats-new-sheet-again')).toHaveCount(0)
    })
  })
}
