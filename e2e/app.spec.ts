import { test, expect } from './test'
import { daySheetTakesPresses } from './day-sheet-takes-presses'

/**
 * Settings, by whichever way in this platform has.
 *
 * The app renders a phone and a desktop variant of its header controls at once and only
 * one is on screen, so this asks for the visible one. Tests that used .first() spent
 * thirty seconds waiting for something that was never going to be visible, which is how
 * this suite rotted without anybody noticing.
 *
 * Where the daily reminder exists there are two things to choose between and the corner
 * holds a menu; where it does not, the corner is the gear itself. Both land here.
 */
async function openSettings(page: import('@playwright/test').Page) {
  const gear = page.locator('[data-testid="settings-button"]:visible')
  if ((await gear.count()) > 0) {
    await gear.click()
  } else {
    await page.locator('[aria-label="More options"]:visible').click()
    await page.getByRole('menu').getByText('Settings', { exact: true }).click()
  }
  await expect(page.getByTestId('settings-surface')).toBeVisible()
}

/**
 * The page's clock held in the middle of a month, so the first day of the year on screen is
 * a day gone by. On the real date it is today on the 1st of January, and today is already
 * ticked: the activity form logs the day it was made on.
 */
async function aDayGoneByIsFirst(page: import('@playwright/test').Page) {
  await page.clock.setFixedTime(new Date('2026-06-15T12:00:00'))
  await page.reload()
}

/**
 * Take the app to the year view.
 *
 * Daylo opens on the month now, so every test that works with the year grid has to say
 * so. Waiting for the year heading rather than for the click matters: the two views swap
 * behind a transition, and asserting on a cell before the swap lands is how a suite
 * becomes flaky.
 */
async function openYearView(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Year', exact: true }).click()
  // The page's own year, not this process's: several tests pin the page's clock to 2026,
  // and from January 2027 the runner's clock would wait for a heading that never comes.
  const year = await page.evaluate(() => new Date().getFullYear())
  await expect(page.locator('h1').filter({ hasText: String(year) })).toBeVisible()
  // The heading is there before the view has finished sliding in. Anything that measures
  // a box has to wait for the animation to land, or it measures a moving one.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
}

// Helper: create an activity via the sidebar form
async function createActivity(page: import('@playwright/test').Page, name: string) {
  const addButton = page.getByTestId('add-activity-button')
  await addButton.click()

  const modal = page.getByTestId('activity-form-modal')
  await expect(modal).toBeVisible()

  const nameInput = page.getByTestId('activity-name-input')
  await nameInput.fill(name)

  const submitButton = page.getByTestId('activity-form-submit')
  await submitButton.click()

  await expect(modal).not.toBeVisible()
}

