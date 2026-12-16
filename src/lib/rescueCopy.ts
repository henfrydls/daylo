import { STORAGE_KEY, PERSIST_VERSION, flushPendingWrite } from '../store'
import { useRescueStore } from '../store/rescue'
import { reopen } from './reopen'
import { disableReminder } from './reminders'
import { THIS_VERSION } from './whatsNew'

/**
 * The copy of last resort, and the one way out after it.
 *
 * Shared by the two screens that come up when something has gone wrong: the one for data
 * that will not open (CouldNotOpen) and the one for anything that broke while drawing
 * (ErrorBoundary). Both hand back the stored text exactly as it is on the disk, never
 * anything parsed, because in both cases the reading may be the thing that failed.
 */

/** How long starting again waits for the old reminder to be cancelled before it opens anyway. */
const CANCEL_WAIT_MS = 3000

/**
 * What to say after a save, or null when the person closed the save window.
 *
 * `certain` is true only when Daylo wrote the file itself, through the save window, and
 * knows where it went. A browser download, which is also the Android path when there is no
 * save window, answers "saved" the moment it starts, whether or not a file ever arrives.
 */
export type CopyOutcome = { good: boolean; text: string; certain: boolean } | null

/**
 * What is stored, read in the one way that cannot throw. Null when nothing is stored or
 * the storage refuses: this is called from screens for a failure and may not add another.
 */
export function readStoredAsIs(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

/**
 * What is stored, with what the store is still holding back written first.
 *
 * For the copy taken when something broke while Daylo was drawing: the store waits up to a
 * second before it writes, so a day ticked just before is in memory and not yet on the
 * disk. When writing it fails, or throws, the disk is read as it is: a copy without the
 * last tick is still a copy.
 */
export function readStoredNow(): string | null {
  try {
    flushPendingWrite()
  } catch {
    // Read what is there.
  }
  return readStoredAsIs()
}

/**
 * Save `raw` where the person chooses, under a name with today's date in it.
 *
 * Never throws: both callers are the last screen left, and an error out of here would
 * leave somebody with less than they had.
 */
export async function saveCopy(raw: string, prefix: string): Promise<CopyOutcome> {
  try {
    const today = new Date()
    const name = `${prefix}-${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}.json`
    // Loaded when the button is pressed, not when the app starts. fileSave pulls in
    // dataExport, which is six hundred lines, and a static import here put all of it in
    // the chunk every launch pays for: these screens exist for failures almost nobody
    // will ever meet. The screens themselves stay static, because they have to draw even
    // when nothing else works. Only the saving waits, and by then somebody has pressed a
    // button and the chunk is on the same disk the app was loaded from.
    const { saveTextFile, formatSavedMessage } = await import('./fileSave')
    const result = await saveTextFile(raw, name, 'application/json')

    if (!result.saved) return null
    // Only as much as Daylo knows. A download is the browser's to finish or to drop, and
    // nothing comes back to say which; the save window says where it put the file.
    let text: string
    if (!result.viaDialog) text = `Your browser was asked to save a copy as ${name}.`
    else if (result.path) text = formatSavedMessage(result.path, name)
    else text = `A copy was saved as ${name}.`
    return { good: true, text, certain: result.viaDialog && Boolean(result.path) }
  } catch (error) {
    return {
      good: false,
      text: error instanceof Error ? error.message : 'The copy could not be made.',
      certain: false,
    }
  }
}

/**
 * What to leave on the disk in place of what would not open, or null for nothing at all.
 *
 * Never nothing: nothing at all is a new installation, which turns the check-in on (#221)
 * and puts every other preference back to its default. Each preference is judged on its
 * own instead, and kept only when what was stored says it plainly.
 *
 * - The check-in stays on, under the same id, only when it was on with an id: a new id
 *   would count the copy twice. Otherwise it is off and decided, which the store opens as
 *   a choice already made; on without an id cannot go on as the same copy.
 * - The update check, on until somebody turns it off, is kept off when it plainly was.
 * - The reminder is kept at its time when it was plainly on (see reminderPlainlyOn).
 *
 * Read only as far as JSON.parse can: bytes that do not parse are not read further, and
 * not knowing is off. The version this build is goes in too, so the launch after is not
 * taken for an update and does not say what changed.
 */
export function whatToLeave(raw: string): string {
  let stored: Record<string, unknown> = {}
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value === 'object' && value !== null) {
      const top = value as Record<string, unknown>
      stored =
        typeof top.state === 'object' && top.state !== null
          ? (top.state as Record<string, unknown>)
          : top
    }
  } catch {
    // Not read, so not known: off.
  }

  const id = typeof stored.checkinId === 'string' ? stored.checkinId : null
  const on = stored.checkinEnabled === true && id !== null

  const state: Record<string, unknown> = {
    checkinEnabled: on,
    checkinId: on ? id : null,
    lastVersionRan: THIS_VERSION,
  }
  if (stored.updatesEnabled === false) state.updatesEnabled = false
  if (reminderPlainlyOn(stored)) {
    state.reminderEnabled = true
    state.reminderHour = stored.reminderHour
    state.reminderMinute = stored.reminderMinute
  }
  return JSON.stringify({ state, version: PERSIST_VERSION })
}

