import { existsSync, readdirSync, readFileSync } from 'fs'
import { execFileSync } from 'child_process'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { aTagIsComing, newestTag } from './check-release-note.js'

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
 */

const FOLDER = 'src/whatsNew/scenes'

/** Whether the scene files may ship with this version, and the sentence that says why. */
export function verdictOnScenes({ version, tag, files }) {
  if (!aTagIsComing({ version, tag })) {
    return {
      ok: true,
      says:
        `package.json is still ${version}, which is what ${tag} shipped, so no release is ` +
        `being prepared and its scene file is not due yet.`,
    }
  }

  const wanted = `${version}.tsx`
  if (files.length === 1 && files[0] === wanted) {
    return {
      ok: true,
      says: `${FOLDER}/${wanted} is the only scene file, and it is this version's.`,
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

  const verdict = verdictOnScenes({ version, tag: newestTag(tags), files })
  if (verdict.ok) {
    console.log(verdict.says)
    return
  }
  console.error(`::error file=${FOLDER}/${version}.tsx::${verdict.says}`)
  process.exit(1)
}

// Only when run, not when imported by its tests.
if (process.argv[1] && process.argv[1].endsWith('check-whats-new.js')) {
  main()
}
