import { existsSync, readdirSync, readFileSync } from 'fs'
import { execFileSync } from 'child_process'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { aTagIsComing, newestTag } from './check-release-note.js'
import { isOlder, readNewsOf, releaseForBuild } from './release-for-build.js'

/**
 * The drawn what's new of a version, asked for in the pull request that prepares it.
 *
 * Each version says what it brings in one file, src/whatsNew/scenes/<version>.tsx, and the
 * app picks the file by its own version. A version with nothing to draw still has its
 * file, exporting `scenes = []`, and the sheet says its sentence as before.
 *
 * Asked only while a release is being prepared, by the release note's rule and with its
 * own functions: package.json ahead of the newest tag. On every other pull request a
 * version's file is not due yet, and main after a release still holds that release's.
 *
 * Then the folder must hold exactly one file, named after the version. None means the
 * version was never thought about; another version's means an old drawing would ship as
 * what this one brings, which the app would not show, and which nobody would notice.
 *
 * A version in silence that carries the last news (changelog.d/NEWS-OF, read by
 * release-for-build.js) is the one exception: its folder holds the file of the version it
 * carries, and only that one. And NEWS-OF is for a version in silence only: the next version
 * with news of its own fails here until it is deleted, or it would go on carrying them.
 */

const FOLDER = 'src/whatsNew/scenes'

/** Whether the scene files may ship with this version, and the sentence that says why. */
export function verdictOnScenes({ version, tag, files, quiet = false, newsOf = null }) {
  if (!aTagIsComing({ version, tag })) {
    return {
      ok: true,
      says:
        `package.json is still ${version}, which is what ${tag} shipped, so no release is ` +
        `being prepared and its scene file is not due yet.`,
    }
  }

  if (newsOf !== null && !quiet) {
    return {
      ok: false,
      says:
        `${version} is not in silence (changelog.d/SILENT does not name it), so it says its own ` +
        `news. Delete changelog.d/NEWS-OF, which would go on carrying ${newsOf.version ?? 'older'} news.`,
    }
  }
  if (newsOf !== null && 'problem' in newsOf) {
    return { ok: false, says: `changelog.d/NEWS-OF cannot be read: ${newsOf.problem}.` }
  }
  if (newsOf !== null && !isOlder(newsOf.version, version)) {
    return {
      ok: false,
      says: `changelog.d/NEWS-OF names ${newsOf.version}, which is not older than ${version}.`,
    }
  }

  const carried = newsOf === null ? null : newsOf.version
  const wanted = `${carried ?? version}.tsx`
  if (files.length === 1 && files[0] === wanted) {
    return {
      ok: true,
      says:
        carried === null
          ? `${FOLDER}/${wanted} is the only scene file, and it is this version's.`
          : `${FOLDER}/${wanted} is the only scene file, and it is the one of ${carried}, ` +
            `whose news ${version} carries in silence (changelog.d/NEWS-OF).`,
    }
  }

  const found = files.length === 0 ? 'nothing' : files.map((file) => `${FOLDER}/${file}`).join(', ')
  return {
    ok: false,
    says:
      `${version} is being prepared, so ${FOLDER} must hold exactly one file, ` +
      `${FOLDER}/${wanted}, and it holds ${found}. Delete the last version's file and write ` +
      `this one's; with nothing to draw, it exports \`scenes = []\`.`,
  }
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const tags = execFileSync('git', ['tag', '--list'], { cwd: root, encoding: 'utf8' }).split('\n')
  const folder = join(root, FOLDER)
  const files = existsSync(folder) ? readdirSync(folder).sort() : []

  const { quiet } = releaseForBuild(root, version)
  const verdict = verdictOnScenes({
    version,
    tag: newestTag(tags),
    files,
    quiet,
    newsOf: readNewsOf(root),
  })
  if (verdict.ok) {
    console.log(verdict.says)
    return
  }
  // On the file to change: NEWS-OF when it is what fails, the scene file otherwise.
  const at =
    verdict.says.includes('NEWS-OF') && !verdict.says.includes('scene')
      ? 'changelog.d/NEWS-OF'
      : `${FOLDER}/${version}.tsx`
  console.error(`::error file=${at}::${verdict.says}`)
  process.exit(1)
}

// Only when run, not when imported by its tests.
if (process.argv[1] && process.argv[1].endsWith('check-whats-new.js')) {
  main()
}
