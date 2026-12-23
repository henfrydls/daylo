import { test, expect } from './test'
import { PHONE, SCREENS, openAt, whatIsBroken, zoomText } from './large-text'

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

/** The text sizes, checked one after another on the same screen. */
const SCALES = [1, 1.3, 2]

for (const screen of SCREENS) {
  for (const width of [320, 360, 411]) {
    test.describe(screen.name, () => {
      test.use({ viewport: { width, height: 780 }, ...PHONE })

      // One page per screen and width, and the text size changed on it: loading the page and
      // opening the screen again for each size took the whole suite past CI's ten minutes.
      test(`at ${width}px, with text at ${SCALES.map((s) => `${s * 100}%`).join(', ')}`, async ({
        page,
      }) => {
        await openAt(page, screen, SCALES[0])
        const found: Record<string, string[]> = {}
        for (const scale of SCALES) {
          await zoomText(page, scale)
          found[`${scale * 100}%`] = await whatIsBroken(page)
        }
        const broken = screen.stillBroken
        if (broken?.width === width) {
          const at = `${broken.scale * 100}%`
          expect(found[at], `still broken, and expected to be: ${broken.why}`).not.toEqual([])
          delete found[at]
        }
        expect(found).toEqual(Object.fromEntries(Object.keys(found).map((scale) => [scale, []])))
      })
    })
  }
}
