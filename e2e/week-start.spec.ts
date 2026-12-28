import { test, expect } from './test'
import { PHONE, SCREENS, openAt, zoomText } from './large-text'

/**
 * The two cards of "Week starts on" (#348) on a small phone with large text.
 *
 * Each card holds the week's seven letters above its name, and the chosen one a tick in
 * the corner. large-text.spec.ts already fails on text out of its box and controls on top
 * of each other; this measures what it does not: the letters against the tick, the name
 * against the tick, and the letters hidden once the text is too large for them.
 */

const SETTINGS = SCREENS.find((s) => s.name === 'Settings')!
const SCALES = [1, 1.3, 1.6, 2]

const measure = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const box = (r: DOMRect) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom })
    return ['sunday', 'monday'].map((id) => {
      const input = document.querySelector(`[data-testid="week-start-${id}"]`)!
      const label = input.closest('label')!
      const card = input.nextElementSibling as HTMLElement
      const letters = card.querySelector('[aria-hidden="true"]') as HTMLElement
      const text = [...card.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)!
      const range = document.createRange()
      range.selectNodeContents(text)
      const mark = label.querySelector(':scope > svg')
      return {
        id,
        card: box(card.getBoundingClientRect()),
        name: box(range.getBoundingClientRect()),
        // The letter as drawn, not its column: a column keeps its width however large the
        // letter in it grows.
        letters: [...letters.children].map((l) => {
          const glyph = document.createRange()
          glyph.selectNodeContents(l)
          return box(glyph.getBoundingClientRect())
        }),
        lettersShown: getComputedStyle(letters).visibility !== 'hidden',
        mark: mark ? box(mark.getBoundingClientRect()) : null,
      }
    })
  })

type Box = { left: number; right: number; top: number; bottom: number }
const overlap = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
const inside = (a: Box, b: Box) =>
  a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom

for (const width of [320, 360, 411]) {
  test.describe(`Week starts on, at ${width}px`, () => {
    test.use({ viewport: { width, height: 780 }, ...PHONE })

    test(`keeps its letters and its name clear of the tick, with text at ${SCALES.map((s) => `${s * 100}%`).join(', ')}`, async ({
      page,
    }) => {
      await openAt(page, SETTINGS, 1)
      await page.getByRole('radio', { name: 'Monday' }).check({ force: true })
      const found: string[] = []
      const shownAt: Record<string, boolean> = {}
      for (const scale of SCALES) {
        await zoomText(page, scale)
        for (const card of await measure(page)) {
          const at = `${scale * 100}% ${card.id}`
          if (card.card.bottom - card.card.top < 44) found.push(`${at}: card under 44px high`)
          if (!inside(card.name, card.card)) found.push(`${at}: name out of the card`)
          if (card.mark && overlap(card.name, card.mark)) found.push(`${at}: name on the tick`)
          if (card.lettersShown) {
            for (const letter of card.letters) {
              if (!inside(letter, card.card)) found.push(`${at}: a letter out of the card`)
              if (card.mark && overlap(letter, card.mark)) found.push(`${at}: a letter on the tick`)
            }
            // Seven letters in a row, none on another.
            for (let i = 1; i < card.letters.length; i++) {
              if (card.letters[i].left < card.letters[i - 1].right - 0.5) {
                found.push(`${at}: letters ${i} and ${i + 1} touch`)
              }
            }
          }
          shownAt[at] = card.lettersShown
        }
      }
      expect(found).toEqual([])
      // At the size somebody normally has, the letters are there to be seen.
      expect(shownAt['100% sunday'] && shownAt['100% monday']).toBe(true)
    })
  })
}
