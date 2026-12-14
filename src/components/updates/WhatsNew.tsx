import { useRef, useState } from 'react'
import { CheckCircleIcon, XIcon } from '../ui'
import { giveFocusBack } from '../../lib/quietFocus'

/**
 * What changed, said once, on the first launch after an update (#194).
 *
 * The same card as the update notice and in the same place, under the header, because
 * there is one way this app tells somebody something. It tells itself apart by its icon, a
 * green tick for something that has already happened, where the update card has the grey
 * arrows of something on offer. It asks nothing: a sentence and a cross.
 *
 * Two drawings, chosen by width:
 *  - 'full', on a wide screen: "Daylo is now 1.6.3." and the note after it, one line.
 *  - 'line', on a phone: "Daylo is now 1.6.3." and "What's new", which puts the note in the
 *    same card when it is pressed. A 200-character note in full took six lines there and
 *    pushed the calendar's last row off the screen, which is why the update card left
 *    that place on phones.
 */
interface WhatsNewProps {
  version: string
  note: string
  drawing: 'full' | 'line'
  onClose: () => void
}

export function WhatsNew({ version, note, drawing, onClose }: WhatsNewProps) {
  const [unfolded, setUnfolded] = useState(false)
  const said = useRef<HTMLSpanElement>(null)
  const open = drawing === 'full' || unfolded

  const unfold = () => {
    setUnfolded(true)
    // The button that was pressed is gone, and the note is what was asked for: the focus
    // goes to it, so it is read out, without a ring unless the keyboard was in charge.
    setTimeout(() => {
      if (said.current !== null) giveFocusBack(said.current)
    }, 0)
  }

  return (
    <section
      aria-labelledby="whats-new-text"
      data-testid="whats-new"
      className="mb-4 sm:mb-6 rounded-xl border border-gray-200 bg-white px-4 py-3 sm:px-5 sm:py-4"
    >
      <div className="flex min-h-7 items-start gap-3">
        <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm text-gray-600">
          <span id="whats-new-text" className="font-medium text-gray-900">
            Daylo is now {version}.
          </span>{' '}
          {open ? (
            <span
              ref={said}
              tabIndex={-1}
              className="focus:outline-none"
              data-testid="whats-new-note"
            >
              {note}
            </span>
          ) : (
            <button
              type="button"
              onClick={unfold}
              aria-expanded="false"
              className="rounded font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              data-testid="whats-new-more"
            >
              What&apos;s new
            </button>
          )}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-m-2 flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          data-testid="whats-new-close"
        >
          <XIcon className="h-5 w-5" />
        </button>
      </div>
    </section>
  )
}
