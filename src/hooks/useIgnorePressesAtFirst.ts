import { useEffect } from 'react'

/**
 * Lets the presses on a surface that has just come up go nowhere for a moment.
 *
 * A press that was already on its way when the surface appeared lands on whatever is now
 * under it: a button, a row, or the veil, which would close it. The update sheet arrives
 * while a finger may be heading for a day, and a day's sheet opens right under the pointer
 * of somebody double clicking that day (#215). For `ms` after `isOpen` turns true, a
 * pointerdown, mousedown or click inside `inside` (a selector for the surface and its veil)
 * is stopped.
 *
 * Caught on the document in the capture phase, before React sees it, because React listens
 * on the page's containers below it. Keys are left alone, so Escape and Android's back
 * close it at once. Each opening gets its own moment.
 */
export function useIgnorePressesAtFirst(isOpen: boolean, inside: string, ms: number): void {
  useEffect(() => {
    if (!isOpen) return
    const swallow = (event: Event) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest(inside) === null) return
      event.preventDefault()
      event.stopPropagation()
    }
    const kinds = ['pointerdown', 'mousedown', 'click'] as const
    for (const kind of kinds) document.addEventListener(kind, swallow, true)
    const armed = setTimeout(() => {
      for (const kind of kinds) document.removeEventListener(kind, swallow, true)
    }, ms)
    return () => {
      clearTimeout(armed)
      for (const kind of kinds) document.removeEventListener(kind, swallow, true)
    }
  }, [isOpen, inside, ms])
}
