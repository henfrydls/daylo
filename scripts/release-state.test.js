import { createHash } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import {
  STABLE_COPIES,
  judgeAfterPromotion,
  judgeBeforePromotion,
  judgeServed,
  judgeRebuild,
  isOlder,
  offeredPlatforms,
} from './release-state.js'

const TAG = 'v1.6.5'
const download = (name, tag = TAG) =>
  `https://github.com/henfrydls/daylo/releases/download/${tag}/${name}`

const installers = [
  'Daylo_1.6.5_x64-setup.exe',
  'Daylo_1.6.5_x64-setup.exe.sig',
  'Daylo_1.6.5_arm64-setup.exe',
  'Daylo_1.6.5_arm64-setup.exe.sig',
  'Daylo_x64.app.tar.gz',
  'Daylo_x64.app.tar.gz.sig',
  'Daylo_aarch64.app.tar.gz',
  'Daylo_aarch64.app.tar.gz.sig',
  'Daylo_1.6.5_amd64.AppImage',
  'Daylo_1.6.5_amd64.AppImage.sig',
  'latest.json',
]

const digestOf = (name) => createHash('sha256').update(name).digest('hex')

function aRelease({ prerelease = true, draft = false, without = [], extra = [] } = {}) {
  const names = [...installers, ...STABLE_COPIES, ...extra].filter((n) => !without.includes(n))
  return {
    prerelease,
    draft,
    assets: names.map((name) => ({ name, digest: `sha256:${digestOf(name)}` })),
  }
}

function sumsFor(release) {
  return (
    release.assets
      .filter((a) => a.name !== 'SHA256SUMS.txt')
      .map((a) => `${a.digest.replace(/^sha256:/, '')}  ${a.name}`)
      .join('\n') + '\n'
  )
}

const manifest = (version = '1.6.5', tag = TAG) => ({
  version,
  notes: 'One line.',
  pub_date: '2026-12-24T00:00:00Z',
  platforms: {
    'windows-x86_64': { signature: 's', url: download('Daylo_1.6.5_x64-setup.exe', tag) },
    'windows-aarch64': { signature: 's', url: download('Daylo_1.6.5_arm64-setup.exe', tag) },
    'darwin-x86_64': { signature: 's', url: download('Daylo_x64.app.tar.gz', tag) },
    'darwin-aarch64': { signature: 's', url: download('Daylo_aarch64.app.tar.gz', tag) },
    'linux-x86_64': { signature: 's', url: download('Daylo_1.6.5_amd64.AppImage', tag) },
  },
})

const ready = () => {
  const release = aRelease()
  return { tag: TAG, release, ownManifest: manifest(), sums: sumsFor(release), latest: '1.6.4' }
}

describe('the copies the landing links to', () => {
  it('are the ones release-summary makes, the APK and the sums', () => {
    expect([...STABLE_COPIES].sort()).toEqual(
      [
        'Daylo-android-arm64.apk',
        'Daylo-linux-amd64.deb',
        'Daylo-macos-apple-silicon.dmg',
        'Daylo-macos-intel.dmg',
        'Daylo-windows-arm64-setup.exe',
        'Daylo-windows-x64-setup.exe',
        'SHA256SUMS.txt',
      ].sort()
    )
  })
})

describe('what the addresses serve', () => {
  it('passes a prerelease while latest still serves the version before', () => {
    expect(
      judgeServed({ prerelease: true, expected: '1.6.5', latest: '1.6.4', own: '1.6.5' })
    ).toEqual([])
  })

  it('refuses a prerelease that latest already serves', () => {
    const problems = judgeServed({
      prerelease: true,
      expected: '1.6.5',
      latest: '1.6.5',
      own: '1.6.5',
    })
    expect(problems.join('\n')).toMatch(/already gives back 1\.6\.5/)
  })

  it('refuses a prerelease whose own manifest is not this version', () => {
    const problems = judgeServed({
      prerelease: true,
      expected: '1.6.5',
      latest: '1.6.4',
      own: '1.6.4',
    })
    expect(problems.join('\n')).toMatch(/v1\.6\.5\/latest\.json says 1\.6\.4/)
  })

  it('takes not knowing what latest serves as a failure, not as "the version before"', () => {
    const problems = judgeServed({
      prerelease: true,
      expected: '1.6.5',
      latest: null,
      own: '1.6.5',
    })
    expect(problems.join('\n')).toMatch(/served nothing readable/)
  })

  it('takes not knowing what the own manifest says as a failure', () => {
    const problems = judgeServed({
      prerelease: true,
      expected: '1.6.5',
      latest: '1.6.4',
      own: null,
    })
    expect(problems.join('\n')).toMatch(/served nothing readable/)
  })

  it('passes a published release that latest serves', () => {
    expect(
      judgeServed({ prerelease: false, expected: '1.6.5', latest: '1.6.5', own: '1.6.5' })
    ).toEqual([])
  })

  it('refuses a published release that latest does not serve', () => {
    const problems = judgeServed({
      prerelease: false,
      expected: '1.6.5',
      latest: '1.6.4',
      own: '1.6.5',
    })
    expect(problems.join('\n')).toMatch(/says 1\.6\.4 and this release is 1\.6\.5/)
  })
})

