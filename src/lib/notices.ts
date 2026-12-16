/**
 * The things Daylo puts in front of somebody without being asked, and the one rule they
 * share (#326): at most one of them in a session, and never one over something else that
 * is open. Closing one never brings up another behind it.
 *
 *   'whats-new'  the card that says what changed, on the first launch after an update
 *   'save'       the card that says a write failed, which outranks everything
 *   'update'     the update card above the calendar, or the loose APK's update sheet
 *   'rating'     the question with stars. Opened from "Send feedback" it is asked for,
 *                so it is never held back; but once it has been up, either way, nothing
 *                that puts itself follows it in that session.
 *   'reminder'   the offer of a daily reminder
 *
 * The first two are decided by their own stores and read from there; the rest take the
 * session in the calendar store (`claimOffer`), which is not persisted.
 */
export type Notice = 'whats-new' | 'save' | 'update' | 'rating' | 'reminder'

/**
 * Whether `kind` may put itself, given the notice this session has had so far, or null.
 * The one that has the session may come back, as the update sheet does for a newer
 * version found later; every other one waits for the next launch.
 */
export function mayPutItself(had: Notice | null, kind: Notice): boolean {
  return had === null || had === kind
}
