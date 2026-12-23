import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

/**
 * Daylo's Rust side does not survive Android recreating the activity: the process aborts
 * on a destroyed mutex. So every setting a person can change with Daylo open has to be in
 * the activity's configChanges, which tells Android the activity handles it in place.
 * The screen size (density), bold text (fontWeightAdjustment) and the app's language, which
 * also changes the layout direction (layoutDirection), were missing, and changing any of
 * them closed Daylo (seen on 2026-12-22 on a Galaxy S24+ and on the smoke test's
 * emulator). The text size (fontScale) was missing too.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(join(root, path), 'utf8')

const MANIFEST = read('src-tauri/gen/android/app/src/main/AndroidManifest.xml')
const ACTIVITY = read('src-tauri/gen/android/app/src/main/java/com/daylo/app/MainActivity.kt')

function configChangesOf(manifest, name) {
  const activity = [...manifest.matchAll(/<activity\b[^>]*>/g)]
    .map((match) => match[0])
    .find((tag) => tag.includes(`android:name="${name}"`))
  if (activity === undefined) return null
  const value = /android:configChanges="([^"]*)"/.exec(activity)
  return value === null ? [] : value[1].split('|')
}

/**
 * Every name configChanges accepts with compileSdk 36, as AAPT lists them when it rejects
 * one. A name that is not here fails the Android build and nothing else: on 2026-12-23
 * "fontWeightAdjust" (the attribute is fontWeightAdjustment) passed every test here and
 * broke the APK.
 */
const KNOWN = [
  'assetsPaths',
  'colorMode',
  'density',
  'fontScale',
  'fontWeightAdjustment',
  'grammaticalGender',
  'keyboard',
  'keyboardHidden',
  'layoutDirection',
  'locale',
  'mcc',
  'mnc',
  'navigation',
  'orientation',
  'resourcesUnused',
  'screenLayout',
  'screenSize',
  'smallestScreenSize',
  'touchscreen',
  'uiMode',
]

describe('the main activity is not recreated by a change in Android settings', () => {
  const handled = configChangesOf(MANIFEST, '.MainActivity')

  it('names only changes Android knows, or the APK does not build', () => {
    expect(handled.filter((change) => !KNOWN.includes(change))).toEqual([])
  })

  it('finds the main activity', () => {
    expect(handled).not.toBeNull()
  })

  it.each([
    'density',
    'fontScale',
    'fontWeightAdjustment',
    'layoutDirection',
    'assetsPaths',
    'orientation',
    'screenSize',
    'uiMode',
    'locale',
  ])('handles %s in place', (change) => {
    expect(handled).toContain(change)
  })

  it('lays the page out again for a new screen size, which the WebView does not do by itself', () => {
    const handler = /override fun onConfigurationChanged\([\s\S]*?\n  \}/.exec(ACTIVITY)
    expect(handler).not.toBeNull()
    expect(handler[0]).toMatch(/densityDpi/)
    expect(handler[0]).toMatch(/requestLayout\(\)/)
    expect(handler[0]).toMatch(/requestApplyInsets\(view\)/)
  })

  it('hands a new text size to the page, which reads it only when it is created', () => {
    const handler = /override fun onConfigurationChanged\([\s\S]*?\n  \}/.exec(ACTIVITY)
    expect(handler).not.toBeNull()
    expect(handler[0]).toMatch(/fontScale/)
    expect(handler[0]).toMatch(/textZoom\s*=/)
  })
})