test.describe('Activity Tracker App', () => {
  test.beforeEach(async ({ page }) => {
    // Clear localStorage before each test for isolation
    await page.goto('/')
    await page.evaluate(() => localStorage.clear())
    await page.reload()
  })

  // ── Basic UI ──────────────────────────────────────────────

  test('should display app header with logo', async ({ page }) => {
    const header = page.getByTestId('app-header')
    await expect(header).toBeVisible()
    await expect(header).toContainText('Daylo')
  })

  test('should show empty state message when no activities exist', async ({ page }) => {
    await expect(page.getByText('No activities yet.', { exact: true })).toBeVisible()
    await expect(page.locator('[data-testid="first-day-door"]:visible')).toHaveText(
      /Add your first activity/
    )
  })

  // ── Activity CRUD ─────────────────────────────────────────

  test('should create a new activity', async ({ page }) => {
    await createActivity(page, 'Exercise')

    const activityItem = page.getByTestId('activity-item').filter({ hasText: 'Exercise' })
    await expect(activityItem).toBeVisible()
  })

  test('should create multiple activities', async ({ page }) => {
    await createActivity(page, 'Exercise')
    await createActivity(page, 'Reading')
    await createActivity(page, 'Meditate')

    const items = page.getByTestId('activity-item')
    await expect(items).toHaveCount(3)
  })

  test('should edit an activity name', async ({ page }) => {
    await createActivity(page, 'Exercis')

    // Click the edit button for the activity
    const activityItem = page.getByTestId('activity-item').filter({ hasText: 'Exercis' })
    const editButton = activityItem.getByLabel(/Edit/)
    await editButton.click()

    // Modal should open with existing name
    const modal = page.getByTestId('activity-form-modal')
    await expect(modal).toBeVisible()

    const nameInput = page.getByTestId('activity-name-input')
    await expect(nameInput).toHaveValue('Exercis')

    // Clear and type corrected name
    await nameInput.clear()
    await nameInput.fill('Exercise')

    const submitButton = page.getByTestId('activity-form-submit')
    await submitButton.click()

    await expect(modal).not.toBeVisible()
    await expect(page.getByTestId('activity-item').filter({ hasText: 'Exercise' })).toBeVisible()
  })

  test('should delete an activity', async ({ page }) => {
    await createActivity(page, 'Temporary')

    const activityItem = page.getByTestId('activity-item').filter({ hasText: 'Temporary' })
    const deleteButton = activityItem.getByLabel(/Delete/)
    await deleteButton.click()

    // Confirm dialog should appear
    const confirmButton = page.getByTestId('confirm-dialog-confirm')
    await expect(confirmButton).toBeVisible()
    await confirmButton.click()

    // Activity should be gone
    await expect(
      page.getByTestId('activity-item').filter({ hasText: 'Temporary' })
    ).not.toBeVisible()
  })

  test('should cancel activity deletion', async ({ page }) => {
    await createActivity(page, 'Keep Me')

    const activityItem = page.getByTestId('activity-item').filter({ hasText: 'Keep Me' })
    const deleteButton = activityItem.getByLabel(/Delete/)
    await deleteButton.click()

    // Click Cancel
    const cancelButton = page.getByTestId('confirm-dialog-cancel')
    await cancelButton.click()

    // Activity should still exist
    await expect(page.getByTestId('activity-item').filter({ hasText: 'Keep Me' })).toBeVisible()
  })

  test('should not submit activity with empty name', async ({ page }) => {
    const addButton = page.getByTestId('add-activity-button')
    await addButton.click()

    const modal = page.getByTestId('activity-form-modal')
    await expect(modal).toBeVisible()

    // Submit button should be disabled when name is empty
    const submitButton = page.getByTestId('activity-form-submit')
    await expect(submitButton).toBeDisabled()
  })

  // ── QuickLog ──────────────────────────────────────────────

  test('should open QuickLog when clicking a calendar day', async ({ page }) => {
    await createActivity(page, 'Test Activity')

    await openYearView(page)
    const dayCell = page.getByTestId('day-cell').first()
    await dayCell.click()
    await daySheetTakesPresses(page)

    const quickLog = page.getByTestId('quicklog-modal')
    await expect(quickLog).toBeVisible()
  })

  test('should toggle activity completion in QuickLog', async ({ page }) => {
    await aDayGoneByIsFirst(page)
    await createActivity(page, 'Meditation')

    await openYearView(page)
    const dayCell = page.getByTestId('day-cell').first()
    await dayCell.click()
    await daySheetTakesPresses(page)

    const quickLog = page.getByTestId('quicklog-modal')
    await expect(quickLog).toBeVisible()

    const activityCheckbox = page.getByTestId('quicklog-activity-checkbox').first()
    await expect(activityCheckbox).not.toBeChecked()
    await activityCheckbox.click()
    await expect(activityCheckbox).toBeChecked()

    // Toggle off
    await activityCheckbox.click()
    await expect(activityCheckbox).not.toBeChecked()
  })

  test('should close QuickLog with Done button', async ({ page }) => {
    await createActivity(page, 'Test')

    await openYearView(page)
    const dayCell = page.getByTestId('day-cell').first()
    await dayCell.click()
    await daySheetTakesPresses(page)

    await expect(page.getByTestId('quicklog-modal')).toBeVisible()

    const doneButton = page.getByTestId('quicklog-done-button')
    await doneButton.click()

    await expect(page.getByTestId('quicklog-modal')).not.toBeVisible()
  })

  test('should create activity from QuickLog empty state', async ({ page }) => {
    await aDayGoneByIsFirst(page)
    // Open QuickLog with no activities
    await openYearView(page)
    const dayCell = page.getByTestId('day-cell').first()
    await dayCell.click()
    await daySheetTakesPresses(page)

    const quickLog = page.getByTestId('quicklog-modal')
    await expect(quickLog).toBeVisible()

    // Click "Create your first activity"
    const createButton = page.getByTestId('quicklog-create-first-activity')
    await createButton.click()

    // Fill in activity name
    const nameInput = page.getByTestId('quicklog-new-activity-input')
    await nameInput.fill('New From QuickLog')

    const addButton = page.getByTestId('quicklog-add-activity')
    await addButton.click()

    // Activity should now appear in QuickLog as checked (auto-logged)
    const checkbox = page.getByTestId('quicklog-activity-checkbox').first()
    await expect(checkbox).toBeChecked()
  })

  test('should show heatmap color after marking activity as completed', async ({ page }) => {
    await aDayGoneByIsFirst(page)
    await createActivity(page, 'Reading')

    await openYearView(page)
    const dayCell = page.getByTestId('day-cell').first()
    await dayCell.click()
    await daySheetTakesPresses(page)

    const activityCheckbox = page.getByTestId('quicklog-activity-checkbox').first()
    await activityCheckbox.click()

    const doneButton = page.getByTestId('quicklog-done-button')
    await doneButton.click()

    await expect(page.getByTestId('quicklog-modal')).not.toBeVisible()

    // Day cell should now have a heatmap color (emerald)
    await expect(dayCell).toHaveClass(/bg-emerald/)
  })

  // ── View Toggle ───────────────────────────────────────────

  test('should switch between Year and Month views', async ({ page }) => {
    // Daylo opens on the month.
    await expect(page.getByText('Sun')).toBeVisible()

    // Switch to Year
    const yearButton = page.getByRole('button', { name: 'Year', exact: true })
    await yearButton.click()

    // Should see year navigation (the year number heading)
    const yearHeading = page.locator('h1').filter({ hasText: String(new Date().getFullYear()) })
    await expect(yearHeading).toBeVisible()
  })

  // ── Month View ────────────────────────────────────────────

  test('should navigate months with prev/next buttons', async ({ page }) => {
    // Switch to month view
    const monthButton = page.getByRole('button', { name: 'Month', exact: true })
    await monthButton.click()

    // Get the current month heading text
    const heading = page.getByTestId('month-title-button')
    const initialMonth = await heading.textContent()

    // Click previous month
    const prevButton = page.getByLabel('Previous month')
    await prevButton.click()

    const prevMonth = await heading.textContent()
    expect(prevMonth).not.toBe(initialMonth)

    // Click next month twice to go forward
    const nextButton = page.getByLabel('Next month')
    await nextButton.click()
    await nextButton.click()

    const nextMonth = await heading.textContent()
    expect(nextMonth).not.toBe(prevMonth)
  })

  // There is no Today button in Month: away from the month of today, the Today bar stays
  // where it is, quiet, and brings that month back without opening the day.
  test('should navigate to today from month view', async ({ page }) => {
    await createActivity(page, 'Test')
    const monthButton = page.getByRole('button', { name: 'Month', exact: true })
    await monthButton.click()
    await expect(page.getByRole('button', { name: 'Today', exact: true })).toHaveCount(0)

    // Navigate away
    const prevButton = page.getByLabel('Previous month')
    await prevButton.click()
    await prevButton.click()
    await expect(page.getByTestId('log-today-bar')).toHaveCount(0)

    await page.getByTestId('back-to-today-bar').click()

    // Heading should contain current month
    const heading = page.getByTestId('month-title-button')
    const monthName = new Date().toLocaleString('en-US', { month: 'long' })
    await expect(heading).toContainText(monthName)
    await expect(page.getByTestId('back-to-today-bar')).toHaveCount(0)
    await expect(page.getByTestId('log-today-bar')).toBeFocused()
    await expect(page.getByTestId('quicklog-modal')).toHaveCount(0)
  })

  test('should open QuickLog from month view day click', async ({ page }) => {
    await createActivity(page, 'Test')

    const monthButton = page.getByRole('button', { name: 'Month', exact: true })
    await monthButton.click()

    // Click a day in the month grid
    const dayButtons = page.locator('.grid.grid-cols-7 button')
    await dayButtons.first().click()

    await expect(page.getByTestId('quicklog-modal')).toBeVisible()
  })

  // ── Year View Navigation ──────────────────────────────────

  test('should navigate years with prev/next buttons', async ({ page }) => {
    // Year's Today waits for the first activity: before it, the door is the way to today.
    await createActivity(page, 'Test')
    await openYearView(page)
    const currentYear = new Date().getFullYear()

    // Go to previous year
    const prevButton = page.getByLabel('Previous year')
    await prevButton.click()

    await expect(page.locator('h1').filter({ hasText: String(currentYear - 1) })).toBeVisible()

    // Today goes to today: Month, on the month that holds it.
    await page.getByLabel('Go to today').click()

    const thisMonth = new Date().toLocaleString('en-US', { month: 'long' })
    await expect(page.getByTestId('month-title-button')).toHaveText(`${thisMonth} ${currentYear}`)
  })

  // ── Statistics ────────────────────────────────────────────

  test('should show statistics after logging activities', async ({ page }) => {
    await createActivity(page, 'Exercise')

    // Log activity for a day
    await openYearView(page)
    const dayCell = page.getByTestId('day-cell').first()
    await dayCell.click()
    await daySheetTakesPresses(page)

    const checkbox = page.getByTestId('quicklog-activity-checkbox').first()
    await checkbox.click()

    const doneButton = page.getByTestId('quicklog-done-button')
    await doneButton.click()

    // Stats panel should now be visible. Scoped to the sidebar: the year summary under
    // the calendar also counts active days, and getByText matches case-insensitively, so
    // an unscoped query now finds both and fails on strict mode rather than on the panel.
    const stats = page.getByTestId('stats-panel')
    await expect(stats.getByText('Statistics')).toBeVisible()
    // The whole list, in order. The run that is still going is said in the header and
    // nowhere else, and naming the three that stay is what catches a fourth under any
    // name, where a search for "Current Streak" only catches that one spelling.
    await expect(stats.getByTestId('stat-label')).toHaveText([
      'Active Days',
      'This Month',
      'Longest Streak',
    ])
  })

  // ── The run in the header ─────────────────────────────────

  // The header carries a phone copy and a desktop copy of the chip and CSS shows one of
  // them, so "it is in the page" proves nothing here: a wrapper left at `hidden` passes
  // that and shows nobody their run. Exactly one, and visible, at each width. This is the
  // only place the run is said now, so nothing else would notice it missing.
  for (const [where, viewport] of [
    ['a phone', { width: 360, height: 800 }],
    ['a desktop window', { width: 1200, height: 800 }],
  ] as const) {
    test(`should show the run in the header from two days in a row, on ${where}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)

      // Through the first day's door, which is the same road at both widths, opens today's
      // sheet on the form and leaves the first activity logged for today.
      await page.locator('[data-testid="first-day-door"]:visible').click()
      await daySheetTakesPresses(page)
      await page.getByTestId('quicklog-new-activity-input').fill('Read')
      await page.getByTestId('quicklog-add-activity').click()
      await page.getByTestId('quicklog-done-button').click()

      // One day is not a run yet, so nothing at either width. Today is waited for first:
      // a count of nothing read before the day is drawn as done would pass for any pill.
      const chip = page.locator('[data-testid="streak-chip"]:visible')
      await expect(page.locator('[data-testid="today-tile"]:visible')).toHaveClass(/bg-emerald-700/)
      await expect(page.getByTestId('streak-chip')).toHaveCount(0)

      // Yesterday as well makes two in a row, and the run is there. Written as the next
      // page starts, not into this one: Daylo writes its state when the page is left, and
      // that write would put back the days without yesterday.
      // What is saved has to be there to add to; said here, where a failure can say so,
      // because an error inside the next page's script would only show as a missing pill.
      await expect
        .poll(() => page.evaluate(() => localStorage.getItem('simple-calendar-storage')), {
          message: 'nothing saved under simple-calendar-storage after logging today',
        })
        .not.toBeNull()
      await page.addInitScript(() => {
        const key = 'simple-calendar-storage'
        const raw = localStorage.getItem(key)
        if (raw === null) return
        const saved = JSON.parse(raw)
        if (saved.state.logs.some((log: { id: string }) => log.id === 'yesterday')) return
        const day = new Date()
        day.setDate(day.getDate() - 1)
        const date = [
          day.getFullYear(),
          String(day.getMonth() + 1).padStart(2, '0'),
          String(day.getDate()).padStart(2, '0'),
        ].join('-')
        saved.state.logs.push({
          id: 'yesterday',
          activityId: saved.state.activities[0].id,
          date,
          completed: true,
          createdAt: date,
        })
        localStorage.setItem(key, JSON.stringify(saved))
      })
      await page.reload()
      await expect(chip).toHaveCount(1)
      await expect(chip).toHaveText('2 days')
    })
  }

  test('should not show statistics when no activities exist', async ({ page }) => {
    await expect(page.getByText('Statistics')).not.toBeVisible()
  })

  // ── Data Persistence ──────────────────────────────────────

  test('should persist activities across page reloads', async ({ page }) => {
    await createActivity(page, 'Persistent Activity')

    await expect(
      page.getByTestId('activity-item').filter({ hasText: 'Persistent Activity' })
    ).toBeVisible()

    // Reload the page
    await page.reload()

    // Activity should still be there
    await expect(
      page.getByTestId('activity-item').filter({ hasText: 'Persistent Activity' })
    ).toBeVisible()
  })

  test('should persist activity logs across page reloads', async ({ page }) => {
    await aDayGoneByIsFirst(page)
    await createActivity(page, 'Logged Activity')

    // Log activity for a day
    await openYearView(page)
    const dayCell = page.getByTestId('day-cell').first()
    await dayCell.click()
    await daySheetTakesPresses(page)

    const checkbox = page.getByTestId('quicklog-activity-checkbox').first()
    await checkbox.click()

    const doneButton = page.getByTestId('quicklog-done-button')
    await doneButton.click()

    // Verify heatmap
    await expect(dayCell).toHaveClass(/bg-emerald/)

    // Reload, which lands on the month, and go back to the year the heatmap is in
    await page.reload()
    await openYearView(page)

    // Heatmap color should persist
    const dayCellAfterReload = page.getByTestId('day-cell').first()
    await expect(dayCellAfterReload).toHaveClass(/bg-emerald/)
  })

  // ── Export ────────────────────────────────────────────────

  test('should open export modal from dropdown menu', async ({ page }) => {
    await openSettings(page)
    await page.getByTestId('settings-export').click()

    // Export modal should be visible
    await expect(page.getByText('Export Your Data')).toBeVisible()
    // By role, not by text: 'JSON' also matches the Export JSON button, and what this
    // test means to assert is that both formats are offered.
    await expect(page.getByRole('radio', { name: /json/i })).toBeVisible()
    await expect(page.getByRole('radio', { name: /csv/i })).toBeVisible()
  })

  test('should show empty data warning in export modal', async ({ page }) => {
    await openSettings(page)
    await page.getByTestId('settings-export').click()

    await expect(page.getByText('No data to export')).toBeVisible()
  })

  // ── Import ────────────────────────────────────────────────

  test('should open import from settings', async ({ page }) => {
    await openSettings(page)

    await page.getByTestId('settings-import').click()

    await expect(page.getByText('Drop your backup file here')).toBeVisible()
  })

  // ── Accessibility ─────────────────────────────────────────

  test('should have skip-to-content link', async ({ page }) => {
    const skipLink = page.getByText('Skip to main content')
    // Skip link is sr-only by default
    await expect(skipLink).toBeAttached()
  })

  test('should have proper ARIA labels on navigation buttons', async ({ page }) => {
    await createActivity(page, 'Test')
    await openYearView(page)
    await expect(page.getByLabel('Previous year')).toBeVisible()
    await expect(page.getByLabel('Next year')).toBeVisible()
    await expect(page.getByLabel('Go to today')).toBeVisible()
  })

  test('should have legend for activity levels', async ({ page }) => {
    await openYearView(page)
    await expect(page.getByText('Less')).toBeVisible()
    await expect(page.getByText('More')).toBeVisible()
  })
})

// ── The engine the app actually runs on ───────────────────

// Tagged @webkit so it runs in that project too. These are here rather than among the
// Chromium tests because what they guard does not show up in Chromium: in 1.1.3 a day
// cell asked to be the height of its grid row while the row was sized from its content,
// and WebKit fed the hovered cell's scaled box back into that row. Measured in WebKitGTK
// 4.1 at the time: the cell went from 18x24 to 19x158 and its week column from 18x170 to
// 18x1032, filling the window and pushing the rest of the year behind it.
//
// The grid is what is asserted now. The old test measured the cell's grandparent, which
// was the week column of a layout that no longer exists; the continuous heatmap has no
// element per week, because the columns are grid tracks. What must never change is the
// geometry around the cell, and the last cell of the year is where any of it would show.
test.describe('year view under the pointer @webkit', () => {
  test('hovering a day moves nothing', async ({ page }) => {
    await page.goto('/')
    await createActivity(page, 'Read')
    await openYearView(page)

    const cells = page.getByTestId('day-cell')
    const grid = page.getByRole('group', { name: /activity calendar/i })
    const last = cells.last()
    await expect(last).toBeVisible()

    const [gridBefore, lastBefore] = [await grid.boundingBox(), await last.boundingBox()]

    await cells.nth(100).hover()
    await expect(page.getByTestId('heatmap-tooltip')).toBeVisible()

    const [gridAfter, lastAfter] = [await grid.boundingBox(), await last.boundingBox()]
    expect(gridAfter).toEqual(gridBefore)
    expect(lastAfter).toEqual(lastBefore)
  })

  // A keyboard user has to be able to see where they are. This could not be measured in
  // the PyGObject harness: a GTK window that the window manager never focuses reports
  // document.hasFocus() false, and then no focus selector can match, so the question was
  // moved here where the browser really has focus.
  test('arrowing through the year draws a ring and says the day', async ({ page }) => {
    await page.goto('/')
    await createActivity(page, 'Read')
    await openYearView(page)

    const first = page.getByTestId('day-cell').first()
    await first.focus()
    await page.keyboard.press('ArrowDown')

    const focused = page.locator('[data-testid="day-cell"]:focus')
    await expect(focused).toHaveCount(1)

    // The ring is a box-shadow rather than an outline or a transform, so that is what is
    // asked for. "none" would mean a keyboard user sees nothing at all.
    const shadow = await focused.evaluate((el) => getComputedStyle(el).boxShadow)
    expect(shadow).not.toBe('none')

    // And the same tooltip the pointer gets, or the grid says nothing to them.
    await expect(page.getByTestId('heatmap-tooltip')).toBeVisible()
  })

  test('the grid is a single tab stop', async ({ page }) => {
    await page.goto('/')
    await createActivity(page, 'Read')
    await openYearView(page)

    const stops = page.locator('[data-testid="day-cell"][tabindex="0"]')
    await expect(stops).toHaveCount(1)
  })
})

const SAMPLE_BACKUP = JSON.stringify({
  version: '1.1.3',
  exportedAt: '2026-09-10T00:00:00.000Z',
  activities: Array.from({ length: 8 }, (_, i) => ({
    id: `a${i}`,
    name: `Habit ${i}`,
    color: '#10B981',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  })),
  logs: Array.from({ length: 30 }, (_, i) => ({
    id: `l${i}`,
    activityId: 'a0',
    date: `2026-09-${String((i % 28) + 1).padStart(2, '0')}`,
    completed: true,
    createdAt: '2026-09-01T00:00:00.000Z',
  })),
})

async function openImportWithFile(page: import('@playwright/test').Page) {
  await openSettings(page)
  await page.getByTestId('settings-import').click()
  await page.setInputFiles('input[type="file"]', {
    name: 'daylo-backup-2026-09-10.json',
    mimeType: 'application/json',
    buffer: Buffer.from(SAMPLE_BACKUP),
  })
  // Waits for the button itself, not for the footer's test id. Waiting for the footer
  // made these fail against the old layout because the element did not exist, which
  // looks like the guard working and is not: it would have passed a broken layout that
  // happened to keep the test id. The button exists either way; where it sits is the
  // thing under test.
  await expect(importButton(page)).toBeAttached()
}

function importButton(page: import('@playwright/test').Page) {
  return page.getByRole('dialog').getByRole('button', { name: /import data/i })
}

test.describe('modal actions', () => {
  test('the import button is on screen on a short window', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 600 })
    await page.goto('/')
    await openImportWithFile(page)

    const button = importButton(page)
    await expect(button).toBeInViewport()

    const box = await button.boundingBox()
    const viewport = page.viewportSize()!
    expect(viewport.height - (box!.y + box!.height)).toBeGreaterThanOrEqual(24)
  })

  test('the import button keeps its margin on a laptop window', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.goto('/')
    await openImportWithFile(page)

    const button = importButton(page)
    const box = await button.boundingBox()
    const viewport = page.viewportSize()!
    expect(viewport.height - (box!.y + box!.height)).toBeGreaterThanOrEqual(24)
  })
})

// ── Month cards on a narrow phone ─────────────────────────

/**
 * A year whose numbers are as wide as they ever get: a fully completed month reads
 * "28/28 · 100%", which is the widest the header has to hold. Seeding beats clicking here
 * because the test is about a width, not about the flow that produces it.
 */
async function seedFullYear(page: import('@playwright/test').Page) {
  // Daylo opens on today, so the clock decides which year is on screen. Pinned to 2026,
  // the year the logs below are in, or from January 2027 this would draw an empty year.
  // Only Date is pinned: timers and animations run as they would.
  await page.clock.setFixedTime(new Date('2026-11-13T12:00:00'))
  // addInitScript, not evaluate-then-reload: the store persists through a deferred write,
  // so its own empty state can land on top of a seed written after the app has started.
  // This runs before any app code does, and the app finds the data already there.
  await page.addInitScript(() => {
    const logs = []
    for (let day = 1; day <= 28; day++) {
      const date = `2026-02-${String(day).padStart(2, '0')}`
      logs.push({ id: `l${day}`, activityId: 'a1', date, completed: true, createdAt: date })
    }
    localStorage.setItem(
      'simple-calendar-storage',
      JSON.stringify({
        state: {
          activities: [
            {
              id: 'a1',
              name: 'Read',
              color: '#10B981',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          logs,
        },
        version: 0,
      })
    )
  })
  await page.goto('/')
  await openYearView(page)
  await page.waitForSelector('[data-testid="month-card"]')
}

test.describe('month cards on a narrow phone', () => {
  // 360 is the narrowest phone Daylo is expected on, and the one where this broke: the
  // figures wrapped to a second line and ran into the month name, which reads as two
  // overlapping labels rather than one heading.
  //
  // Every card is checked, not the first: the first is January, which in this seed reads
  // "0/31 · 0%" and fits anywhere. The card that breaks is the full one, and asserting on
  // all twelve means the test does not depend on knowing which that is.
  for (const width of [360, 390]) {
    test(`month card headers stay on one line at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await seedFullYear(page)

      const headers = page.getByTestId('month-card-header')
      await expect(headers).toHaveCount(12)

      for (let i = 0; i < 12; i++) {
        const header = headers.nth(i)
        const nameBox = await header.getByTestId('month-card-name').boundingBox()
        const statsBox = await header.getByTestId('month-card-stats').boundingBox()
        const label = await header.getByTestId('month-card-name').textContent()

        // A wrap shows up as a taller box, a collision as two different centres.
        expect(statsBox!.height, `${label} wrapped`).toBeLessThan(20)
        expect(
          Math.abs(nameBox!.y + nameBox!.height / 2 - (statsBox!.y + statsBox!.height / 2)),
          `${label} is off the line`
        ).toBeLessThanOrEqual(2)
      }
    })
  }
})

