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
 * A session is not the life of the process: Daylo stays open for days on a desktop and
 * waits in the background on Android. It ends when the day changes (startNewDay) or when
 * somebody comes back after more than half an hour away (lib/today.ts, AWAY_ENDS_SESSION).
 * A notice still on screen when one ends keeps the next one too. A new session also
 * forgets the ticks of the last one, so the reminder offer waits for the next tick.
 *
 * The card that says a write failed is read from its own store; the rest take the session
 * in the calendar store (`claimOffer`), which is not persisted, and the card that says what
 * changed is also read directly in the render it is decided in.
 */
export type Notice = 'whats-new' | 'save' | 'update' | 'rating' | 'reminder'

/**
 * Whether `kind` may put itself, given the notice this session has had so far, or null.
 * The one that has the session may come back, as the update sheet does for a newer
 * version found later; every other one waits for the next session.
 */
export function mayPutItself(had: Notice | null, kind: Notice): boolean {
  return had === null || had === kind
}
