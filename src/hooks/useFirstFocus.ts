import { useEffect, type RefObject } from 'react'
import { nextTabbable } from '../lib/tabbable'
import { focusOnOpen } from '../lib/quietFocus'

/**
 * Puts the focus inside a dialog as it opens, on its first control or on the dialog itself.
 *
 * `shown` is whether the dialog is on the page, and not only whether it is open: a dialog
 * opened again after closing is put on the page a render after it opens, and its first
 * control was looked for before it was there. That is why the delete confirmation never
 * focused Cancel in the app, while its test, which mounted it already open, said it did.
 *
 * Left alone when the focus is already inside (a field with its own autoFocus). With the
 * ring when a key opened it and without one when a pointer did (see focusOnOpen).
 *
 * `on: 'itself'` puts it on the container instead, which has to be focusable (tabIndex -1)
 * and is named by its title: a reader hears what opened, and an Enter pressed a moment
 * after the one that opened it presses nothing. Never through focusOnOpen, because the
 * ring is for a control and the container is not one; the first Tab goes to its first
 * control, with the ring the trap gives every Tab.
 */
export function useFirstFocus(
  containerRef: RefObject<HTMLElement | null>,
  shown: boolean,
  on: 'first-control' | 'itself' = 'first-control'
): void {
  useEffect(() => {
    if (!shown) return
    // A turn later, as the trap's own first focus: the dialog's content is on the page, and
    // the handler that opened it has finished.
    const first = setTimeout(() => {
      const container = containerRef.current
      if (container === null || container.contains(document.activeElement)) return
      if (on === 'itself') {
        container.focus({ preventScroll: true })
        return
      }
      const target = nextTabbable(container, null, false)
      if (target) focusOnOpen(target)
    }, 0)
    return () => clearTimeout(first)
  }, [shown, containerRef, on])
}
