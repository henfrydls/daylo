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

/**
 * The figure's width depends on the font. CI's resolves to DejaVu Sans, wider than the Noto
 * Sans of a desktop here and the Roboto of a phone: forcing it makes the same check fail on
 * any machine the way it fails in CI, and leaves the system font checked as well.
 */
const FONTS = [null, 'DejaVu Sans']
const shownAs = (count: number) => (count - 1 > 99 ? '99+' : `+${count - 1}`)

for (const font of FONTS)
  for (const count of [12, 25, 101]) {
    for (const width of [320, 360]) {
      test(`${count} activities on one day fit the cell at ${width} px${font ? `, in ${font}` : ''}`, async ({
        page,
      }) => {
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
        if (font) await page.addStyleTag({ content: `body { font-family: '${font}' !important; }` })
        const figure = cell.locator('.text-gray-600 .sm\\:hidden')
        await expect(figure).toHaveText(shownAs(count))

        const room = await cell.evaluate((el, padded) => {
          const box = el.getBoundingClientRect()
          const style = getComputedStyle(el)
          const inside = box.right - parseFloat(style.borderRightWidth)
          return padded ? inside - parseFloat(style.paddingRight) : inside
        }, width >= 360)
        const end = await figure.evaluate((el) => el.getBoundingClientRect().right)
        // With room to spare: a figure that only just fits on one machine is a pixel or two
        // from not fitting on the next one's fonts.
        expect(room - end).toBeGreaterThanOrEqual(1)
      })
    }
  }
