/**
 * Where a release stands, asked of the addresses people and installed copies really use.
 *
 * A tag publishes a prerelease. `/releases/latest` skips prereleases, so until somebody
 * promotes it every installed copy, every link on the landing page and the Android check
 * go on seeing the version before. That is the point: the installers that will be handed
 * out exist and can be tried, and a Windows build Defender has not cleared yet reaches
 * nobody. Promoting is `.github/workflows/promote.yml`, and it runs the checks below on
 * either side of the one command that changes anything.
 *
 *   node scripts/release-state.js served <tag>   the last step of release.yml
 *   node scripts/release-state.js before <tag>   promote.yml, before promoting
 *   node scripts/release-state.js after <tag>    promote.yml, after promoting
 *   node scripts/release-state.js rebuild <tag>  release.yml, before the release is made
 *
 *   node scripts/release-state.js platforms <tag> <file>
 *                                                promote.yml, what installed copies are
 *                                                offered, as a warning and into <file>
 *
 * Everything that decides is pure and tested; main() only fetches.
 */

import { appendFileSync } from 'node:fs'
import { PLATFORMS } from './updater-manifest.js'

/** Whether version `a` comes before `b`, each part compared as a number: 1.6.9 < 1.6.10. */
export function isOlder(a, b) {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0)
  }
  return false
}

/**
 * The updater's platforms this tag's latest.json offers, and the ones it leaves out. Left
 * out is allowed (docs/RELEASING.md, promoting without Windows), but it has to be said, or
 * nobody remembers to put Windows back.
 */
export function offeredPlatforms(ownManifest) {
  // Not read is not "none offered": a summary written on it would say what nobody checked.
  const problems =
    ownManifest === null
      ? ['latest.json served nothing readable, so which platforms are offered is not known.']
      : []
  const listed = new Set(Object.keys(ownManifest?.platforms ?? {}))
  const all = Object.keys(PLATFORMS).sort()
  return {
    problems,
    offered: all.filter((p) => listed.has(p)),
    missing: all.filter((p) => !listed.has(p)),
  }
}

/**
 * The names the landing page links to through `/releases/latest/download/`. Five are made
 * by release-summary, the APK is uploaded under its own name by build-android, and the sums
 * are what lets somebody check the others. A release without one of them, once it is
 * latest, is a link on the landing that answers 404: the gap v1.6.3 had for about an hour.
 */
export const STABLE_COPIES = [
  'Daylo-windows-x64-setup.exe',
  'Daylo-windows-arm64-setup.exe',
  'Daylo-macos-apple-silicon.dmg',
  'Daylo-macos-intel.dmg',
  'Daylo-linux-amd64.deb',
  'Daylo-android-arm64.apk',
  'SHA256SUMS.txt',
]

/**
 * What the two manifests say against what the release is.
 *
 * `latest` is the version `/releases/latest/download/latest.json` gives back, the address
 * every installed copy asks; `own` is the version in this tag's own latest.json. Null means
 * nothing readable came back, and that is never taken as an answer: "I could not find out
 * what latest serves" is not "latest serves the version before".
 */
export function judgeServed({ prerelease, expected, latest, own }) {
  const problems = []
  if (latest === null) {
    problems.push(
      '/releases/latest/download/latest.json served nothing readable, so what installed copies are told is not known.'
    )
  }
  if (prerelease) {
    if (own === null) {
      problems.push(`v${expected}/latest.json served nothing readable.`)
    } else if (own !== expected) {
      problems.push(`v${expected}/latest.json says ${own}, and this release is ${expected}.`)
    }
    if (latest !== null && latest === expected) {
      problems.push(
        `/releases/latest already gives back ${expected} while the release is still a prerelease. ` +
          'Somebody marked it latest by hand, or it was published as a full release: every ' +
          'installed copy is being offered it now.'
      )
    }
  } else if (latest !== null && latest !== expected) {
    problems.push(
      `/releases/latest/download/latest.json says ${latest} and this release is ${expected}. ` +
        `Either it is not the latest release GitHub knows about, or the manifest did not ` +
        `replace the previous one. Nobody will be offered ${expected}.`
    )
  }
  return problems
}

/** `sha256sum` lines, as a map from name to hash. */
function readSums(text) {
  const sums = new Map()
  for (const line of text.split('\n')) {
    const match = /^([0-9a-f]{64}) [ *](.+)$/.exec(line.trim())
    if (match) sums.set(match[2], match[1])
  }
  return sums
}

/**
 * Whether a prerelease is ready to be handed to everybody.
 *
 * Every refusal here is a way the release could be promoted and look fine: a copy the
 * landing links to that is not there, a manifest that is not this version's or sends a
 * platform to a file that is not on this release, and sums that no longer describe the
 * files, which is what rewriting latest.json by hand leaves behind until release-summary
 * is run again. A manifest with fewer platforms passes: leaving Windows out while Microsoft
 * looks at the exe is a decision somebody takes on purpose, and docs/RELEASING.md says how.
 */