// ── Opening again ─────────────────────────────────────────

test.describe('opening Daylo again on a phone', () => {
  test.use({ viewport: { width: 360, height: 800 } })

  // One tap on Year, or one sideways swipe without meaning to, used to be where every
  // launch after it opened: twelve cards with no Today bar and no obvious way to tick
  // today off. Last month as well, so the bar is looked for in the month that is today's.
  test('comes back on this month, with the Today bar, after leaving it on the year', async ({
    page,
  }) => {
    // A November, so last month is in the same year. Run in January on the real clock,
    // Previous month went to the December before and the year it opened was not this one.
    await page.clock.setFixedTime(new Date('2026-11-13T12:00:00'))
    // Seeded only when nothing is there: an init script runs again on the reload, and an
    // unconditional one would put back a state without a view and hide the very write
    // this test is about.
    await page.addInitScript(() => {
      if (localStorage.getItem('simple-calendar-storage')) return
      localStorage.setItem(
        'simple-calendar-storage',
        JSON.stringify({
          state: {
            activities: [
              {
                id: 'a1',
                name: 'Read',
                color: '#10B981',
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z',
              },
            ],
            logs: [],
            reminderOffered: true,
          },
          version: 0,
        })
      )
    })
    await page.goto('/')
    await expect(page.getByTestId('log-today-bar')).toBeVisible()

    await page.getByRole('button', { name: 'Previous month' }).click()
    await expect(page.getByTestId('log-today-bar')).toHaveCount(0)
    await openYearView(page)

    await page.reload()

    await expect(page.getByRole('button', { name: 'Month', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await expect(page.getByTestId('log-today-bar')).toBeInViewport()
  })
})

// ── Touch ────────────────────────────────────────────────

// Tagged @webkit as well: the ring depends on an engine heuristic, and the year grid
// has already shown that Chromium and WebKit do not agree about what raises it.
test.describe('the view toggle on a touch screen @webkit', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  /**
   * The button's own shadow once nothing is moving.
   *
   * Read as a string and compared against the resting state rather than matched against a
   * colour: Tailwind 4 writes these in oklab, so a regex for the emerald rgb triple can
   * never match and a test built on one passes whatever the ring does. The wait is not
   * decoration either, because the ring grows through a 150ms transition and measuring
   * during it returns a fraction of a pixel.
   */
  async function shadowOf(page: import('@playwright/test').Page, name: string) {
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.playState !== 'running')
    )
    return page
      .getByRole('button', { name, exact: true })
      .evaluate((el) => getComputedStyle(el).boxShadow)
  }

  // Measured on the button that is already selected. Daylo opens on the month, so tapping
  // Month changes nothing about the selection and the only thing that can move the shadow
  // is the focus ring. Tapping Year would also swap which button carries shadow-sm, and
  // the test would be reading that instead.
  //
  // Reported from a real phone: tapping the toggle painted the green focus ring and left
  // it there. Swiping to the other view then moved the selection but not the ring, so two
  // buttons were highlighted at once, one of them the view you had just left.
  test('tapping it leaves no ring behind', async ({ page }) => {
    await page.goto('/')
    const resting = await shadowOf(page, 'Month')

    await page.getByRole('button', { name: 'Month', exact: true }).tap()

    expect(await shadowOf(page, 'Month')).toBe(resting)
  })

  // The other half of the same rule: a keyboard still has to be able to see where it is.
  // Tabbed to, not focused by script. WebKit does not treat a focus() call as keyboard
  // work, which is exactly what the year grid ran into, so a test that used one would be
  // asking a different question than the one a person asks with their hands.
  test('but the keyboard still gets one', async ({ page }) => {
    await page.goto('/')
    const resting = await shadowOf(page, 'Month')

    const month = page.getByRole('button', { name: 'Month', exact: true })
    for (
      let press = 0;
      press < 12 && !(await month.evaluate((el) => el === document.activeElement));
      press++
    ) {
      await page.keyboard.press('Tab')
    }
    await expect(month).toBeFocused()

    expect(await shadowOf(page, 'Month')).not.toBe(resting)
  })
})

