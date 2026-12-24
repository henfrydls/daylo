/**
 * The phone's text size, applied by the page (#343).
 *
 * Android's WebView applies the system's text size as a text zoom, which enlarges the text
 * and leaves em at the size before it, so what Daylo sizes in em to make room for large
 * text stayed as it was. MainActivity exposes `DayloTextZoom`: `takeOver()` sets the
 * WebView's zoom to 100% and answers the text size, which is set here as `--text-zoom` on
 * the root, and the style sheets multiply every font size by it (scripts/text-zoom-css.js).
 * A change of text size while Daylo is open arrives as `daylo-text-zoom`, read with
 * `scale()`. Anywhere but Android there is no bridge and nothing happens.
 */
interface TextZoomBridge {
  takeOver(): number
  scale(): number
}

/** Starts following the text size. Returns the function that stops. */
export function followTextSize(win: Window): () => void {
  const bridge = (win as Window & { DayloTextZoom?: TextZoomBridge }).DayloTextZoom
  if (!bridge) return () => {}

  const style = win.document.documentElement.style
  const apply = (read: () => number) => {
    let scale: number
    try {
      scale = Number(read())
    } catch {
      return
    }
    // A size that cannot be is kept out: the last good one stays.
    if (!Number.isFinite(scale) || scale <= 0) return
    if (style.getPropertyValue('--text-zoom') !== String(scale)) {
      style.setProperty('--text-zoom', String(scale))
    }
  }

  apply(() => bridge.takeOver())
  const changed = () => apply(() => bridge.scale())
  win.addEventListener('daylo-text-zoom', changed)
  return () => win.removeEventListener('daylo-text-zoom', changed)
}
