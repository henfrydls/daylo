import { describe, it, expect } from 'vitest'
import { DONE_COLORS, DEFAULT_DONE_COLOR, doneColor } from './colors'

/** WCAG relative luminance and contrast, for the swatches' edges on a white panel. */
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('what a completed day can wear (#207)', () => {
  it('is None and five pale colors, in this order', () => {
    expect(DONE_COLORS.map((c) => c.name)).toEqual([
      'None',
      'Green',
      'Blue',
      'Purple',
      'Pink',
      'Yellow',
    ])
  })

  it('is green for somebody who never chose', () => {
    expect(DEFAULT_DONE_COLOR).toBe('green')
  })

  it('None is the white of any other day', () => {
    expect(doneColor('none').fill).toBe('#FFFFFF')
  })

  // As pale as the green of A, which Henfry chose because it does not weigh on the screen:
  // every fill within a few hundredths of white, as the green is (1.06:1).
  it('every color is as pale as the green', () => {
    for (const color of DONE_COLORS) {
      expect(contrast(color.fill, '#FFFFFF')).toBeLessThan(1.1)
    }
  })

  // The fill alone would not show on a white panel: the swatch is told apart by its edge.
  it('every swatch has an edge of 3:1 or more on white', () => {
    for (const color of DONE_COLORS) {
      expect(contrast(color.edge, '#FFFFFF')).toBeGreaterThanOrEqual(3)
    }
  })

  it('an id this build does not know is drawn green', () => {
    expect(doneColor('orange').id).toBe('green')
    expect(doneColor('').id).toBe('green')
  })
})
