import { describe, it, expect } from 'vitest'
import { verdictOnScenes } from './check-whats-new.js'

/**
 * The check that a version being prepared has its scene file, and only its own.
 *
 * When it applies is the release note's rule, imported from check-release-note.js and
 * tested there: only while package.json is ahead of the newest tag. What is tested here is
 * what it asks then.
 */

describe('while no release is being prepared', () => {
  it('passes with the scene of the version already tagged', () => {
    expect(verdictOnScenes({ version: '1.6.6', tag: 'v1.6.6', files: ['1.6.6.tsx'] }).ok).toBe(true)
  })

  // main after a release still has that release's file; nothing is due yet.
  it('passes with no scene at all, or with one for another version', () => {
    expect(verdictOnScenes({ version: '1.6.6', tag: 'v1.6.6', files: [] }).ok).toBe(true)
    expect(verdictOnScenes({ version: '1.6.5', tag: 'v1.6.5', files: ['1.6.6.tsx'] }).ok).toBe(true)
  })

  it('says why it is not asking', () => {
    expect(verdictOnScenes({ version: '1.6.6', tag: 'v1.6.6', files: [] }).says).toMatch(
      /no release is being prepared/
    )
  })
})

describe('while a release is being prepared', () => {
  it('passes with exactly one file, named after the version', () => {
    expect(verdictOnScenes({ version: '1.6.6', tag: 'v1.6.5', files: ['1.6.6.tsx'] })).toEqual({
      ok: true,
      says: "src/whatsNew/scenes/1.6.6.tsx is the only scene file, and it is this version's.",
    })
  })

  it('fails with no scene file', () => {
    const verdict = verdictOnScenes({ version: '1.6.7', tag: 'v1.6.6', files: [] })
    expect(verdict.ok).toBe(false)
    expect(verdict.says).toMatch(/src\/whatsNew\/scenes\/1\.6\.7\.tsx/)
    // Says what to do when there is nothing to draw.
    expect(verdict.says).toMatch(/scenes = \[\]/)
  })

  // An old drawing must never ship as what a new version brings.
  it("fails with only the last version's file", () => {
    const verdict = verdictOnScenes({ version: '1.6.7', tag: 'v1.6.6', files: ['1.6.6.tsx'] })
    expect(verdict.ok).toBe(false)
    expect(verdict.says).toMatch(/1\.6\.6\.tsx/)
  })

  it("fails with this version's file beside an older one", () => {
    const verdict = verdictOnScenes({
      version: '1.6.7',
      tag: 'v1.6.6',
      files: ['1.6.6.tsx', '1.6.7.tsx'],
    })
    expect(verdict.ok).toBe(false)
    expect(verdict.says).toMatch(/1\.6\.6\.tsx/)
  })

  it('counts every file in the folder, not only scene files', () => {
    const verdict = verdictOnScenes({
      version: '1.6.7',
      tag: 'v1.6.6',
      files: ['1.6.7.tsx', 'notes.md'],
    })
    expect(verdict.ok).toBe(false)
  })

  it('fails a file named after the version in another extension', () => {
    expect(verdictOnScenes({ version: '1.6.7', tag: 'v1.6.6', files: ['1.6.7.ts'] }).ok).toBe(false)
  })

  it('asks for it on a first release too', () => {
    expect(verdictOnScenes({ version: '1.0.0', tag: null, files: [] }).ok).toBe(false)
    expect(verdictOnScenes({ version: '1.0.0', tag: null, files: ['1.0.0.tsx'] }).ok).toBe(true)
  })
})

/**
 * A version in silence that carries the last news (changelog.d/NEWS-OF): its folder holds
 * that version's file and only it, and the next version with news of its own has to take
 * NEWS-OF out.
 */
describe('while a version in silence that carries older news is prepared', () => {
  const carrying = { version: '1.6.6', note: 'You can now start the week on Monday.' }

  it("passes with exactly the carried version's file", () => {
    const verdict = verdictOnScenes({
      version: '1.6.7',
      tag: 'v1.6.6',
      files: ['1.6.6.tsx'],
      quiet: true,
      newsOf: carrying,
    })
    expect(verdict.ok).toBe(true)
    expect(verdict.says).toMatch(/1\.6\.6\.tsx.*NEWS-OF/)
  })

  it("fails with this version's file instead, or beside it", () => {
    for (const files of [['1.6.7.tsx'], ['1.6.6.tsx', '1.6.7.tsx']]) {
      expect(
        verdictOnScenes({ version: '1.6.7', tag: 'v1.6.6', files, quiet: true, newsOf: carrying })
          .ok
      ).toBe(false)
    }
  })

  it('fails when NEWS-OF is there and this version is not in silence', () => {
    const verdict = verdictOnScenes({
      version: '1.6.8',
      tag: 'v1.6.7',
      files: ['1.6.8.tsx'],
      quiet: false,
      newsOf: carrying,
    })
    expect(verdict.ok).toBe(false)
    expect(verdict.says).toMatch(/Delete changelog\.d\/NEWS-OF/)
  })

  it('fails when NEWS-OF cannot be read, and says why', () => {
    const verdict = verdictOnScenes({
      version: '1.6.7',
      tag: 'v1.6.6',
      files: ['1.6.6.tsx'],
      quiet: true,
      newsOf: { problem: 'its first line is not a version' },
    })
    expect(verdict.ok).toBe(false)
    expect(verdict.says).toMatch(/first line is not a version/)
  })

  it('fails when the carried version is not older than this one', () => {
    expect(
      verdictOnScenes({
        version: '1.6.7',
        tag: 'v1.6.6',
        files: ['1.6.7.tsx'],
        quiet: true,
        newsOf: { version: '1.6.7', note: 'x' },
      }).ok
    ).toBe(false)
  })

  it("asks for this version's own file when it is in silence and carries nothing", () => {
    expect(
      verdictOnScenes({
        version: '1.6.7',
        tag: 'v1.6.6',
        files: ['1.6.7.tsx'],
        quiet: true,
        newsOf: null,
      }).ok
    ).toBe(true)
  })
})
