import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'

/**
 * Each link to the outside opens once.
 *
 * Every link in Daylo that leaves the app is an anchor with target="_blank" whose click
 * calls openLink() (src/lib/openLink.ts), which asks the opener plugin, and prevents the
 * default. tauri-plugin-shell 2.3.5 put a click listener of its own on the body that opened
 * every target="_blank" anchor without looking at defaultPrevented, so on the desktop each
 * link opened twice, under a millisecond apart (seen in 1.6.5 and 1.6.6). The opener's own
 * listener, on the window, does look, and opens a link nobody took. Nothing in Daylo used
 * the shell plugin for anything else, so it is not registered, not depended on, and not
 * allowed.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(join(root, path), 'utf8')

describe('links to the outside open once', () => {
  it('the shell plugin, whose listener opened them a second time, is not a dependency', () => {
    expect(read('src-tauri/Cargo.toml')).not.toMatch(/tauri-plugin-shell/)
    expect(read('package.json')).not.toMatch(/plugin-shell/)
  })

  it('is not registered', () => {
    expect(read('src-tauri/src/lib.rs')).not.toMatch(/tauri_plugin_shell/)
  })

  it('and no capability allows it', () => {
    for (const file of ['default', 'desktop', 'android']) {
      expect(read(`src-tauri/capabilities/${file}.json`)).not.toMatch(/"shell:/)
    }
  })
})
