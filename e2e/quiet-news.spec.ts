import { existsSync, readFileSync } from 'fs'
import { test, expect, THIS_VERSION, type Page } from './test'

/**
 * A version in silence that carries the last news (changelog.d/NEWS-OF): somebody who jumps
 * over the version they are of is told about it, and somebody coming from it is told
 * nothing. Only a build in silence carrying news has anything to check, so these skip on
 * every other: they run on the pull request that prepares such a version. The rules
 * themselves are App.quietNews.test.tsx's.
 */

const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf-8').trim() : '')
const QUIET = read('changelog.d/SILENT').replace(/^v/, '') === THIS_VERSION
const CARRIED = read('changelog.d/NEWS-OF').split('\n')[0].trim().replace(/^v/, '')
const ANCHOR = CARRIED.replace(/\./g, '')
// The version just before the carried one: 1.6.5 for 1.6.6, and 1.0.0 when it has no patch.
const [MAJOR, MINOR, PATCH] = CARRIED.split('.').map(Number)
const BEFORE = PATCH > 0 ? `${MAJOR}.${MINOR}.${PATCH - 1}` : '1.0.0'

async function updatedFrom(page: Page, lastVersionRan: string) {
  await page.addInitScript((last) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    const at = '2020-01-01T00:00:00.000Z'
    const state = {
      activities: [{ id: 'a1', name: 'Read', color: '#10B981', createdAt: at, updatedAt: at }],
      logs: [],
      lastVersionRan: last,
      reminderOffered: true,
      feedbackInviteSeen: true,
      checkinEnabled: false,
    }
    localStorage.setItem('simple-calendar-storage', JSON.stringify({ state, version: 0 }))
  }, lastVersionRan)
}

/** A capture for the pull request, when CAPTURE_DIR asks for one. */
async function capture(page: Page, name: string) {
  const dir = process.env.CAPTURE_DIR
  if (!dir) return
  // Once the screen is still: a shot taken while the view fades in comes out washed out.
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running')
  )
  await page.screenshot({ path: `${dir}/${name}.png` })
}

for (const viewport of [
  { width: 360, height: 740, name: 'phone' },
  { width: 1200, height: 800, name: 'desktop' },
]) {
  test.describe(`at ${viewport.width} x ${viewport.height}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } })
    test.skip(!QUIET || CARRIED === '', `${THIS_VERSION} does not ship in silence carrying news`)

    test(`from ${BEFORE}, tells what ${CARRIED} brought, as ${CARRIED}'s`, async ({ page }) => {
      await updatedFrom(page, BEFORE)
      await page.goto('/')
      const pill = page.locator('[data-testid="whats-new-pill"]:visible')
      await expect(pill).toHaveAccessibleName(`See what's new in Daylo ${CARRIED}`)
      await capture(page, `${viewport.name}-from-before-pill`)

      await pill.click()
      const sheet = page.getByRole('dialog', { name: `What's new in ${CARRIED}` })
      await expect(sheet).toBeVisible()
      await expect(page.getByTestId('whats-new-sheet-all')).toHaveAttribute(
        'href',
        new RegExp(`CHANGELOG\\.md#${ANCHOR}$`)
      )
      await page.waitForTimeout(5500)
      await capture(page, `${viewport.name}-from-before-sheet`)
    })

    test(`from ${CARRIED}, tells nothing`, async ({ page }) => {
      await updatedFrom(page, CARRIED)
      await page.goto('/')
      await expect(
        page.getByTestId('calendar-header').or(page.locator('header')).first()
      ).toBeVisible()
      await page.waitForTimeout(1000)
      await expect(page.locator('[data-testid="whats-new-pill"]:visible')).toHaveCount(0)
      await capture(page, `${viewport.name}-from-carried`)
    })
  })
}