describe('before a prerelease is promoted', () => {
  it('passes a complete prerelease', () => {
    expect(judgeBeforePromotion(ready())).toEqual([])
  })

  it('refuses a release that is already published', () => {
    const state = ready()
    state.release.prerelease = false
    expect(judgeBeforePromotion(state).join('\n')).toMatch(/not a prerelease/)
  })

  it('refuses a draft', () => {
    const state = ready()
    state.release.draft = true
    expect(judgeBeforePromotion(state).join('\n')).toMatch(/draft/)
  })

  it('refuses when a copy the landing links to is missing', () => {
    const release = aRelease({ without: ['Daylo-macos-intel.dmg'] })
    const problems = judgeBeforePromotion({ ...ready(), release, sums: sumsFor(release) })
    expect(problems.join('\n')).toMatch(/Daylo-macos-intel\.dmg/)
  })

  it('refuses when there is no manifest of its own', () => {
    expect(judgeBeforePromotion({ ...ready(), ownManifest: null }).join('\n')).toMatch(
      /latest\.json/
    )
  })

  it('refuses a manifest for another version', () => {
    const problems = judgeBeforePromotion({ ...ready(), ownManifest: manifest('1.6.4') })
    expect(problems.join('\n')).toMatch(/says 1\.6\.4/)
  })

  it('refuses a manifest that sends a platform to a file this release does not carry', () => {
    const release = aRelease({ without: ['Daylo_1.6.5_amd64.AppImage'] })
    const problems = judgeBeforePromotion({ ...ready(), release, sums: sumsFor(release) })
    expect(problems.join('\n')).toMatch(/linux-x86_64.*Daylo_1\.6\.5_amd64\.AppImage/)
  })

  it('refuses a manifest that sends a platform to another release', () => {
    const problems = judgeBeforePromotion({ ...ready(), ownManifest: manifest('1.6.5', 'v1.6.4') })
    expect(problems.join('\n')).toMatch(/not a file of v1\.6\.5/)
  })

  it('accepts a manifest that leaves platforms out on purpose', () => {
    const own = manifest()
    delete own.platforms['windows-x86_64']
    delete own.platforms['windows-aarch64']
    expect(judgeBeforePromotion({ ...ready(), ownManifest: own })).toEqual([])
  })

  it('refuses sums that describe a file as it no longer is', () => {
    const state = ready()
    state.release.assets.find((a) => a.name === 'latest.json').digest = `sha256:${'f'.repeat(64)}`
    expect(judgeBeforePromotion(state).join('\n')).toMatch(/latest\.json.*does not match/)
  })

  it('refuses sums that leave a file out', () => {
    const state = ready()
    state.sums = state.sums
      .split('\n')
      .filter((line) => !line.endsWith('  Daylo_x64.app.tar.gz'))
      .join('\n')
    expect(judgeBeforePromotion(state).join('\n')).toMatch(
      /Daylo_x64\.app\.tar\.gz.*not in SHA256SUMS/
    )
  })

  it('refuses sums that name a file the release does not carry', () => {
    const state = ready()
    state.sums += `${'a'.repeat(64)}  Daylo_gone.exe\n`
    expect(judgeBeforePromotion(state).join('\n')).toMatch(/Daylo_gone\.exe.*not on the release/)
  })
})

describe('after a prerelease is promoted', () => {
  const pointing = (tag) =>
    Object.fromEntries(STABLE_COPIES.map((name) => [name, download(name, tag)]))

  it('passes when latest serves the version and every copy leads to this release', () => {
    expect(judgeAfterPromotion({ tag: TAG, latest: '1.6.5', copies: pointing(TAG) })).toEqual([])
  })

  it('refuses when latest still serves the version before', () => {
    expect(
      judgeAfterPromotion({ tag: TAG, latest: '1.6.4', copies: pointing(TAG) }).join('\n')
    ).toMatch(/says 1\.6\.4/)
  })

  it('refuses when a copy still leads to the release before', () => {
    const copies = {
      ...pointing(TAG),
      'Daylo-linux-amd64.deb': download('Daylo-linux-amd64.deb', 'v1.6.4'),
    }
    expect(judgeAfterPromotion({ tag: TAG, latest: '1.6.5', copies }).join('\n')).toMatch(
      /Daylo-linux-amd64\.deb leads to .*v1\.6\.4/
    )
  })

  it('refuses when a copy leads nowhere', () => {
    const copies = { ...pointing(TAG), 'SHA256SUMS.txt': null }
    expect(judgeAfterPromotion({ tag: TAG, latest: '1.6.5', copies }).join('\n')).toMatch(
      /SHA256SUMS\.txt leads nowhere/
    )
  })
})

