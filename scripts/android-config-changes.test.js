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

  // The WebView's text zoom enlarges what is drawn but not em, which is still the size
  // before it: on WebView 113 and 124, with text at 200%, 1em measured 16px where the text
  // computed to 32px. So the page takes the size over and applies it in its own style
  // sheets (scripts/text-zoom-css.js), where em follows it.
  it('lets the page apply the text size itself, with the WebView at 100%', () => {
    expect(ACTIVITY).toMatch(/addJavascriptInterface\(TextSize\(\), "DayloTextZoom"\)/)
    const takeOver = /fun takeOver\(\)[\s\S]*?\n    \}/.exec(ACTIVITY)
    expect(takeOver).not.toBeNull()
    expect(takeOver[0]).toMatch(/textZoom = 100/)
    expect(takeOver[0]).toMatch(/fontScale/)
  })

  // super.onCreate is where the WebView is made and the page starts loading, and takeOver()
  // answers on the JavaBridge thread: read after it, a page that asked early would get 1
  // and keep normal text until the next change of size.
  it('knows the text size before the page can ask for it', () => {
    const create = /override fun onCreate\([\s\S]*?\n  \}/.exec(ACTIVITY)
    expect(create).not.toBeNull()
    const read = create[0].indexOf('fontScale = resources.configuration.fontScale')
    const sup = create[0].indexOf('super.onCreate(')
    expect(read).toBeGreaterThan(-1)
    expect(read).toBeLessThan(sup)
  })

  it('tells a page that applies the text size itself when it changes', () => {
    const handler = /override fun onConfigurationChanged\([\s\S]*?\n  \}/.exec(ACTIVITY)
    expect(handler[0]).toMatch(/daylo-text-zoom/)
  })
})
