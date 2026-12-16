import { readFileSync } from 'fs'
import { test, expect } from './test'

/**
 * The way out of "Daylo could not open your data" (#220), in a real browser.
 *
 * Before, the screen had a copy and an address and nothing else, and it came back on every
 * launch until somebody answered. Now, once the copy is saved, it offers to start again
 * with an empty Daylo. This follows that the whole way: the stored data will not open, the
 * copy goes out as it was on the disk, and starting again lands in an empty Daylo, once,
 * without coming back to the same screen.
 */

const KEY = 'simple-calendar-storage'
// Cut off mid-value, the way a write interrupted by a crash or a full disk leaves it.
const STORED = '{"state":{"activities":[{"id":"a","name":"Run"}],"logs":[{"date":"2026-1'

test('saves the copy, starts again, and opens an empty Daylo', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  // Seeded before the app runs, and only on the first load: a running app would write its
  // own state over the seed when the page goes, and a seed on every load would put the
  // damaged value back after starting again.
  await page.addInitScript(
    ([key, stored]) => {
      if (sessionStorage.getItem('seeded') !== null) return
      sessionStorage.setItem('seeded', 'yes')
      localStorage.clear()
      localStorage.setItem(key, stored)
      localStorage.setItem('something-else', 'kept')
    },
    [KEY, STORED]
  )
  await page.goto('/')

  const screen = page.getByTestId('could-not-open')
  await expect(screen).toBeVisible()
  // Not before the copy exists.
  await expect(page.getByTestId('could-not-open-start-again')).toHaveCount(0)

  const downloading = page.waitForEvent('download')
  await page.getByTestId('could-not-open-save').click()
  const download = await downloading
  // The copy is the stored text, byte for byte, and not anything parsed from it.
  expect(readFileSync(await download.path(), 'utf-8')).toBe(STORED)

  // Only what Daylo knows: the browser was asked, and nothing says the file arrived.
  await expect(page.getByTestId('could-not-open-saved')).toHaveText(
    /^Your browser was asked to save a copy as daylo-unopened-\d{4}-\d{2}-\d{2}\.json\.$/
  )

  // A browser download says nothing about whether the file arrived, so nothing can be
  // deleted on the strength of it until the person says they have the file.
  const startAgain = page.getByRole('button', { name: 'Start again with an empty Daylo' })
  await expect(startAgain).toHaveCount(0)
  await page.getByLabel('I have the saved file').check()
  await expect(
    page.getByText(
      'The copy you saved stays where you put it. You can import it later if it can be repaired.'
    )
  ).toBeVisible()

  // Nothing was written over the original while the screen was up.
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe(STORED)

  const reopened = page.waitForEvent('load')
  await startAgain.click()
  await reopened

  await expect(page.getByTestId('app-header')).toBeVisible()
  await expect(screen).toHaveCount(0)

  const after = await page.evaluate((key) => {
    const stored = localStorage.getItem(key)
    const state = stored === null ? null : JSON.parse(stored).state
    return {
      activities: state?.activities ?? [],
      checkin: state?.checkinEnabled,
      other: localStorage.getItem('something-else'),
    }
  }, KEY)
  expect(after.activities).toEqual([])
  // What was stored could not be read, so whether the check-in was on is not known, and
  // not knowing is off: starting again turns on nothing the person may have turned off.
  expect(after.checkin).toBe(false)
  // Only the one key changed.
  expect(after.other).toBe('kept')

  // And it stays open: the next launch is an ordinary one, not the rescue screen again.
  await page.reload()
  await expect(page.getByTestId('app-header')).toBeVisible()
  await expect(screen).toHaveCount(0)
})
