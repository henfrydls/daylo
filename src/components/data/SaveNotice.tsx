import { useRef } from 'react'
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
 */
interface SaveNoticeProps {
  onExport: () => void
  /** Something covers the page, and the card is drawn over it at the top of the screen. */
  pinned?: boolean
  /**
   * Where the focus goes when the card is closed with the focus in it, which would
   * otherwise fall to the top of the page. Not while pinned: the sheet underneath already
   * takes the next Tab into itself.
   */
  focusAfter?: () => HTMLElement | null
}

export function SaveNotice({ onExport, pinned = false, focusAfter }: SaveNoticeProps) {
  const close = useSaveNotice((s) => s.close)
  const ref = useRef<HTMLElement>(null)
  const dismiss = () => {
    const hadFocus = ref.current?.contains(document.activeElement) ?? false
    const next = hadFocus && !pinned ? (focusAfter?.() ?? null) : null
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
          : 'mb-4 sm:mb-6'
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