export function judgeBeforePromotion({ tag, release, ownManifest, sums, latest }) {
  const problems = []
  const version = tag.replace(/^v/, '')

  // A prerelease left behind, promoted by mistake, would send every installed copy and the
  // landing page back to an older version. Not knowing what latest serves is not taken as
  // "an older one".
  if (latest === null) {
    problems.push(
      '/releases/latest/download/latest.json served nothing readable, so whether this is newer than what installed copies have is not known.'
    )
  } else if (!isOlder(latest, version)) {
    problems.push(
      `/releases/latest already gives back ${latest}. Promoting ${tag} would send the landing ` +
        `page and every installed copy back to ${version}.`
    )
  }

  if (release.draft) problems.push(`${tag} is a draft. Publish it as a prerelease first.`)
  if (!release.prerelease) {
    problems.push(`${tag} is not a prerelease, so there is nothing to promote.`)
  }

  const digests = new Map(
    release.assets.map((a) => [a.name, (a.digest ?? '').replace(/^sha256:/, '')])
  )

  for (const name of STABLE_COPIES) {
    if (!digests.has(name)) {
      problems.push(`${name} is not on ${tag}. Its link on the landing page would answer 404.`)
    }
  }

  if (ownManifest === null) {
    problems.push(`${tag} has no readable latest.json, so promoting it would offer nothing.`)
  } else {
    if (ownManifest.version !== version) {
      problems.push(
        `${tag}'s latest.json says ${ownManifest.version}, and this release is ${version}.`
      )
    }
    const prefix = `/releases/download/${tag}/`
    for (const [platform, { url }] of Object.entries(ownManifest.platforms ?? {})) {
      const at = url.indexOf(prefix)
      if (at === -1) {
        problems.push(`${platform} is sent to ${url}, which is not a file of ${tag}.`)
        continue
      }
      const name = decodeURIComponent(url.slice(at + prefix.length))
      if (!digests.has(name)) {
        problems.push(`${platform} is sent to ${name}, which is not on ${tag}.`)
      }
    }
  }

  if (sums === null) {
    problems.push(`${tag} has no readable SHA256SUMS.txt.`)
  } else {
    const listed = readSums(sums)
    for (const [name, hash] of listed) {
      if (!digests.has(name)) {
        problems.push(`SHA256SUMS.txt lists ${name}, which is not on the release.`)
      } else if (digests.get(name) !== hash) {
        problems.push(
          `SHA256SUMS.txt's line for ${name} does not match the file. Run release-summary again.`
        )
      }
    }
    for (const name of digests.keys()) {
      if (name !== 'SHA256SUMS.txt' && !listed.has(name)) {
        problems.push(
          `${name} is on the release and not in SHA256SUMS.txt. Run release-summary again.`
        )
      }
    }
  }

  return problems
}

/**
 * Whether promoting did what it says, from the outside.
 *
 * `copies` maps each stable name to where `/releases/latest/download/<name>` leads, or null
 * if it leads nowhere.
 */
export function judgeAfterPromotion({ tag, latest, copies }) {
  const version = tag.replace(/^v/, '')
  const problems = judgeServed({ prerelease: false, expected: version, latest, own: version })
  const here = `/releases/download/${tag}/`
  for (const name of STABLE_COPIES) {
    const location = copies[name] ?? null
    if (location === null) {
      problems.push(`/releases/latest/download/${name} leads nowhere.`)
    } else if (!location.includes(here)) {
      problems.push(`/releases/latest/download/${name} leads to ${location}, not to ${tag}.`)
    }
  }
  return problems
}

/**
 * Whether this tag may be built again. A run of release.yml uploads every installer and
 * signature again, with --clobber, while latest.json keeps the signatures of the first
 * build: once the release is published, installed copies would be offered files whose
 * signatures do not match and reject the update. While it is a prerelease nobody is
 * offered it, so building again, as after a failed attempt, is still fine. `release` is
 * null when there is none yet.
 */
export function judgeRebuild({ tag, release }) {
  if (release === null || release.prerelease || release.draft) return []
  return [
    `${tag} is already published. Building it again would replace its installers while ` +
      'latest.json keeps the signatures of the first build, and updates would be rejected. ' +
      'Make a new version instead.',
  ]
}

// ---------------------------------------------------------------------------------------
// The thin part that touches the world.

const ATTEMPTS = 5
const PAUSE_MS = 10_000

async function versionAt(url) {
  try {
    const answer = await fetch(url, { cache: 'no-store' })
    if (!answer.ok) return null
    const version = JSON.parse(await answer.text()).version
    return typeof version === 'string' ? version : null
  } catch {
    return null
  }
}

async function textAt(url) {
  try {
    const answer = await fetch(url, { cache: 'no-store' })
    return answer.ok ? await answer.text() : null
  } catch {
    return null
  }
}

