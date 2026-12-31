import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { readNewsOf, releaseForBuild } from './release-for-build.js'

let root
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'release-for-build-'))
  mkdirSync(join(root, 'changelog.d'))
  writeFileSync(join(root, 'changelog.d', 'RELEASE-NOTE.md'), 'Undo a deleted activity.\n')
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const silent = (text) => writeFileSync(join(root, 'changelog.d', 'SILENT'), text)

describe('what a build says about its own version', () => {
  it('carries the note, trimmed', () => {
    expect(releaseForBuild(root, '1.6.3')).toEqual({
      note: 'Undo a deleted activity.',
      quiet: false,
      newsOf: null,
    })
  })

  it('is quiet when SILENT names this version', () => {
    silent('1.6.3\n')
    expect(releaseForBuild(root, '1.6.3').quiet).toBe(true)
  })

  it('is quiet when SILENT names this version the way the tags do, with a v', () => {
    silent('v1.6.3\n')
    expect(releaseForBuild(root, '1.6.3').quiet).toBe(true)
  })

  // Left behind from an older release, it must not silence the next one.
  it('is not quiet when SILENT names another version', () => {
    silent('1.5.4\n')
    expect(releaseForBuild(root, '1.6.3').quiet).toBe(false)
  })

  it('is not quiet when SILENT is empty', () => {
    silent('')
    expect(releaseForBuild(root, '1.6.3').quiet).toBe(false)
  })

  it('has no note when the file is missing, rather than failing the build', () => {
    rmSync(join(root, 'changelog.d', 'RELEASE-NOTE.md'))
    expect(releaseForBuild(root, '1.6.3')).toEqual({ note: '', quiet: false, newsOf: null })
  })
})

const newsOf = (text) => writeFileSync(join(root, 'changelog.d', 'NEWS-OF'), text)

/**
 * A version in silence can carry the news of the last version that had some (NEWS-OF), for
 * whoever jumps over that one: the first line names it, the rest is its sentence.
 */
describe('the news a version in silence carries', () => {
  it('carries the named version and its sentence when this version is in silence', () => {
    silent('1.6.7\n')
    newsOf('1.6.6\nYou can now start the week on Monday.\n')
    expect(releaseForBuild(root, '1.6.7').newsOf).toEqual({
      version: '1.6.6',
      note: 'You can now start the week on Monday.',
    })
  })

  it('carries a sentence over more than one line as one', () => {
    silent('1.6.7')
    newsOf('v1.6.6\nYou can now start the week\non Monday.')
    expect(releaseForBuild(root, '1.6.7').newsOf).toEqual({
      version: '1.6.6',
      note: 'You can now start the week on Monday.',
    })
  })

  // A version with news of its own says its own: a NEWS-OF left behind does nothing.
  it('carries nothing when this version is not in silence', () => {
    newsOf('1.6.6\nYou can now start the week on Monday.')
    expect(releaseForBuild(root, '1.6.7').newsOf).toBeNull()
  })

  it('carries nothing when the named version is not older than this one', () => {
    silent('1.6.7')
    newsOf('1.6.7\nSomething.')
    expect(releaseForBuild(root, '1.6.7').newsOf).toBeNull()
    newsOf('1.6.10\nSomething.')
    expect(releaseForBuild(root, '1.6.7').newsOf).toBeNull()
  })

  it('compares versions as numbers: 1.6.10 is after 1.6.9', () => {
    silent('1.6.10')
    newsOf('1.6.9\nSomething.')
    expect(releaseForBuild(root, '1.6.10').newsOf).toEqual({ version: '1.6.9', note: 'Something.' })
  })

  it('carries nothing without a sentence, or without a version on the first line', () => {
    silent('1.6.7')
    newsOf('1.6.6\n')
    expect(releaseForBuild(root, '1.6.7').newsOf).toBeNull()
    newsOf('You can now start the week on Monday.')
    expect(releaseForBuild(root, '1.6.7').newsOf).toBeNull()
  })
})

describe('reading NEWS-OF for the check', () => {
  it('says there is none', () => {
    expect(readNewsOf(root)).toBeNull()
  })

  it('gives the version and the sentence', () => {
    newsOf('1.6.6\nYou can now start the week on Monday.')
    expect(readNewsOf(root)).toEqual({
      version: '1.6.6',
      note: 'You can now start the week on Monday.',
    })
  })

  it('says what is wrong with it', () => {
    newsOf('the week\non Monday')
    expect(readNewsOf(root)).toEqual({ problem: expect.stringMatching(/first line/) })
    newsOf('1.6.6')
    expect(readNewsOf(root)).toEqual({ problem: expect.stringMatching(/sentence/) })
  })
})
