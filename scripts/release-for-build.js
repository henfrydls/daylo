import { existsSync, readFileSync } from 'fs'
import { join } from 'path'

/**
 * What a build says about its own version: the one line written for it, and whether it
 * ships in silence (#194).
 *
 * Read by vite.config.ts and vitest.config.ts, so the build that carries a version also
 * carries what Daylo says about it after an update.
 *
 * - The note is `changelog.d/RELEASE-NOTE.md`, the same line the update dialog shows. A
 *   missing file is an empty note, not a failed build: the card then says nothing, and
 *   `check-release-note.js` is what refuses a release without one.
 * - Silence is `changelog.d/SILENT` holding this version's number. Holding the number
 *   rather than just existing means a file left behind from an older release (1.5.4, say)
 *   does nothing to the next one, which would otherwise ship without a word and nobody
 *   would notice the missing card.
 * - A version in silence can carry the news of the last version that had some,
 *   `changelog.d/NEWS-OF`: its first line names that version, the rest is its sentence.
 *   Somebody who jumps from 1.6.5 straight to a silent 1.6.7 is told what 1.6.6 brought,
 *   which they never saw; somebody coming from 1.6.6 is told nothing. In the tree and not
 *   read from the tags, because the Flatpak is built with no git. Only for a version in
 *   silence, and only for an older version: check-whats-new.js fails a NEWS-OF left behind
 *   when the next version has news of its own.
 */
export function releaseForBuild(root, version) {
  const notePath = join(root, 'changelog.d', 'RELEASE-NOTE.md')
  const silentPath = join(root, 'changelog.d', 'SILENT')
  const note = existsSync(notePath) ? readFileSync(notePath, 'utf-8').trim() : ''
  // "v1.5.4" as well as "1.5.4": the tags are written with the v, and a file that silenced
  // nothing because of one letter would ship a card nobody meant to show.
  const named = existsSync(silentPath)
    ? readFileSync(silentPath, 'utf-8').trim().replace(/^v/, '')
    : ''
  const quiet = named === version
  const carried = quiet ? readNewsOf(root) : null
  const newsOf =
    carried !== null && !('problem' in carried) && isOlder(carried.version, version)
      ? carried
      : null
  return { note, quiet, newsOf }
}

const VERSION = /^v?(\d+\.\d+\.\d+)$/

/** Whether `a` comes before `b`, as three numbers: 1.6.9 before 1.6.10. */
export function isOlder(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]
  return false
}

/**
 * `changelog.d/NEWS-OF`: null when there is none, the version and its sentence, or what is
 * wrong with it. The sentence may be wrapped over several lines; it is one line again here.
 */
export function readNewsOf(root) {
  const path = join(root, 'changelog.d', 'NEWS-OF')
  if (!existsSync(path)) return null
  const [first = '', ...rest] = readFileSync(path, 'utf-8').trim().split('\n')
  const named = first.trim().match(VERSION)
  if (!named) {
    return { problem: `its first line is not a version (1.6.6): "${first.trim()}"` }
  }
  const note = rest
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ')
  if (note === '') return { problem: `it names ${named[1]} and has no sentence after it` }
  return { version: named[1], note }
}
