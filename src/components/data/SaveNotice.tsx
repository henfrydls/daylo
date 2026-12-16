import { useEffect, useRef, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { WarningIcon, XIcon } from '../ui'
import { COULD_NOT_SAVE } from '../../store'
import { useSaveNotice } from '../../store/saveNotice'
import { giveFocusBack } from '../../lib/quietFocus'
import { onScreen, reachable } from '../../lib/onScreen'
import { nextTabbable } from '../../lib/tabbable'
import { frontTrap } from '../../hooks/useFocusTrap'

/**
 * What Daylo says when the disk refuses a write (#225): a card of its own, in amber and in a
 * portal at the top of the screen, and not a toast. This is the one moment the app knows it
 * is about to lose data and can still prevent it. What was not written
 * is still in memory and Export still works, so the card carries Export itself rather than
 * pointing at Settings, two steps away.
 *
 * It stays until it is closed. When it comes back, and when it goes by itself because the
 * disk works again, is the storage adapter's business (createDeferredStorage).
 *
 * Always pinned to the top of the screen, over everything, at any scroll: the likeliest
 * moment for a write to fail is a tick in the day sheet, and on a phone the Year view is
 * long and usually scrolled. It never takes space in the page, so nothing moves under the
 * finger when it comes or goes. It covers the top of whatever is there, the header or the
 * top of Settings, until it is closed: it is an emergency, and its cross is right there.
 *
 * Drawn through a portal at the end of the body, outside the page and outside every dialog,
 * so that a sheet that hides the page from a screen reader does not hide this alert with it.
 */
interface SaveNoticeProps {
  onExport: () => void
}

/** The view's title, where the focus goes when where it was is gone. */
const TITLE = '[data-testid="month-title-button"], [data-testid="year-title"]'

/**
 * Whether somebody can see this element now: on the page and drawn, and between the bottom
 * of the sticky header and the bottom of the window. Giving the focus to something out of
 * view would scroll the page to it, or leave it where nobody sees it.
 */
function inView(node: Element | null): node is HTMLElement {
  if (!(node instanceof HTMLElement) || node === document.body || !reachable(node)) return false
  const box = node.getBoundingClientRect()
  // App's own header, which the page scrolls under; not whichever <header> comes first.
  const under =
    document.querySelector('[data-testid="app-bar"]')?.getBoundingClientRect().bottom ?? 0
  return box.bottom > under && box.top < window.innerHeight
}

export function SaveNotice({ onExport }: SaveNoticeProps) {
  const close = useSaveNotice((s) => s.close)
  const ref = useRef<HTMLElement>(null)

  // Where the focus was before the card took it: the last element outside the card that
  // had it, from the moment the card came up.
  const before = useRef<Element | null>(null)
  useEffect(() => {
    before.current = document.activeElement
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target
      if (target instanceof Element && !ref.current?.contains(target)) before.current = target
    }
    document.addEventListener('focusin', onFocusIn)
    return () => document.removeEventListener('focusin', onFocusIn)
  }, [])

  // Where the focus goes when the card goes, or null to leave it where it is. Only when the
  // focus was in the card, or a key pressed one of its buttons: a press that never gave the
  // card the focus leaves it alone. Then back to where it was, if that is on screen; else
  // the view's title, if that is. With a sheet, Settings or a dialog open, the page behind
  // is out of reach, so the same two questions are asked of the trap in front only: where
  // it was, if that is inside it, else the first thing in it; else it stays where it is.
  const whereTheFocusGoes = (event: MouseEvent<HTMLButtonElement>): HTMLElement | null => {
    const hadFocus = ref.current?.contains(document.activeElement) ?? false
    // A click with no pointer behind it is Enter or Space on the button.
    const byKey = event.detail === 0
    if (!hadFocus && !byKey) return null
    const back = before.current
    const front = frontTrap()
    if (front !== null) {
      if (inView(back) && front.contains(back)) return back
      const first = nextTabbable(front, null, false)
      return first !== null && reachable(first) ? first : null
    }
    if (inView(back)) return back
    const title = onScreen(TITLE)
    return inView(title) ? title : null
  }

  const leave = (event: MouseEvent<HTMLButtonElement>) => {
    const next = whereTheFocusGoes(event)
    // First, so that whatever opens next (Export's dialog) takes it from there and gives it
    // back there when it closes, and not to a button that is no longer on the page.
    if (next !== null) giveFocusBack(next)
    close()
  }

  const dismiss = (event: MouseEvent<HTMLButtonElement>) => leave(event)

  // Export has done the card's job, so the card goes with it: on a short phone it would
  // otherwise cover the header and the dialog's own close. It goes as the cross takes it,
  // so a later failure brings it back on the same rules.
  const exportNow = (event: MouseEvent<HTMLButtonElement>) => {
    leave(event)
    onExport()
  }

  return createPortal(
    // The layer lets presses through around the card, so the header under it still works.
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] px-3 pt-[calc(0.5rem+var(--inset-top))] sm:px-4 sm:pt-[calc(0.75rem+var(--inset-top))]">
      <section
        ref={ref}
        role="alert"
        aria-labelledby="save-notice-text"
        data-testid="save-notice"
        // The page's side gutters, and no wider than 28rem, centred. At 28rem it never
        // reaches the close button of Settings, a 25rem panel on the right from 640px.
        // Above the dialogs, which are z-50.
        //
        // Below lg the Activities button is in the bar (#209), and the card keeps clear of
        // it (#323). On a phone it is two lines, over the row with the title, and ends
        // above the row with Year, Month and Activities. From 640px the bar is one row with
        // the button towards the right, so there the card is at the left and 20rem wide.
        className="pointer-events-auto mx-auto max-w-md rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 shadow-lg sm:px-5 sm:py-4 sm:max-lg:mx-0 sm:max-lg:max-w-xs"
      >
        <div className="flex min-h-7 items-start gap-2 sm:gap-3">
          {/* It looks like the update card, so it tells itself apart by the shape of its
              icon and by its colour: a warning triangle on amber, not a white card. */}
          <WarningIcon className="h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <p className="min-w-0 flex-1 text-sm text-gray-600">
            <span id="save-notice-text" className="font-medium text-gray-900">
              {COULD_NOT_SAVE}
            </span>{' '}
            <button
              onClick={exportNow}
              className="rounded font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              data-testid="save-notice-export"
            >
              Export a backup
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
    </div>,
    document.body
  )
}
