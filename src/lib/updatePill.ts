/**
 * How long a newer version is said in the header (#325): a pill beside the run, for the
 * first three visits after that version is found, and then only the dot on the corner
 * and Settings. A visit is what lib/notices.ts calls a session: a launch, a new day, or
 * coming back after more than half an hour away. The pill is not one of those notices,
 * though: it puts nothing in front of anybody, so it takes no visit and holds nothing back.
 *
 * Counted per version: a newer one starts again at the first visit. The version and the
 * count are kept on disk, so reopening Daylo is the next visit and not the first one again.
 * Which visit was counted last is not: a launch is a new visit by definition.
 */
export const UPDATE_PILL_VISITS = 3

/** What the count is read from: the store's fields of the same names. */
export interface PillVisits {
  /** The version being counted, or null before any. Persisted. */
  updateNoticeSeenFor: string | null
  /** The visits that version has been said in. Persisted. */
  updateNoticeVisits: number
  /** The visit of this launch the count last went up in, or null. Not persisted. */
  _updateNoticeCountedIn: number | null
  /** This launch's visit, counted from 0. Not persisted. */
  _visit: number
}

/**
 * Whether the pill for `version` may be in the header in this visit: a version not counted
 * yet, or a visit already counted (it stays for the rest of the visit it came in), or fewer
 * than three visits so far.
 */
export function updatePillDue(version: string, state: PillVisits): boolean {
  return (
    state.updateNoticeSeenFor !== version ||
    state._updateNoticeCountedIn === state._visit ||
    state.updateNoticeVisits < UPDATE_PILL_VISITS
  )
}

/**
 * What to set once `version` has been taken (the APK downloaded, the downloads page
 * opened): seen, as if its three visits were over, so the pill does not come back for it.
 */
export function spendVisits(version: string): Partial<PillVisits> {
  return {
    updateNoticeSeenFor: version,
    updateNoticeVisits: UPDATE_PILL_VISITS,
    _updateNoticeCountedIn: null,
  }
}

/** What to set when the pill for `version` is in the header in this visit; {} for nothing. */
export function countVisit(version: string, state: PillVisits): Partial<PillVisits> {
  if (state.updateNoticeSeenFor !== version) {
    return {
      updateNoticeSeenFor: version,
      updateNoticeVisits: 1,
      _updateNoticeCountedIn: state._visit,
    }
  }
  if (
    state._updateNoticeCountedIn === state._visit ||
    state.updateNoticeVisits >= UPDATE_PILL_VISITS
  ) {
    return {}
  }
  return { updateNoticeVisits: state.updateNoticeVisits + 1, _updateNoticeCountedIn: state._visit }
}
