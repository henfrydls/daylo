import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { WarningIcon, XIcon } from '../ui'
import { COULD_NOT_SAVE } from '../../store'
import { useSaveNotice } from '../../store/saveNotice'
import { giveFocusBack } from '../../lib/quietFocus'

/**
 * What Daylo says when the disk refuses a write (#225), in the card the update notice uses
 * and not a toast: there is one way this app tells somebody something, and this is the one
 * moment it knows it is about to lose data and can still prevent it. What was not written
 * is still in memory and Export still works, so the card carries Export itself rather than
 * pointing at Settings, two steps away.
 *
 * It stays until it is closed. When it comes back, and when it goes by itself because the
 * disk works again, is the storage adapter's business (createDeferredStorage).
 *
 * Its place is above the calendar, and that place is behind whatever covers the page. The
 * likeliest moment for a write to fail is a tick, and a tick happens in the day sheet, so
 * while something covers the page the card is pinned to the top of the screen over it
 * (`pinned`), clear of the notch, and goes back to its place when nothing does. The same
 * element both times, only drawn somewhere else, so whatever has the focus in it keeps it.
 *
 * Pinned, it can be pressed but not reached with Tab: the sheet under it keeps the focus,
 * which is what a sheet is for. It is an alert, so it is read out when it comes, and Escape
 * or back closes the sheet and puts the card in its place, where Tab reaches it.
 *
 * It is pinned the same way when its place is out of view: on a phone the Year view is
 * long, and being scrolled down is the normal case. See SaveNoticePlace.
 */
interface SaveNoticeProps {
  onExport: () => void
  /** Something covers the page, and the card is drawn over it at the top of the screen. */
  pinned?: boolean
  /**
   * Where the focus goes when the card is closed with the focus in it, which would
   * otherwise fall to the top of the page. Left out while something covers the page: the
   * sheet underneath already takes the next Tab into itself.
   */
  focusAfter?: () => HTMLElement | null
}

export function SaveNotice({ onExport, pinned = false, focusAfter }: SaveNoticeProps) {
  const close = useSaveNotice((s) => s.close)
  const ref = useRef<HTMLElement>(null)
  const dismiss = () => {
    const hadFocus = ref.current?.contains(document.activeElement) ?? false
    const next = hadFocus ? (focusAfter?.() ?? null) : null
    close()
    if (next !== null) giveFocusBack(next)
  }

  return (
    <section
      ref={ref}
      role="alert"
      aria-labelledby="save-notice-text"
      data-testid="save-notice"
      data-pinned={pinned}
      // Pinned: above every surface (the dialogs are z-50), and as wide as the update card
      // on a phone. Narrower and centred from 640px, where Settings is a 25rem panel on the
      // right: at 28rem the card never reaches its close button, and from 1248px wide not
      // the panel at all. On a phone Settings fills the screen and the card covers its top
      // bar until it is closed; Escape and back still close Settings under it.
      className={`rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 sm:px-5 sm:py-4 ${
        pinned
          ? 'fixed inset-x-3 top-[calc(0.75rem+var(--inset-top))] z-[60] mx-auto max-w-md shadow-lg'
          : ''
      }`}
    >
      <div className="flex min-h-7 items-start gap-3">
        {/* It sits where the update card sits and has the same shape, so it tells itself
            apart from that card by the shape of its icon and by its colour: a warning
            triangle on amber, not a white card. */}
        <WarningIcon className="h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm text-gray-600">
          <span id="save-notice-text" className="font-medium text-gray-900">
            {COULD_NOT_SAVE}
          </span>{' '}
          <button
            onClick={onExport}
            className="rounded font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            data-testid="save-notice-export"
          >
            Export
          </button>
        </p>
        <button
          onClick={dismiss}
          aria-label="Dismiss"
          className="-m-2 flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg p-2 text-gray-500 hover:bg-amber-100 hover:text-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          data-testid="save-notice-dismiss"
        >
          <XIcon className="h-5 w-5" />
        </button>
      </div>
    </section>
  )
}

interface SaveNoticePlaceProps {
  /** The card is up. */
  up: boolean
  /** Something covers the page: a sheet, a panel, Settings or a dialog. */
  covered: boolean
  /** The sticky header, whose height is the part of the screen the page scrolls under. */
  header: RefObject<HTMLElement | null>
  onExport: () => void
  focusAfter: () => HTMLElement | null
}

/**
 * The card's place above the calendar, which stays in the page whether the card is in it
 * or pinned to the top of the screen. Pinned while something covers the page, or while this
 * place is out of view (scrolled under the header or above the screen); back in it when
 * neither is true.
 *
 * What is watched is this place and not the card: pinned, the card leaves the flow, and
 * watching it would flip it back and forth. While the card is pinned the place keeps the
 * height the card had in it, so the calendar does not move up under the finger, and the
 * card comes back into a gap that is already there.
 *
 * And when the place changes height above what is on screen (the card arriving while the
 * page is scrolled down, or closed while it is pinned for that), the page is scrolled by
 * the same amount before it is painted, so what is under the finger stays where it was.
 * WebKit does not anchor the scroll by itself.
 */
export function SaveNoticePlace({
  up,
  covered,
  header,
  onExport,
  focusAfter,
}: SaveNoticePlaceProps) {
  const place = useRef<HTMLDivElement>(null)
  const [away, setAway] = useState(false)
  const pinned = up && (covered || away)

  // Watched only while the card is up, from under the header down: a place scrolled under
  // the sticky header is as out of view as one above the screen.
  useEffect(() => {
    const node = place.current
    if (!up || node === null || typeof IntersectionObserver === 'undefined') return
    const top = header.current?.getBoundingClientRect().height ?? 0
    const watch = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1]
        if (last !== undefined) setAway(!last.isIntersecting)
      },
      { rootMargin: `-${Math.round(top)}px 0px 0px 0px` }
    )
    watch.observe(node)
    return () => {
      watch.disconnect()
      setAway(false)
    }
  }, [up, header])

  // The height the place keeps while the card is pinned, padding included: measured
  // whenever the card is in its place, and from the pinned card itself when it has never
  // been in it (it came up over a sheet), which on a phone is the same width. Set on the
  // node and not through state, before the paint, so no frame has the wrong height.
  const held = useRef<number | null>(null)
  // And the page's own scroll anchoring, for this one place: WebKit does not anchor the
  // scroll by itself.
  const last = useRef(0)
  useLayoutEffect(() => {
    const node = place.current
    if (node === null) return
    if (!up) {
      held.current = null
      node.style.height = ''
    } else if (!pinned) {
      node.style.height = ''
      held.current = node.offsetHeight
    } else {
      if (held.current === null) {
        const card = node.querySelector<HTMLElement>('[data-testid="save-notice"]')
        const padding = parseFloat(getComputedStyle(node).paddingBottom) || 0
        if (card !== null) held.current = card.offsetHeight + padding
      }
      node.style.height = held.current === null ? '' : `${held.current}px`
    }

    const now = node.offsetHeight
    const delta = now - last.current
    last.current = now
    if (delta === 0 || window.scrollY === 0) return
    const under = header.current?.getBoundingClientRect().bottom ?? 0
    if (node.getBoundingClientRect().top < under) window.scrollBy(0, delta)
  })

  return (
    <div ref={place} data-testid="save-notice-place" className={up ? 'pb-4 sm:pb-6' : undefined}>
      {up ? (
        <SaveNotice
          onExport={onExport}
          pinned={pinned}
          focusAfter={covered ? undefined : focusAfter}
        />
      ) : null}
    </div>
  )
}