// ── The reminder sheet on a phone ─────────────────────────

/**
 * The sheet exists only in the Android build, so the browser is told it is one. isTauri()
 * reads a single global and invoke() goes straight to another, which is the whole of what
 * has to be faked: everything below this line is the app's own code, in a real engine, at
 * the size of the phone that reported these two bugs.
 */
async function openTheReminderSheet(
  page: import('@playwright/test').Page,
  {
    enabled,
    exactAlarms = { requested: true, allowed: false, sdk: 34 },
    holdExactAlarms = false,
  }: {
    enabled: boolean
    /**
     * What the native side answers about exact alarms: whether the installed package asks
     * for them, whether the phone allows it, and its API level. The default is the APK on a
     * phone that has not allowed "Alarms & reminders", which is where Android 14 and up
     * start.
     */
    exactAlarms?: { requested: boolean; allowed: boolean; sdk: number }
    /**
     * Keep that answer back until the test calls `window.__answerExactAlarms()`, to see
     * what the screen says while the phone has not answered.
     */
    holdExactAlarms?: boolean
  }
) {
  await page.addInitScript(
    ({ on, exact, hold }) => {
      let release: () => void = () => {}
      const answered = hold
        ? new Promise<void>((resolve) => (release = resolve))
        : Promise.resolve()
      Object.assign(window, {
        isTauri: true,
        __answerExactAlarms: () => release(),
        __TAURI_INTERNALS__: {
          invoke: (command: string) =>
            command === 'exact_alarms'
              ? answered.then(() => exact)
              : Promise.resolve(
                  command === 'reminders_available' ||
                    command === 'plugin:notification|is_permission_granted'
                ),
        },
      })
      // The plugin's isPermissionGranted looks at window.Notification.permission first and
      // only asks the native side when it reads 'default'. A headless browser says 'denied',
      // which would have the app turn the reminder off on the way in and render the sheet
      // in the wrong state. A phone that has been granted the permission says granted.
      Object.defineProperty(window, 'Notification', {
        configurable: true,
        value: { permission: 'granted' },
      })
      localStorage.setItem(
        'simple-calendar-storage',
        JSON.stringify({
          state: {
            activities: [
              {
                id: 'a1',
                name: 'Read',
                color: '#10B981',
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z',
              },
            ],
            logs: [],
            yearMode: 'all',
            reminderEnabled: on,
            reminderHour: 19,
            reminderMinute: 0,
            // Or the one-time offer opens on top of the sheet and takes the taps.
            reminderOffered: true,
          },
          version: 0,
        })
      )
    },
    { on: enabled, exact: exactAlarms, hold: holdExactAlarms }
  )

  await page.goto('/')
  await openSettings(page)
  await expect(page.getByTestId('reminder-switch')).toBeVisible()
  // The surface slides in; measuring through that returns a fraction of where things land.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
}

