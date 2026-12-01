import { useEffect, type RefObject } from 'react'
import { nextTabbable } from '../lib/tabbable'
import { focusOnOpen } from '../lib/quietFocus'

/**
 * Puts the focus inside a dialog as it opens: on what `pick` names, or on its first control.
 *
 * `shown` is whether the dialog is on the page, and not only whether it is open: a dialog
 * opened again after closing is put on the page a render after it opens, and its first
 * control was looked for before it was there. That is why the delete confirmation never
 * focused Cancel in the app, while its test, which mounted it already open, said it did.
 *
 * Left alone when the focus is already inside (a field with its own autoFocus). With the
 * ring when a key opened it and without one when a pointer did (see focusOnOpen).
 */
export function useFirstFocus(
  containerRef: RefObject<HTMLElement | null>,
  shown: boolean,
  pick?: (container: HTMLElement) => HTMLElement | null
): void {
  useEffect(() => {
    if (!shown) return
    // A turn later, as the trap's own first focus: the dialog's content is on the page, and
    // the handler that opened it has finished.
    const first = setTimeout(() => {
      const container = containerRef.current
      if (container === null || container.contains(document.activeElement)) return
      const target = pick?.(container) ?? nextTabbable(container, null, false)
      if (target) focusOnOpen(target)
    }, 0)
    return () => clearTimeout(first)
    // `pick` is read when the dialog opens, not followed afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, containerRef])
}
