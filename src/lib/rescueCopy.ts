import { STORAGE_KEY, PERSIST_VERSION } from '../store'
import { useRescueStore } from '../store/rescue'
import { reopen } from './reopen'
import { THIS_VERSION } from './whatsNew'

/**
 * The copy of last resort, and the one way out after it.
 *
 * Shared by the two screens that come up when something has gone wrong: the one for data
 * that will not open (CouldNotOpen) and the one for anything that broke while drawing
 * (ErrorBoundary). Both hand back the stored text exactly as it is on the disk, never
 * anything parsed, because in both cases the reading may be the thing that failed.
 */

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
    return {
      good: true,
      text: result.path ? formatSavedMessage(result.path, name) : `A copy was saved as ${name}.`,
      certain: result.viaDialog && Boolean(result.path),
    }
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
 * Nothing at all is a new installation, and a new installation turns the check-in on
 * (#221). So unless what was stored says plainly that the check-in was on, what is left is
 * a state with it off and decided, which the store opens as a choice already made. On
 * stays on under the same id, so the copy is not counted twice; on with no id to carry is
 * left as nothing, a new installation, which turns it on with a new one.
 *
 * Read only as far as JSON.parse can: bytes that do not parse are not read further, and
 * not knowing is off. The update check, which is also on until somebody turns it off, is
 * kept off the same way when it plainly was. The version this build is goes in too, so the
 * launch after is not taken for an update and does not say what changed.
 */
export function whatToLeave(raw: string): string | null {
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

  const on = stored.checkinEnabled === true
  const id = typeof stored.checkinId === 'string' ? stored.checkinId : null
  if (on && id === null) return null

  const state: Record<string, unknown> = {
    checkinEnabled: on,
    checkinId: on ? id : null,
    lastVersionRan: THIS_VERSION,
  }
  if (stored.updatesEnabled === false) state.updatesEnabled = false
  return JSON.stringify({ state, version: PERSIST_VERSION })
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
 * Only the one key changes. Nothing else on this device is this button's to take.
 */
export function startAgain(): boolean {
  const { failure, copied } = useRescueStore.getState()
  if (failure === null) return false
  if (copied === null || copied !== failure.raw) return false
  if (readStoredAsIs() !== copied) return false

  const leave = whatToLeave(copied)
  try {
    if (leave === null) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, leave)
    if (localStorage.getItem(STORAGE_KEY) !== leave) return false
  } catch {
    return false
  }

  // The rescue store keeps its failure until the page goes, and with it up the calendar
  // store writes nothing: no write still waiting can put the old state back in between.
  reopen()
  return true
}