/**
 * On, at a time the phone can be given: the same ranges the store checks before it opens
 * anything. Anything less is not knowing, and the alarm is cancelled instead.
 */
function reminderPlainlyOn(stored: Record<string, unknown>): boolean {
  const within = (value: unknown, highest: number) =>
    Number.isInteger(value) && (value as number) >= 0 && (value as number) <= highest
  return (
    stored.reminderEnabled === true &&
    within(stored.reminderHour, 23) &&
    within(stored.reminderMinute, 59)
  )
}

/**
 * Put away the data Daylo could not open and open Daylo again, empty.
 *
 * The only place in Daylo that deletes on purpose, so it asks for itself rather than trust
 * that the button was only drawn at the right moment. It refuses, and returns false,
 * unless all of these hold:
 *
 * - the data failed to open, and what failed is what somebody saved a copy of;
 * - what is on the disk now is still exactly those bytes;
 * - what replaced it is really there, so the next launch does not find the old value and
 *   come back here.
 *
 * Resolves once the old reminder is dealt with and Daylo is opening again. A press while
 * an earlier one is under way resolves true at once and does nothing: it is that earlier
 * press that is opening Daylo.
 *
 * Only the one key changes. Nothing else on this device is this button's to take.
 */
export async function startAgain(): Promise<boolean> {
  const { failure, copied, startingAgain } = useRescueStore.getState()
  // Already under way: Daylo is opening again, and this press has nothing left to do.
  if (startingAgain) return true
  if (failure === null) return false
  if (copied === null || copied !== failure.raw) return false
  if (readStoredAsIs() !== copied) return false

  // Marked before the write and in the same turn as the checks above, so a second press
  // that arrives while the first is still cancelling the reminder finds it.
  useRescueStore.setState({ startingAgain: true })
  const leave = whatToLeave(copied)
  try {
    localStorage.setItem(STORAGE_KEY, leave)
    if (localStorage.getItem(STORAGE_KEY) !== leave) throw new Error('the write did not take')
  } catch {
    useRescueStore.setState({ startingAgain: false })
    return false
  }

  // The alarm is the phone's and outlives the data: the plugin puts it back after a
  // restart. Unless what was left keeps the reminder on, which the app then picks up again,
  // it is cancelled here, or it would ring every evening under a switch that says off.
  //
  // A cancel that fails does not stop this. The copy is safe and the data already
  // replaced, and leaving somebody on this screen helps nobody: Daylo opens, and turning the
  // reminder on and off in Settings takes the alarm down by hand.
  const reminderKept = JSON.parse(leave).state.reminderEnabled === true
  //
  // Nor does a cancel that never answers: on Android it waits its turn behind whatever the
  // reminder plugin is doing, and the plugin may not reply at all. Past three seconds Daylo
  // opens anyway, said the same way as a cancel that failed.
  if (!reminderKept) {
    let wait: ReturnType<typeof setTimeout> | undefined
    try {
      const answered = await Promise.race([
        disableReminder().then(() => true),
        new Promise<false>((done) => {
          wait = setTimeout(() => done(false), CANCEL_WAIT_MS)
        }),
      ])
      if (!answered) {
        console.error(
          `[Daylo] the old reminder could not be cancelled: no answer in ${CANCEL_WAIT_MS} ms`
        )
      }
    } catch (error) {
      console.error('[Daylo] the old reminder could not be cancelled', error)
    } finally {
      clearTimeout(wait)
    }
  }

  // The rescue store keeps its failure until the page goes, and with it up the calendar
  // store writes nothing: no write still waiting can put the old state back in between.
  reopen()
  return true
}
