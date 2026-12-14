import { readFileSync } from 'fs'
import { test as base } from '@playwright/test'

export * from '@playwright/test'

/** The version this build is, as package.json says. */
export const THIS_VERSION: string = JSON.parse(readFileSync('package.json', 'utf-8')).version

/**
 * Playwright's `test`, with this version written down as having run already.
 *
 * Since 1.6.3 the first launch of a new version says what changed (#194), and while that
 * card is up nothing else puts itself: no question with stars, no reminder offer, no APK
 * sheet. Data seeded without `lastVersionRan` reads as a copy from 1.6.2 or older, so every
 * test that seeds would be that first launch, and the surfaces it is about would wait for
 * a next launch that never comes.
 *
 * So a seeded state with no `lastVersionRan` gets this version, as it is written. A seed
 * that names one (the card's own tests, or one that wants the card) is left as it is, and
 * so is everything the app writes, which always carries the field once it has run.
 */
export const test = base.extend<{ thisVersionRan: void }>({
  thisVersionRan: [
    async ({ page }, use) => {
      await page.addInitScript((version) => {
        const setItem = Storage.prototype.setItem
        Storage.prototype.setItem = function (key: string, value: string) {
          if (key === 'simple-calendar-storage') {
            try {
              const stored = JSON.parse(value)
              const state = stored?.state
              if (state !== null && typeof state === 'object' && !('lastVersionRan' in state)) {
                value = JSON.stringify({ ...stored, state: { ...state, lastVersionRan: version } })
              }
            } catch {
              // Not JSON: a test about unreadable data. Left exactly as it is.
            }
          }
          return setItem.call(this, key, value)
        }
      }, THIS_VERSION)
      await use()
    },
    { auto: true },
  ],
})
