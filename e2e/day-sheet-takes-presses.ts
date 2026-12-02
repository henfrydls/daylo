import { expect, type Page } from '@playwright/test'

/**
 * The day's sheet ignores presses for a moment after it opens, so that the second click of
 * a double click on a day stays on the day (#215). A person never presses inside it that
 * soon; a script does, so it waits for the sheet to say presses count again.
 */
export async function daySheetTakesPresses(page: Page) {
  await expect(page.getByTestId('quicklog-modal')).toHaveAttribute('data-armed', 'true')
}
