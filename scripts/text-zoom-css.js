/**
 * The phone's text size, applied by the page and not by the WebView.
 *
 * Android's WebView applies the system's text size as a text zoom, which enlarges every
 * computed font size and leaves em at the size before it: on WebView 113 and 124, with text
 * at 200%, text computed to 32px where 16px was declared, and a box 1em wide measured 16px.
 * A container query in em was read at the old size too. So whatever was sized in em to make
 * room for large text (the day's circle, the month's title, the statistics) did not move.
 *
 * MainActivity therefore sets the WebView's text zoom to 100% when the page asks
 * (src/lib/textSize.ts), and the page multiplies its own font sizes by `--text-zoom`, which
 * it sets on the root. Each size is multiplied where it is declared, once: a size in px,
 * rem or pt, and the theme's text sizes (`--text-sm` and the rest), which `text-sm` and the
 * others read. One relative to its parent (em, %) is left alone, since the parent's already
 * is, and so is one that reads a variable, which is multiplied where the variable is set.
 * The root's size stays, because it is what rem means: every box in Tailwind 4 is in rem,
 * and the boxes are not meant to grow with the text, as they do not on the phone. The body
 * has a size of its own in index.css, so what has none inherits a multiplied one.
 *
 * Everywhere but Android `--text-zoom` is not set and the fallback of 1 changes nothing.
 */
const ABSOLUTE = /^-?(\d+\.?\d*|\.\d+)(px|rem|pt)$/
const THEME_SIZE = /^--text-[a-z0-9]+$/
const ROOT = /(^|,)\s*(html|:root)\s*(,|$)/

export function textZoom() {
  return {
    postcssPlugin: 'daylo-text-zoom',
    Declaration(decl) {
      const value = decl.value.trim()
      if (!ABSOLUTE.test(value)) return
      if (decl.prop === 'font-size') {
        const selector = decl.parent?.selector ?? ''
        if (ROOT.test(selector)) return
      } else if (!THEME_SIZE.test(decl.prop)) {
        return
      }
      decl.value = `calc(${value} * var(--text-zoom, 1))`
    },
  }
}
textZoom.postcss = true