test.describe('the reminder sheet on a phone', () => {
  test.use({ viewport: { width: 412, height: 820 }, hasTouch: true })

  const ringOf = (page: import('@playwright/test').Page) =>
    page.getByTestId('reminder-time').evaluate((el) => getComputedStyle(el).boxShadow)

  /**
   * Reported from a phone: after tapping "Change ›" the time box kept a green ring, the
   * same complaint the Year and Month buttons drew once before.
   *
   * The cause is not the one that was fixed then. The row already asked for
   * :focus-visible, but the thing focused is an input[type=time], and Chromium treats a
   * control you could type into as always focus-visible whether it was tapped or tabbed
   * to. Measured side by side in this engine: after a tap the input matches
   * :focus-visible and a button does not.
   */
  test('tapping the time leaves no ring behind', async ({ page }) => {
    await openTheReminderSheet(page, { enabled: true })
    const resting = await ringOf(page)

    await page.getByTestId('reminder-time').tap()
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.playState !== 'running')
    )

    expect(await ringOf(page)).toBe(resting)
  })

  /**
   * The half a tap alone cannot reach. Tapping the row opens Android's own time picker,
   * which takes the screen and hands focus back to the input when it closes — and focus
   * handed back by the platform is not a pointer event. An implementation that asked "did
   * a pointer cause this focus?" would light the ring the moment the picker closed, which
   * is the same bug arriving one step later. Asking what the person last did instead
   * survives the round trip.
   */
  test('nor after the picker hands focus back', async ({ page }) => {
    await openTheReminderSheet(page, { enabled: true })
    const resting = await ringOf(page)

    await page.getByTestId('reminder-time').tap()
    await page.getByTestId('reminder-time').evaluate((el: HTMLInputElement) => {
      el.blur()
      el.focus()
    })
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.playState !== 'running')
    )

    expect(await ringOf(page)).toBe(resting)
  })

  test('but the keyboard still gets one', async ({ page }) => {
    await openTheReminderSheet(page, { enabled: true })
    const resting = await ringOf(page)

    // Tabbed to, not focused by script: a focus() call would show the ring under any
    // implementation, including the one that was wrong. The sheet does not take focus
    // when it opens; the first Tab brings the focus into it, and the rest walk it.
    const time = page.getByTestId('reminder-time')
    for (
      let press = 0;
      press < 80 && !(await time.evaluate((el) => el === document.activeElement));
      press++
    ) {
      await page.keyboard.press('Tab')
    }
    await expect(time).toBeFocused()

    expect(await ringOf(page)).not.toBe(resting)
  })

  /**
   * Reported from the same phone: "Stop reminders" sat flush against the gesture bar with
   * no air at all. The sheet reaches the bottom edge of the screen by design, and a phone
   * on gesture navigation keeps a strip down there for its own bar.
   *
   * The inset is set through the devtools protocol rather than described, so this measures
   * the same arithmetic a phone does. Without an override the engine reports zero, which
   * is the other half of the fix: nothing may move on a desktop.
   */
  test('clears the system bar at the bottom of the screen', async ({ page, context }) => {
    await openTheReminderSheet(page, { enabled: true })
    // Whatever is fixed to the viewport has to keep itself clear of the system's own strip,
    // because it sits outside the wrapper that does that for the rest of the app.
    const surface = page.getByTestId('settings-scroller')
    const padding = () => surface.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom))

    const resting = await padding()

    const devtools = await context.newCDPSession(page)
    await devtools.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 34 } })

    // The difference and not the total: how much air the surface wants under its last row
    // is a decision that may change, and what must not change is that the system's strip
    // is added to it rather than eaten into. Zero without an override is the other half of
    // the fix, which is that nothing moves on a desktop.
    expect(await padding()).toBe(resting + 34)

    // And the arithmetic has to reach the last row, which on a phone is only on screen
    // once the list has been scrolled all the way down. That is where the complaint came
    // from: the thing you press last, sitting flush against the bar.
    await page.getByTestId('settings-surface').evaluate((el) => el.scrollTo(0, el.scrollHeight))
    const last = page.getByTestId('settings-feedback')
    const box = (await last.boundingBox())!
    const viewport = page.viewportSize()!
    expect(viewport.height - (box.y + box.height)).toBeGreaterThanOrEqual(34)
  })

  /**
   * What each build says under the time, decided by what the installed package asks for,
   * which the fake above answers in place of the phone.
   *
   * The APK asks for exact alarms, and on a phone that has not allowed them the person is
   * told the reminder can be late and offered the phone's screen.
   */
  test('offers the phone screen to somebody who has not allowed exact alarms', async ({ page }) => {
    await openTheReminderSheet(page, { enabled: true })

    const details = page.getByTestId('reminder-details')
    await expect(details).toContainText(
      'Android may send this an hour or more late, unless Daylo is allowed to remind you on time.'
    )
    await expect(page.getByTestId('reminder-exact')).toBeVisible()
    await expect(page.getByTestId('reminder-exact')).toContainText('Allow on-time reminders')
    await expect(details).not.toContainText('Android picks the exact moment')
  })

  /**
   * The Google Play build does not ask for them. Android does not list it on its "Alarms &
   * reminders" screen, so there is one line and nothing to press, whatever the phone would
   * have said about the permission.
   *
   * The answer is held back first, because the line has to come from the answer and not
   * be there by default: until the phone answers, nothing about timing is said at all.
   */
  test('says it arrives around the time, and offers nothing, in the Play build', async ({
    page,
  }) => {
    await openTheReminderSheet(page, {
      enabled: true,
      exactAlarms: { requested: false, allowed: false, sdk: 34 },
      holdExactAlarms: true,
    })

    const details = page.getByTestId('reminder-details')
    await expect(page.getByTestId('reminder-time')).toBeVisible()
    await expect(details).not.toContainText('Android picks the exact moment')
    await expect(details).not.toContainText('late')
    await expect(page.getByTestId('reminder-exact')).toHaveCount(0)

    await page.evaluate(() =>
      (window as unknown as { __answerExactAlarms: () => void }).__answerExactAlarms()
    )

    await expect(details).toContainText(
      'It arrives around this time. Android picks the exact moment.'
    )
    await expect(page.getByTestId('reminder-exact')).toHaveCount(0)
    await expect(details).not.toContainText('an hour or more late')
  })
})

