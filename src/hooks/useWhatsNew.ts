import { useCallback, useEffect, useState } from 'react'
import { useCalendarStore } from '../store'
import { useSaveNotice } from '../store/saveNotice'
import { isNewer } from '../lib/updater'
import { justUpdated, RELEASE_IS_QUIET, RELEASE_NOTE, THIS_VERSION } from '../lib/whatsNew'

/**
 * The pill that says what changed, in the first visit after an update (#194, #325).
 *
 * Decided once, when the stored state has been read, and then kept: the version is written
 * down as having run the moment the answer is known, so reading the store on every render
 * would take the pill away on the frame after it appeared.
 *
 * It is in the header for that visit only (the store's `_visit`, lib/notices.ts): it goes
 * when it is opened, or when the visit ends, opened or not. The next launch does not say it
 * again either.
 */
export interface WhatsNew {
  /** The pill is in the header. */
  up: boolean
  /** It came up in this visit, opened or not: the update pill waits for the next one. */
  thisVisit: boolean
  version: string
  note: string
  /** Opened: it leaves the header. */
  close: () => void
}

type State = 'unknown' | 'nothing' | { visit: number; opened: boolean }

export function useWhatsNew(): WhatsNew {
  const hasHydrated = useCalendarStore((s) => s._hasHydrated)
  const visit = useCalendarStore((s) => s._visit)
  const markVersionRan = useCalendarStore((s) => s.markVersionRan)
  const [state, setState] = useState<State>('unknown')

  if (hasHydrated && state === 'unknown') {
    const { _checkinStart, lastVersionRan, activities } = useCalendarStore.getState()
    const due =
      RELEASE_NOTE !== '' &&
      !RELEASE_IS_QUIET &&
      // Not before the first habit exists: the first day has its own door in the calendar.
      activities.length > 0 &&
      // Not after a write has failed: the card that says so outranks everything, and
      // closing it never brings something new up behind it.
      !useSaveNotice.getState().shown &&
      justUpdated(_checkinStart, lastVersionRan, THIS_VERSION)
    setState(due ? { visit, opened: false } : 'nothing')
  }

  // Written down whatever the answer, so a new installation, or a version that ships in
  // silence, is not told about itself on the next launch either. Only ever upwards: going
  // back to 1.6.3 for a while and then to 1.6.4 again must not tell 1.6.4's news twice.
  useEffect(() => {
    if (state === 'unknown') return
    const { lastVersionRan } = useCalendarStore.getState()
    if (lastVersionRan === null || isNewer(THIS_VERSION, lastVersionRan)) {
      markVersionRan(THIS_VERSION)
    }
  }, [state, markVersionRan])

  const close = useCallback(
    () => setState((was) => (typeof was === 'object' ? { ...was, opened: true } : was)),
    []
  )

  const thisVisit = typeof state === 'object' && state.visit === visit
  return {
    up: thisVisit && !state.opened,
    thisVisit,
    version: THIS_VERSION,
    note: RELEASE_NOTE,
    close,
  }
}
