import { useCallback, useEffect, useState } from 'react'
import { useCalendarStore } from '../store'
import { useSaveNotice } from '../store/saveNotice'
import { isNewer } from '../lib/updater'
import { justUpdated, RELEASE_IS_QUIET, RELEASE_NOTE, THIS_VERSION } from '../lib/whatsNew'

/**
 * The card that says what changed, on the first launch after an update (#194).
 *
 * Decided once, when the stored state has been read, and then kept for the session: the
 * version is written down as having run the moment the answer is known, so reading the
 * store on every render would take the card away on the frame after it appeared. The same
 * reason the update card's is read once (see useUpdates).
 *
 * Spent by being shown, like the update card: the next launch does not say it again,
 * closed or not.
 */
export interface WhatsNew {
  /** The card is on screen. */
  up: boolean
  /** It came up in this session, closed or not. Everything else that puts itself waits. */
  shown: boolean
  version: string
  note: string
  close: () => void
}

export function useWhatsNew(): WhatsNew {
  const hasHydrated = useCalendarStore((s) => s._hasHydrated)
  const markVersionRan = useCalendarStore((s) => s.markVersionRan)
  const [state, setState] = useState<'unknown' | 'up' | 'closed' | 'nothing'>('unknown')

  if (hasHydrated && state === 'unknown') {
    const { _checkinStart, lastVersionRan, activities } = useCalendarStore.getState()
    const due =
      RELEASE_NOTE !== '' &&
      !RELEASE_IS_QUIET &&
      // Not before the first habit exists: the first day has its own door in the calendar.
      activities.length > 0 &&
      // Not after a write has failed: the card that says so outranks everything that
      // puts itself, and closing it never brings another one up behind it.
      !useSaveNotice.getState().shown &&
      justUpdated(_checkinStart, lastVersionRan, THIS_VERSION)
    setState(due ? 'up' : 'nothing')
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

  const close = useCallback(() => setState('closed'), [])

  return {
    up: state === 'up',
    shown: state === 'up' || state === 'closed',
    version: THIS_VERSION,
    note: RELEASE_NOTE,
    close,
  }
}