// ── A window that is not tall ─────────────────────────────

/**
 * Reported from a Linux desktop: with eight activities and a full year, "By activity"
 * showed three rows and half of a fourth and the rest could not be reached. The panel on
 * the right was cut in the same place.
 *
 * The first version of these tests scrolled with window.scrollTo and passed everywhere,
 * in Chromium, in WebKit and in the real app under WebKitGTK. They were asking the wrong
 * question. What the person does is turn a wheel, and that is a different path: scrollTo
 * moves the viewport directly, while a wheel is delivered to whatever box is under the
 * pointer and only reaches the viewport by chaining out of it. The body was a scrolling
 * box with nothing to scroll and chaining switched off, so the wheel moved nothing while
 * the scrollbar and scrollTo both worked — which is exactly what was reported, once the
 * report was read closely enough: "it only scrolls if I grab it and drag it".
 *
 * So these turn a wheel, from three places, at the size it was reported at.
 */
async function seedYear(
  page: import('@playwright/test').Page,
  {
    activities: count,
    view,
    mode,
  }: { activities: number; view: 'year' | 'month'; mode: 'all' | 'byActivity' }
) {
  await page.addInitScript(
    ({ count, mode }) => {
      const activities = Array.from({ length: count }, (_, i) => ({
        id: `a${i}`,
        name:
          ['Read', 'Exercise', 'Meditate', 'Walk', 'Write', 'Water', 'Stretch', 'Sleep early'][i] ??
          `Activity ${i}`,
        color: [
          '#10B981',
          '#3B82F6',
          '#F59E0B',
          '#8B5CF6',
          '#EF4444',
          '#06B6D4',
          '#EC4899',
          '#84CC16',
        ][i % 8],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }))
      const logs = []
      for (const activity of activities) {
        for (let month = 1; month <= 9; month++) {
          for (let day = 1; day <= 28; day += 2) {
            const date = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
            logs.push({
              id: `${activity.id}-${date}`,
              activityId: activity.id,
              date,
              completed: true,
              createdAt: date,
            })
          }
        }
      }
      localStorage.setItem(
        'simple-calendar-storage',
        JSON.stringify({
          state: {
            activities,
            logs,
            yearMode: mode,
            reminderEnabled: false,
            reminderHour: 21,
            reminderMinute: 0,
            reminderOffered: true,
          },
          version: 0,
        })
      )
    },
    { count, mode }
  )
  // Daylo opens on today, so the clock decides which month and year are on screen: the
  // end of September 2026, the last month the logs above reach. Without it the month view
  // opened on an empty November, and from 2027 the year on an empty year. Only Date is
  // pinned: timers and animations run as they would.
  await page.clock.setFixedTime(new Date('2026-09-30T12:00:00'))
  await page.goto('/')
  await page.waitForSelector('#main-content')
  // Daylo always opens on the month, so the year is reached the way a person reaches it.
  if (view === 'year') await openYearView(page)
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
}

