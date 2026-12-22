import { test, expect } from './test'
import { PHONE, SCREENS, openAt, whatIsBroken } from './large-text'

/**
 * Daylo with large text on a small phone.
 *
 * On Android the size of text chosen in the system settings reaches the app through the
 * WebView's text zoom, which makes every font size bigger and nothing else: boxes,
 * circles, paddings and icons keep their size. On a Galaxy S24+ at 320px with text at
 * 130%, and at 411px with 200%, the month's title broke into two centered lines, today's
 * number came out of its circle, and at 320px with 200% the Activities button was cut on
 * the right.
 *
 * This runs every screen there is at three phone widths and three text sizes, and fails
 * on what a person would see as broken: the page scrolling sideways, something reaching
 * past the edge of the screen, text cut by its box or out of it, two controls on top of
 * each other, and a day's number out of its circle.
 */

for (const screen of SCREENS) {
  for (const width of [320, 360, 411]) {
    for (const scale of [1, 1.3, 2]) {
      test.describe(`${screen.name} at ${width}px`, () => {
        test.use({ viewport: { width, height: 780 }, ...PHONE })

        test(`with text at ${scale * 100}%`, async ({ page }) => {
          const broken = screen.stillBroken
          test.fail(broken?.width === width && broken.scale === scale, broken?.why)
          await openAt(page, screen, scale)
          expect(await whatIsBroken(page)).toEqual([])
        })
      })
    }
  }
}
