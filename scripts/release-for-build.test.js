import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { releaseForBuild } from './release-for-build.js'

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
    expect(releaseForBuild(root, '1.6.3')).toEqual({ note: '', quiet: false })
  })
})
