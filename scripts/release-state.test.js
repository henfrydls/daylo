import { createHash } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import {
  STABLE_COPIES,
  judgeAfterPromotion,
  judgeBeforePromotion,
  judgeServed,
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
  return { tag: TAG, release, ownManifest: manifest(), sums: sumsFor(release) }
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
