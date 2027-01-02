import { describe, it, expect } from 'vitest'
import { tagProblem } from './tag-matches-version.js'

// The version in package.json is what `tauri build` writes into every signature, and the
// tag is what the manifest announces. Since updater 2.14 an installed copy refuses an
// update whose two numbers differ, so a tag that does not say exactly what package.json
// says would publish a release that no copy from 1.6.9 on can install.
describe('the tag says the version package.json says', () => {
  it('lets the same number through', () => {
    expect(tagProblem({ tag: 'v1.6.9', version: '1.6.9' })).toBeNull()
  })

  it('refuses a different number, naming both', () => {
    expect(tagProblem({ tag: 'v1.6.10', version: '1.6.9' })).toMatch(
      /v1\.6\.10 .*1\.6\.9/
    )
    expect(tagProblem({ tag: 'v1.6.9-rc1', version: '1.6.9' })).not.toBeNull()
    expect(tagProblem({ tag: 'v1.6.9', version: '1.6.9-rc1' })).not.toBeNull()
  })

  it('refuses when package.json has no version', () => {
    expect(tagProblem({ tag: 'v1.6.9', version: undefined })).toMatch(/no version/)
    expect(tagProblem({ tag: 'v1.6.9', version: '' })).toMatch(/no version/)
  })

  it('refuses a tag without the v', () => {
    expect(tagProblem({ tag: '1.6.9', version: '1.6.9' })).toMatch(/does not start with v/)
  })
})