// A prerelease left behind and promoted by mistake would hand every installed copy, and the
// landing page, a version older than the one they have (24-dic, review of #347).
describe('what latest serves before promoting', () => {
  it('passes while latest serves an older version', () => {
    expect(judgeBeforePromotion({ ...ready(), latest: '1.6.4' })).toEqual([])
    expect(judgeBeforePromotion({ ...ready(), latest: '1.5.9' })).toEqual([])
  })

  it('refuses when latest already serves this version', () => {
    const problems = judgeBeforePromotion({ ...ready(), latest: '1.6.5' }).join('\n')
    expect(problems).toMatch(/already gives back 1\.6\.5/)
  })

  it('refuses when latest serves a newer version', () => {
    const problems = judgeBeforePromotion({ ...ready(), latest: '1.6.10' }).join('\n')
    expect(problems).toMatch(/already gives back 1\.6\.10/)
    expect(problems).toMatch(/back to 1\.6\.5/)
  })

  it('takes not knowing what latest serves as a failure', () => {
    const problems = judgeBeforePromotion({ ...ready(), latest: null }).join('\n')
    expect(problems).toMatch(/served nothing readable/)
  })
})

describe('which version is older', () => {
  it('compares each part as a number', () => {
    expect(isOlder('1.6.4', '1.6.5')).toBe(true)
    expect(isOlder('1.6.9', '1.6.10')).toBe(true)
    expect(isOlder('1.9.0', '1.10.0')).toBe(true)
    expect(isOlder('1.6.5', '2.0.0')).toBe(true)
    expect(isOlder('1.6.5', '1.6.5')).toBe(false)
    expect(isOlder('1.6.10', '1.6.9')).toBe(false)
    expect(isOlder('2.0.0', '1.99.99')).toBe(false)
  })
})

// With Windows taken out of latest.json while Microsoft looks at the exe, promoting passes
// on purpose; what it must not do is say every installed copy is offered the version.
describe('the platforms installed copies are offered', () => {
  it('are all five when the manifest has them all', () => {
    expect(offeredPlatforms(manifest())).toEqual({
      problems: [],
      offered: [
        'darwin-aarch64',
        'darwin-x86_64',
        'linux-x86_64',
        'windows-aarch64',
        'windows-x86_64',
      ],
      missing: [],
    })
  })

  it('names the ones left out', () => {
    const held = manifest()
    delete held.platforms['windows-x86_64']
    delete held.platforms['windows-aarch64']
    expect(offeredPlatforms(held)).toEqual({
      problems: [],
      offered: ['darwin-aarch64', 'darwin-x86_64', 'linux-x86_64'],
      missing: ['windows-aarch64', 'windows-x86_64'],
    })
  })

  // A manifest that lists none is a decision; one that could not be read is not knowing,
  // and promoting on it would leave a summary that says something nobody checked.
  it('are none, and that is said, when the manifest lists none', () => {
    const empty = offeredPlatforms({ ...manifest(), platforms: {} })
    expect(empty.problems).toEqual([])
    expect(empty.offered).toEqual([])
    expect(empty.missing).toHaveLength(5)
  })

  it('are not known when the manifest could not be read, which is a failure', () => {
    expect(offeredPlatforms(null).problems.join('\n')).toMatch(/served nothing readable/)
  })

  it('are known, with no problem, when the manifest is read', () => {
    expect(offeredPlatforms(manifest()).problems).toEqual([])
  })
})

describe('building a tag again', () => {
  it('goes on when there is no release yet, as the first time', () => {
    expect(judgeRebuild({ tag: TAG, release: null })).toEqual([])
  })

  it('goes on while the release is still a prerelease, as when an attempt failed', () => {
    expect(judgeRebuild({ tag: TAG, release: { prerelease: true, draft: false } })).toEqual([])
  })

  it('stops once the release is published, before anything is uploaded again', () => {
    const problems = judgeRebuild({ tag: TAG, release: { prerelease: false, draft: false } })
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain(TAG)
    expect(problems[0]).toContain('published')
  })

  it('goes on with a draft, which nobody has been offered', () => {
    expect(judgeRebuild({ tag: TAG, release: { prerelease: false, draft: true } })).toEqual([])
  })
})
