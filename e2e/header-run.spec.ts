import { test, expect, type Page } from './test'
import { PHONE, openAt, zoomText, type Seed } from './large-text'

/**
 * The run in the phone's header with large text (#343): it says "3 days" wherever there is
 * room, and "3" beside its flame only where the row has none. The notice pill gives way
 * first, down to its icon; the name "Daylo" never does. That nothing overlaps is
 * large-text.spec.ts's to check. What is read out is the whole sentence either way.
 *
 * Measured in Liberation Sans, as large-text.spec.ts is: the run loses "days" only with a
 * pill beside it and the text at 200%: on a 320px screen, and on a 360px one once the run
 * has three digits.
 */

const chip = (page: Page) => page.locator('[data-testid="streak-chip"]:visible')
const said = (page: Page) => chip(page).getByTestId('streak-pill').innerText()

const CASES: { name: string; seed: Seed; run: number; pill: boolean }[] = [
  { name: 'with no pill', seed: {}, run: 3, pill: false },
  { name: "beside What's new", seed: { lastVersionRan: '0.0.1' }, run: 3, pill: true },
  { name: 'beside Update', seed: { latest: '99.0.0' }, run: 3, pill: true },
  {
    name: "beside What's new, 128 days",
    seed: { lastVersionRan: '0.0.1', run: 128 },
    run: 128,
    pill: true,
  },
  { name: 'beside Update, 128 days', seed: { latest: '99.0.0', run: 128 }, run: 128, pill: true },
]

for (const c of CASES) {
  for (const width of [320, 360, 411]) {
    test.describe(`the run in the header, ${c.name}, at ${width}px`, () => {
      test.use({ viewport: { width, height: 780 }, ...PHONE })

      test('says "days" while it fits, and the whole sentence to a screen reader', async ({
        page,
      }) => {
        await openAt(page, { name: c.name, seed: c.seed }, 1)
        for (const scale of [1, 1.3, 2, 1]) {
          await zoomText(page, scale)
          const short = scale === 2 && c.pill && (width === 320 || (width === 360 && c.run > 99))
          expect(await said(page), `text at ${scale * 100}%`).toBe(
            short ? String(c.run) : `${c.run} days`
          )
          await expect(chip(page)).toHaveAccessibleName(new RegExp(`^${c.run} days in a row`))
        }
      })
    })
  }
}
