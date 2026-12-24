import { describe, expect, it } from 'vitest'
import postcss from 'postcss'
import { textZoom } from './text-zoom-css.js'

const run = (css) => postcss([textZoom()]).process(css, { from: undefined }).css

describe('the text size, applied by the page', () => {
  it('multiplies a font size given in px, rem or pt', () => {
    expect(run('.a{font-size:10px}')).toBe('.a{font-size:calc(10px * var(--text-zoom, 1))}')
    expect(run('.a{font-size:.875rem}')).toBe('.a{font-size:calc(.875rem * var(--text-zoom, 1))}')
    expect(run('.a{font-size:12pt}')).toBe('.a{font-size:calc(12pt * var(--text-zoom, 1))}')
  })

  it("multiplies the theme's text sizes, which text-xs and the rest read", () => {
    expect(run(':root{--text-xs:.75rem;--text-2xl:1.5rem}')).toBe(
      ':root{--text-xs:calc(.75rem * var(--text-zoom, 1));--text-2xl:calc(1.5rem * var(--text-zoom, 1))}'
    )
  })

  it("leaves the theme's line heights, and the colors named --text-something", () => {
    const css = ':root{--text-xs--line-height:calc(1 / .75);--text-primary:#111827}'
    expect(run(css)).toBe(css)
  })

  it('leaves the size of the root, which is what rem means', () => {
    for (const css of [
      'html{font-size:16px}',
      ':root{font-size:16px}',
      'html,:host{font-size:16px}',
    ]) {
      expect(run(css)).toBe(css)
    }
  })

  it('leaves a size relative to the parent, whose own is already multiplied', () => {
    for (const css of ['.a{font-size:.875em}', '.a{font-size:80%}', '.a{font-size:inherit}']) {
      expect(run(css)).toBe(css)
    }
  })

  it('leaves a size that reads a variable, already multiplied where it is set', () => {
    const css = '.text-xs{font-size:var(--text-xs)}'
    expect(run(css)).toBe(css)
  })

  it('multiplies inside media and container queries', () => {
    expect(run('@container (width < 10em){.a{font-size:10px}}')).toBe(
      '@container (width < 10em){.a{font-size:calc(10px * var(--text-zoom, 1))}}'
    )
  })

  it('keeps !important', () => {
    expect(run('.a{font-size:10px!important}')).toBe(
      '.a{font-size:calc(10px * var(--text-zoom, 1))!important}'
    )
  })
})
