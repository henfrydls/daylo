import { useCallback, useEffect, useRef, useState } from 'react'
import { useCalendarStore } from '../store'
import { useSaveNotice } from '../store/saveNotice'
import { isNewer } from '../lib/updater'
import { NEWS, NEWS_VERSION, newsOnLaunch, THIS_VERSION } from '../lib/whatsNew'
import { newsPillDue, ownNews } from '../lib/news'

/**
 * The pill that says what changed, after an update (#194, #325, and the visual what's new
 * of 1.6.6). What it keeps is in the store's `news` (lib/news.ts).
 *
 * - It starts on the first launch after an update, with or without a habit: Settings marks
 *   what is new in place even in a copy with none. A new installation has no news.
 * - It is in the header until it is pressed, for up to three visits (the store's `_visit`,
 *   the same visits as the update pill). Without an update offered, a visit counts at the
 *   first press or key while the pill is in sight: a visit that starts by itself at midnight
 *   with nobody there does not spend one.
 * - With an update offered it has the first visit only, used or not. From the next one the
 *   update pill has the header and this one is closed for good in this version, even if the
 *   offer goes away after.
 * - While an update is being taken, or the card that says a write failed is up, it is hidden:
 *   it neither counts nor closes, and comes back after.
 * - It needs a habit to be in the header, as before: the first day has its own door.
 */
export interface WhatsNew {
  /** The pill is in the header. */
  up: boolean
  /** It has been in the header in this visit: the update pill waits for the next one. */
  thisVisit: boolean
  version: string
  note: string
  /** Pressed: it leaves the header for good. */
  close: () => void
}

interface Around {
  /** A newer version is offered, and its pill would be in the header. */
  offer: boolean
  /** An update is being taken: the card above the calendar says so, and this one hides. */
  updating: boolean
  hasActivities: boolean
}

export function useWhatsNew({ offer, updating, hasActivities }: Around): WhatsNew {
  const hasHydrated = useCalendarStore((s) => s._hasHydrated)
  const visit = useCalendarStore((s) => s._visit)
  const stored = useCalendarStore((s) => s.news)
  const countedIn = useCalendarStore((s) => s._newsCountedIn)
  const markVersionRan = useCalendarStore((s) => s.markVersionRan)
  const startNews = useCalendarStore((s) => s.startNews)
  const countNewsVisit = useCalendarStore((s) => s.countNewsVisit)
  const closeNews = useCalendarStore((s) => s.closeNews)
  const saveNoticeShown = useSaveNotice((s) => s.shown)
  const decided = useRef(false)

  // Once the store is read: the news this build carries start if this launch is the first
  // after an update from before them, or close if they were told in the version this one was
  // updated from (lib/whatsNew.ts, newsOnLaunch). The version is written down either way, so
  // a new installation, or a version that ships in silence, is not told about itself on the
  // next launch. Only ever upwards: going back to 1.6.3 for a while and then to 1.6.4 again
  // must not tell 1.6.4's news twice.
  useEffect(() => {
    if (!hasHydrated || decided.current) return
    decided.current = true
    const { _checkinStart, lastVersionRan } = useCalendarStore.getState()
    const decision = newsOnLaunch({
      start: _checkinStart,
      lastVersionRan,
      thisVersion: THIS_VERSION,
      news: NEWS,
    })
    if (decision === 'start') startNews()
    if (decision === 'close') closeNews()
    if (lastVersionRan === null || isNewer(THIS_VERSION, lastVersionRan)) {
      markVersionRan(THIS_VERSION)
    }
  }, [hasHydrated, startNews, closeNews, markVersionRan])

  const own = ownNews(stored, NEWS_VERSION)
  // With an update offered, the first visit that counted was this pill's, and any later one
  // belongs to the update pill.
  const givenWay = own !== null && offer && own.visits > 0 && countedIn !== visit
  const due = own !== null && NEWS !== null && newsPillDue(own, countedIn, visit) && !givenWay
  const hidden = updating || saveNoticeShown
  const up = due && hasActivities && !hidden

  useEffect(() => {
    if (givenWay && !updating) closeNews()
  }, [givenWay, updating, closeNews])

  // A visit counts with an offer as soon as the pill is in sight; without one, at the first
  // press or key while it is.
  const counted = countedIn === visit
  useEffect(() => {
    if (!up || counted) return
    if (offer) {
      countNewsVisit()
      return
    }
    const used = () => countNewsVisit()
    window.addEventListener('pointerdown', used, { capture: true, once: true })
    window.addEventListener('keydown', used, { capture: true, once: true })
    return () => {
      window.removeEventListener('pointerdown', used, { capture: true })
      window.removeEventListener('keydown', used, { capture: true })
    }
  }, [up, counted, offer, countNewsVisit])

  // Which visit the pill was in the header in, so the update pill waits out that visit.
  const [upIn, setUpIn] = useState<number | null>(null)
  if (up && upIn !== visit) setUpIn(visit)

  const close = useCallback(() => {
    // The press is a use too: the visit counts before the pill closes.
    countNewsVisit()
    closeNews()
  }, [countNewsVisit, closeNews])

  return {
    up,
    thisVisit: upIn === visit,
    version: NEWS_VERSION,
    note: NEWS?.note ?? '',
    close,
  }
}