/**
 * Before any of the tests below can mean anything, the browser running them has to be
 * able to deliver a wheel event at all. This asks, on a page with nothing of ours on it.
 *
 * It is here because the alternative is worse: a browser that silently ignores
 * page.mouse.wheel would fail every test below for a reason that has nothing to do with
 * Daylo, and somebody would go looking in the app for it.
 */
test.describe('the wheel, before anything else @webkit', () => {
  test('turns in this browser', async ({ page }) => {
    await page.setContent('<div style="height:4000px">tall</div>')
    await page.mouse.move(400, 300)
    await page.mouse.wheel(0, 300)
    await page.waitForTimeout(300)

    const scrolled = await page.evaluate(() => Math.round(window.scrollY))

    expect(scrolled, `this browser moved ${scrolled}px for a 300px wheel turn`).toBeGreaterThan(0)
  })
})

test.describe('a window that is not tall @webkit', () => {
  test.use({ viewport: { width: 1200, height: 835 } })

  /**
   * Turn the wheel from a point, then report what is left below the fold. The point
   * matters: a wheel goes to the box under the pointer, and the heat strips are scrolling
   * boxes of their own.
   */
  async function wheelFrom(page: import('@playwright/test').Page, x: number, y: number) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.mouse.move(x, y)
    for (let turn = 0; turn < 10; turn++) {
      await page.mouse.wheel(0, 300)
    }
    await page.waitForTimeout(300)
    return page.evaluate(() => {
      const root = document.documentElement
      const main = document.querySelector('#main-content')!.getBoundingClientRect()
      return {
        scrolledTo: Math.round(window.scrollY),
        couldScrollTo: root.scrollHeight - window.innerHeight,
        contentBottom: Math.round(main.bottom),
        cutOffBy: Math.max(0, Math.round(main.bottom - window.innerHeight)),
      }
    })
  }

  // Over a heat strip, which is the half of the window a person's pointer is most likely
  // to be over, and the one box on the page that scrolls in its own right.
  test('the wheel reaches the bottom of the year by activity', async ({ page }) => {
    await seedYear(page, { activities: 8, view: 'year', mode: 'byActivity' })

    const seen = await wheelFrom(page, 400, 300)

    expect(seen.cutOffBy, JSON.stringify(seen)).toBe(0)
  })

  test('and from over the panel on the right', async ({ page }) => {
    await seedYear(page, { activities: 8, view: 'year', mode: 'byActivity' })

    const seen = await wheelFrom(page, 1100, 400)

    expect(seen.cutOffBy, JSON.stringify(seen)).toBe(0)
  })

  test('and from the header, where nothing scrolls at all', async ({ page }) => {
    await seedYear(page, { activities: 8, view: 'year', mode: 'byActivity' })

    const seen = await wheelFrom(page, 600, 20)

    expect(seen.cutOffBy, JSON.stringify(seen)).toBe(0)
  })

  // Both columns were cut, so this was never about one view.
  test('the whole year, and the whole month, are reachable too', async ({ page }) => {
    await seedYear(page, { activities: 8, view: 'year', mode: 'all' })
    expect((await wheelFrom(page, 400, 300)).cutOffBy).toBe(0)
  })

  test('the month as well', async ({ page }) => {
    await seedYear(page, { activities: 8, view: 'month', mode: 'all' })
    expect((await wheelFrom(page, 400, 300)).cutOffBy).toBe(0)
  })

  // The row that was reported by name, looked for the way a person looks for it.
  test('and the last activity row is on screen after turning the wheel', async ({ page }) => {
    await seedYear(page, { activities: 8, view: 'year', mode: 'byActivity' })
    await wheelFrom(page, 400, 300)

    await expect(page.getByTestId('activity-row-All')).toBeInViewport({ ratio: 0.9 })
  })

  // The rule the clipping is there for in the first place: a view swiped sideways on a
  // phone must not leave the page scrollable across.
  test('and nothing can be scrolled sideways', async ({ page }) => {
    await seedYear(page, { activities: 8, view: 'year', mode: 'byActivity' })

    const sideways = await page.evaluate(() => {
      const root = document.documentElement
      return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth }
    })

    expect(sideways.scrollWidth).toBeLessThanOrEqual(sideways.clientWidth)
  })
})

