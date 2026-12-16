import { STORAGE_KEY } from '../store'
import { useRescueStore } from '../store/rescue'
import { reopen } from './reopen'

/**
 * The copy of last resort, and the one way out after it.
 *
 * Shared by the two screens that come up when something has gone wrong: the one for data
 * that will not open (CouldNotOpen) and the one for anything that broke while drawing
 * (ErrorBoundary). Both hand back the stored text exactly as it is on the disk, never
 * anything parsed, because in both cases the reading may be the thing that failed.
 */

/** What to say after a save, or null when the person closed the save window. */
export type CopyOutcome = { good: boolean; text: string } | null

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
    }
  } catch (error) {
    return {
      good: false,
      text: error instanceof Error ? error.message : 'The copy could not be made.',
    }
  }
}

/**
 * Remove the data Daylo could not open and open Daylo again, empty.
 *
 * The only place in Daylo that deletes on purpose, so it asks for itself rather than trust
 * that the button was only drawn at the right moment. It refuses, and returns false,
 * unless all of these hold:
 *
 * - the data failed to open, and what failed is what somebody saved a copy of;
 * - what is on the disk now is still exactly those bytes;
 * - removing it took, so the next launch does not find it and come back here.
 *
 * Only the one key goes. Nothing else on this device is this button's to take.
 */
export function startAgain(): boolean {
  const { failure, copied } = useRescueStore.getState()
  if (failure === null || failure.raw === null) return false
  if (copied === null || copied !== failure.raw) return false
  if (readStoredAsIs() !== copied) return false

  try {
    localStorage.removeItem(STORAGE_KEY)
    if (localStorage.getItem(STORAGE_KEY) !== null) return false
  } catch {
    return false
  }

  // The rescue store keeps its failure until the page goes, and with it up the calendar
  // store writes nothing: no write still waiting can put the old state back in between.
  reopen()
  return true
}
