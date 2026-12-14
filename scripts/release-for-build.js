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
  return { note, quiet }
}