// ── Writing from the menu ─────────────────────────────────

/**
 * In a browser this is the only way to say anything. The band that used to invite people
 * on its own is gone, and the question with stars that replaced it in the app needs a
 * platform a browser does not have, so "Send feedback" is it.
 *
 * Which makes this the whole of that piece a browser can see, and the reason the test
 * stayed when the four around it went.
 */
test.describe('writing from the menu @webkit', () => {
  test('is offered at any time', async ({ page }) => {
    await page.goto('/')
    await openSettings(page)

    await expect(page.getByTestId('settings-feedback')).toBeVisible()
  })
})

// ── The check-in, where it does not exist ─────────────────

/**
 * In a browser there is no check-in at all, and this is what says so.
 *
 * The sheet only exists where `checkin_fields` answers, which is desktop and Android, so
 * everything else about it is covered by unit tests and by hand on a device. What a
 * browser can prove is the absence, and the absence is the promise: the demo and the
 * self-hosted Docker build have no code path that sends anything, on top of a CSP that
 * would refuse it.
 */
/**
 * A store past the invitation gate, with the day sheet reachable. It used to sit with
 * the band that invited people to write, and went with it; these check-in tests were
 * calling it from here all along, which the deletion did not notice because e2e/ is
 * not under tsc and only Playwright ever sees a missing name.
 *
 * Unchanged otherwise: same seeding, same twenty days.
 */
async function seedPastTheGate(
  page: import('@playwright/test').Page,
  { firstOpenedAt }: { firstOpenedAt: 'today' | 'yesterday' }
) {
  await page.addInitScript((when) => {
    const day = (back: number) => {
      const d = new Date()
      d.setDate(d.getDate() - back)
      return [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, '0'),
        String(d.getDate()).padStart(2, '0'),
      ].join('-')
    }
    // Twenty days of use, one record each, which clears the gate several times over.
    // These tests are about where the band sits and how it goes away, not about the
    // threshold, so they are seeded well past it on purpose; the threshold itself is
    // pinned day by day in the unit tests.
    const logs = Array.from({ length: 20 }, (_, i) => ({
      id: `l${i}`,
      activityId: 'a1',
      date: day(20 - i),
      completed: true,
      createdAt: day(20 - i),
    }))
    localStorage.setItem(
      'simple-calendar-storage',
      JSON.stringify({
        state: {
          activities: [
            {
              id: 'a1',
              name: 'Read',
              color: '#10B981',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          logs,
          yearMode: 'all',
          reminderEnabled: false,
          reminderHour: 21,
          reminderMinute: 0,
          reminderOffered: true,
          firstOpenedAt: when === 'today' ? day(0) : day(1),
          feedbackInviteSeen: false,
        },
        version: 0,
      })
    )
  }, firstOpenedAt)
  await page.goto('/')
  await page.waitForSelector('[data-testid="month-title-button"]')
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
}

/**
 * Open today, tick it, close the sheet — which is when the band is allowed to appear.
 * Today by its own label rather than the first cell in the grid: the first cell is the
 * tail of the previous month, and the bar that says "Today" is only drawn on a phone.
 */
async function tickADay(page: import('@playwright/test').Page) {
  const d = new Date()
  const today = [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
  await page.getByRole('button', { name: new RegExp(`^${today},`) }).click()
  await daySheetTakesPresses(page)
  await page.getByTestId('quicklog-activity-checkbox').first().click()
  await page.getByTestId('quicklog-done-button').click()
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
}

test.describe('the check-in in a browser @webkit', () => {
  test('is not in the menu', async ({ page }) => {
    await seedPastTheGate(page, { firstOpenedAt: 'yesterday' })

    await openSettings(page)

    await expect(page.getByTestId('checkin-switch')).toHaveCount(0)
    // The one next to it is there, so this is not passing because nothing opened.
    await expect(page.getByTestId('settings-feedback')).toBeVisible()
  })

  // Daylo does not ask about the check-in on any platform any more: the switch is in the
  // menu and that is the whole of it. This watches the moment a question would have been
  // put, which is the one that closes the day sheet.
  //
  // What proves the moment happened used to be the invitation band appearing. The band is
  // gone, so the proof is the record the tick left: without something positive here, this
  // would be an absence asserted after a gesture that might never have run.
  test('nothing asks when the day sheet closes on a later day', async ({ page }) => {
    await seedPastTheGate(page, { firstOpenedAt: 'yesterday' })

    await tickADay(page)

    const marked = await page.evaluate(
      () => JSON.parse(localStorage.getItem('simple-calendar-storage')!).state.logs.length
    )
    expect(marked, 'the tick left no record, so the moment never happened').toBeGreaterThan(20)

    await expect(page.getByText(/check-in/i)).toHaveCount(0)
  })
})
