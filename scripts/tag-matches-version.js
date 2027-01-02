/**
 * Refuses a tag that does not say exactly the version package.json says.
 *
 * Two numbers end up in every release. `tauri build` writes the one in package.json into
 * the trusted comment of every `.sig` (tauri-cli 2.13 and later), and the updater manifest
 * announces the tag's. Since tauri-plugin-updater 2.14 an installed copy compares them and
 * refuses the update when they differ, with nothing going red anywhere: the release is
 * published, the manifest is served, and no copy from 1.6.9 on ever updates from it.
 *
 * So it runs first in release.yml, before anything is built or made public. The manifest
 * job asks the same question again of the signatures themselves; see updater-manifest.js.
 */

/** Null when the tag is the version with a v in front, or what is wrong. */
export function tagProblem({ tag, version }) {
  if (!version) return 'package.json has no version, so there is nothing to sign the artifacts for.'
  if (!tag.startsWith('v')) return `The tag ${tag} does not start with v, which every release tag does.`
  if (tag.slice(1) !== version) {
    return (
      `The tag ${tag} and package.json's ${version} are not the same number. ` +
      'The artifacts would be signed for one and announced as the other, and every ' +
      'installed copy from 1.6.9 on refuses that update. Raise the version first, or tag ' +
      `v${version}.`
    )
  }
  return null
}

async function main() {
  const [tag] = process.argv.slice(2)
  if (!tag) throw new Error('Usage: node scripts/tag-matches-version.js <tag>')
  const { readFile } = await import('node:fs/promises')
  const { version } = JSON.parse(await readFile('package.json', 'utf8'))
  const problem = tagProblem({ tag, version })
  if (problem !== null) throw new Error(problem)
  console.log(`${tag} is package.json's ${version}`)
}

// Only when run, never when imported by the tests.
if (process.argv[1] && process.argv[1].endsWith('tag-matches-version.js')) {
  main().catch((error) => {
    console.error(`::error::${error.message}`)
    process.exit(1)
  })
}
