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

/** A version, and the one line written about it. */
export interface NewsOfAVersion {
  version: string
  note: string
}

/**
 * The news this build tells after an update, and keeps its count of (lib/news.ts): its own;
 * in a version in silence, the last version's that had some, when it carries them
 * (changelog.d/NEWS-OF), so that somebody who jumps over that version still hears what it
 * brought; or none. The pill, its sheet, and the marks New in Settings are all of this
 * version, and say so.
 */
export const NEWS: NewsOfAVersion | null = RELEASE_IS_QUIET
  ? __NEWS_OF__
  : RELEASE_NOTE === ''
    ? null
    : { version: THIS_VERSION, note: RELEASE_NOTE }

/** The version the news kept on the device is counted under. */
export const NEWS_VERSION: string = NEWS?.version ?? THIS_VERSION

/** Where the whole list of changes is. The opener only opens http, https, mailto and tel. */
export const CHANGES_URL = 'https://github.com/henfrydls/daylo/blob/main/CHANGELOG.md'

/** A version's own section of that list: GitHub anchors "## 1.6.6" as #166. */
export function changesUrlFor(version: string): string {
  return `${CHANGES_URL}#${version.replace(/\./g, '')}`
}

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

/**
 * What the first launch of a version does with the news it carries.
 *
 * - `start`: they are news here. After an update from before the version they are of, as
 *   justUpdated says for that version: so a copy from before versions were written down
 *   hears them, and a new installation does not.
 * - `close`: a version in silence carrying the news of the version it was updated from.
 *   They were told there, read or not, and a pill still open from there closes.
 * - `nothing`: not the first launch of this version, or no news.
 */
export function newsOnLaunch({
  start,
  lastVersionRan,
  thisVersion,
  news,
}: {
  start: 'new' | 'update' | 'decided'
  lastVersionRan: string | null
  thisVersion: string
  news: NewsOfAVersion | null
}): 'start' | 'close' | 'nothing' {
  if (news === null) return 'nothing'
  const first = lastVersionRan === null || isNewer(thisVersion, lastVersionRan)
  if (!first) return 'nothing'
  if (justUpdated(start, lastVersionRan, news.version)) return 'start'
  return news.version !== thisVersion && start !== 'new' ? 'close' : 'nothing'
}
