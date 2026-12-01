import { useEffect, useRef } from 'react'
import { Button, Modal } from '../ui'
import { useCalendarStore } from '../../store'
import { giveFocusBack } from '../../lib/quietFocus'

/**
 * How the loose Android APK is told a newer version is out: the app's own dialog, which on
 * a phone is a sheet from the bottom with the page dimmed behind it.
 *
 * It replaced the card above the calendar there, which pushed the month down by 70 pixels
 * and cut the current week off the bottom of the screen. It is said once per version; after
 * that the dot on the three dots and the first entry of the menu keep the offer, the way
 * the gear's dot keeps it on a desktop.
 *
 * When it may come up is App's to decide, because App is what knows what else is open.
 * This piece only says it, remembers that it did, and puts the focus somewhere useful.
 *
 * The desktop keeps its card, which also narrates the install; a phone installs nothing
 * itself, so there is nothing to narrate and the sheet can close on Download.
 */

interface UpdateSheetProps {
  isOpen: boolean
  version: string
  /** Opens the file for that version. The sheet closes after it. */
  onDownload: () => void
  /** Later, the cross, the backdrop, Escape and Android's back. Later, not no. */
  onLater: () => void
  /** Where the focus goes once it closes, when nothing had it before it came up. */
  fallbackFocus?: () => HTMLElement | null
}

const BODY_ID = 'update-sheet-text'

/**
 * How long a press on the sheet is ignored once it has come up. It arrives with the
 * calendar already on screen, when a finger may already be on its way to a day, and that
 * press must not land on Later or Download instead. Long enough for a tap already under
 * way, short enough that nobody reading the sheet has finished before it.
 */
export const UPDATE_SHEET_ARMS_AFTER = 350

export function UpdateSheet({
  isOpen,
  version,
  onDownload,
  onLater,
  fallbackFocus,
}: UpdateSheetProps) {
  const markSeen = useCalendarStore((s) => s.markUpdateNoticeSeen)
  const later = useRef<HTMLButtonElement>(null)

  // Seen because it was shown, the same memory and the same moment as the card before it:
  // the next launch does not ask again, and the next version gets its own turn.
  useEffect(() => {
    if (isOpen) markSeen(version)
  }, [isOpen, version, markSeen])

  // A press that was already on its way when the sheet came up goes nowhere: not to the
  // buttons, not to the cross and not to the veil, which would close it. Caught on the
  // document before React sees it, because React listens on the page's containers below
  // it. Keys are left alone, so Escape and Android's back close it at once.
  useEffect(() => {
    if (!isOpen) return
    const swallow = (event: Event) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('[data-testid="update-sheet"], [data-backdrop]') === null) return
      event.preventDefault()
      event.stopPropagation()
    }
    const kinds = ['pointerdown', 'mousedown', 'click'] as const
    for (const kind of kinds) document.addEventListener(kind, swallow, true)
    const armed = setTimeout(() => {
      for (const kind of kinds) document.removeEventListener(kind, swallow, true)
    }, UPDATE_SHEET_ARMS_AFTER)
    return () => {
      clearTimeout(armed)
      for (const kind of kinds) document.removeEventListener(kind, swallow, true)
    }
  }, [isOpen])

  // Nobody opened it, so nothing put the focus anywhere, and the focus left behind the veil
  // is somewhere nobody can see. It goes to the answer that changes nothing, without a ring
  // unless the keyboard was last in charge. A tick later, as the focus trap does, so the
  // sheet is on the page.
  useEffect(() => {
    if (!isOpen) return
    const timer = setTimeout(() => {
      if (later.current !== null) giveFocusBack(later.current)
    }, 0)
    return () => clearTimeout(timer)
  }, [isOpen])

  return (
    <Modal
      isOpen={isOpen}
      onClose={onLater}
      title={`Daylo ${version} is out`}
      describedBy={BODY_ID}
      fallbackFocus={fallbackFocus}
      data-testid="update-sheet"
      footer={
        <div className="flex gap-3">
          <Button
            ref={later}
            variant="secondary"
            onClick={onLater}
            className="flex-1"
            data-testid="update-sheet-later"
          >
            Later
          </Button>
          <Button onClick={onDownload} className="flex-1" data-testid="update-sheet-download">
            Download
          </Button>
        </div>
      }
    >
      {/* Without it the sheet is a title and two buttons with nothing between them, and
          what somebody wants to know before replacing an app is that nothing is lost. */}
      <p id={BODY_ID} className="text-sm text-gray-600">
        Your habits and your days stay as they are.
      </p>
    </Modal>
  )
}
