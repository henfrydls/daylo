import { isNewer } from './updater'

/**
 * What this build is and the one line written about it (#194).
 *
 * Both from the build, not from the system: the note was written for the version in
 * package.json, and asking Tauri for the version would let the two disagree.
 */
export const THIS_VERSION: string = __APP_VERSION__
export const RELEASE_NOTE: string = __RELEASE_NOTE__
/** A version that ships in silence says nothing after the update (changelog.d/SILENT). */
export const RELEASE_IS_QUIET: boolean = __RELEASE_IS_QUIET__

/** Where the whole list of changes is. The opener only opens http, https, mailto and tel. */
export const CHANGES_URL = 'https://github.com/henfrydls/daylo/blob/main/CHANGELOG.md'

/**
 * Whether this launch is the first one after an update, which is the only launch that says
 * what changed.
 *
 * - A new installation has nothing to compare with and is told nothing: everything is new
 *   to it. `start` is 'new' only when nothing at all was stored.
 * - A copy that stored things and never stored a version comes from before 1.6.3: it has
 *   been updated.
 * - Going back to an older version is not news.
 */
export function justUpdated(
  start: 'new' | 'update' | 'decided',
  lastVersionRan: string | null,
  thisVersion: string
): boolean {
  if (start === 'new') return false
  if (lastVersionRan === null) return true
  return isNewer(thisVersion, lastVersionRan)
}