async function jsonAt(url) {
  const text = await textAt(url)
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** Where a GitHub download address sends you, without following it any further. */
async function leadsTo(url) {
  try {
    const answer = await fetch(url, { redirect: 'manual' })
    return answer.status >= 300 && answer.status < 400 ? answer.headers.get('location') : null
  } catch {
    return null
  }
}

async function releaseOf(repo, tag) {
  const { execFileSync } = await import('node:child_process')
  const raw = JSON.parse(
    execFileSync('gh', ['api', `repos/${repo}/releases/tags/${tag}`], { encoding: 'utf8' })
  )
  return {
    prerelease: raw.prerelease,
    draft: raw.draft,
    assets: raw.assets.map((a) => ({ name: a.name, digest: a.digest })),
  }
}

/** The release, or null only when GitHub answers that there is none: any other failure throws. */
async function releaseOrNone(repo, tag) {
  const { execFileSync } = await import('node:child_process')
  let text
  try {
    text = execFileSync('gh', ['api', `repos/${repo}/releases/tags/${tag}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (error) {
    if (!/HTTP 404/.test(String(error.stderr ?? ''))) throw error
    // GitHub answers 404 too for a repository it cannot read, which says nothing about
    // the release: "could not ask" must not pass as "there is none". The repository is
    // read on its own, and that throws if it cannot be.
    execFileSync('gh', ['api', `repos/${repo}`, '--jq', '.id'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return null
  }
  const raw = JSON.parse(text)
  return {
    prerelease: raw.prerelease,
    draft: raw.draft,
    assets: raw.assets.map((a) => ({ name: a.name, digest: a.digest })),
  }
}

/** The CDN in front of these addresses takes a moment to agree with the API. */
async function untilNoProblems(ask) {
  let problems = []
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    problems = await ask()
    if (problems.length === 0) return []
    if (attempt < ATTEMPTS) {
      console.log(`Attempt ${attempt}: ${problems.length} problem(s), asking again in ten seconds.`)
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
    }
  }
  return problems
}

async function main() {
  const [mode, tag, file] = process.argv.slice(2)
  if (!['served', 'before', 'after', 'platforms', 'rebuild'].includes(mode) || !tag) {
    throw new Error(
      'Usage: node scripts/release-state.js served|before|after|rebuild <tag>, or platforms <tag> [file]'
    )
  }
  const repo = process.env.GITHUB_REPOSITORY ?? 'henfrydls/daylo'
  const version = tag.replace(/^v/, '')
  const site = `https://github.com/${repo}/releases`
  const latestUrl = `${site}/latest/download/latest.json`
  const own = (name) => `${site}/download/${tag}/${name}`

  let problems
  if (mode === 'rebuild') {
    // Asked once: what GitHub's API says about a release does not lag as the CDN does.
    problems = judgeRebuild({ tag, release: await releaseOrNone(repo, tag) })
  } else if (mode === 'served') {
    const { prerelease } = await releaseOf(repo, tag)
    console.log(`${tag} is ${prerelease ? 'a prerelease' : 'published'}.`)
    problems = await untilNoProblems(async () =>
      judgeServed({
        prerelease,
        expected: version,
        latest: await versionAt(latestUrl),
        own: await versionAt(own('latest.json')),
      })
    )
  } else if (mode === 'before') {
    problems = await untilNoProblems(async () =>
      judgeBeforePromotion({
        tag,
        release: await releaseOf(repo, tag),
        ownManifest: await jsonAt(own('latest.json')),
        sums: await textAt(own('SHA256SUMS.txt')),
        latest: await versionAt(latestUrl),
      })
    )
  } else if (mode === 'platforms') {
    let read = offeredPlatforms(null)
    problems = await untilNoProblems(async () => {
      read = offeredPlatforms(await jsonAt(own('latest.json')))
      return read.problems
    })
    if (problems.length > 0) {
      for (const problem of problems) console.error(`::error::${problem}`)
      process.exit(1)
    }
    const { offered, missing } = read
    const lines = [`Installed copies offered ${version}: ${offered.join(', ') || 'none'}.`]
    if (missing.length > 0) {
      lines.push(
        `Not offered, left out of latest.json: ${missing.join(', ')}. Put them back when ` +
          'they are cleared, as docs/RELEASING.md says.'
      )
      console.log(`::warning::${tag}'s latest.json leaves out ${missing.join(', ')}.`)
    }
    console.log(lines.join('\n'))
    if (file) appendFileSync(file, lines.map((l) => `${l}\n`).join('\n'))
    return
  } else {
    problems = await untilNoProblems(async () => {
      const copies = {}
      for (const name of STABLE_COPIES)
        copies[name] = await leadsTo(`${site}/latest/download/${name}`)
      return judgeAfterPromotion({ tag, latest: await versionAt(latestUrl), copies })
    })
  }

  if (problems.length > 0) {
    for (const problem of problems) console.error(`::error::${problem}`)
    process.exit(1)
  }
  console.log(`${tag}: ${mode} checks passed.`)
}

// Only when run, never when imported by the tests.
if (process.argv[1] && process.argv[1].endsWith('release-state.js')) {
  main().catch((error) => {
    console.error(`::error::${error.message}`)
    process.exit(1)
  })
}
