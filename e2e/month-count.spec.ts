import { test, expect } from './test'

/**
 * A day with many activities done, on a phone (#324). Beside two dots a two digit "+NN"
 * ran past the padding of a 360 px cell and was cut by a 320 px one. From twelve the phone
 * shows one dot and the exact rest: inside the padding at 360, and inside the cell, uncut,
 * at 320, the narrowest phone, where it may reach into the padding.
 */

const today = new Date()
const pad = (n: number) => String(n).padStart(2, '0')
const TENTH = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-10`

for (const count of [12, 25]) {
  for (const width of [320, 360]) {
    test(`${count} activities on one day fit the cell at ${width} px`, async ({ page }) => {
      await page.addInitScript(
        ({ date, count }) => {
          const activities = Array.from({ length: count }, (_, at) => ({
            id: `a${at}`,
            name: `Habit ${at}`,
            color: '#10B981',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          }))
          const logs = activities.map((a, at) => ({
            id: `l${at}`,
            activityId: a.id,
            date,
            completed: true,
            createdAt: date,
          }))
          localStorage.setItem(
            'simple-calendar-storage',
            JSON.stringify({ state: { activities, logs }, version: 0 })
          )
        },
        { date: TENTH, count }
      )
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/')
      const cell = page.getByRole('button', { name: new RegExp(`^${TENTH},`) })
      await expect(cell).toBeVisible()
      const figure = cell.locator('.text-gray-600 .sm\\:hidden')
      await expect(figure).toHaveText(`+${count - 1}`)

      const room = await cell.evaluate((el, padded) => {
        const box = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        const inside = box.right - parseFloat(style.borderRightWidth)
        return padded ? inside - parseFloat(style.paddingRight) : inside
      }, width >= 360)
      const end = await figure.evaluate((el) => el.getBoundingClientRect().right)
      expect(end).toBeLessThanOrEqual(room)
    })
  }
}
