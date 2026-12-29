import { addDays } from 'date-fns'
import { formatDate, parseDateString } from '../lib/dates'
import { daysBefore, inWeekOrder, weekStartsOn, type WeekStart } from '../lib/weekStart'
import type { Local } from './types'

/** One day of the drawing's month, as the month in the app would draw it. */
export interface DayCell {
  date: string
  day: number
  inMonth: boolean
  today: boolean
  /** In the month, with something completed: wears the person's done color. */
  done: boolean
  /** The colors of what was completed, three at most. */
  dots: string[]
}

/** The letters of the month's head on a phone, from Sunday, as MonthView has them. */
const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/** The month's dot for an activity that is no longer there, as MonthView draws it. */
const NO_ACTIVITY = '#10B981'

/**
 * The week of today and the two before it, each as eight days: the seven of the week as
 * `from` draws it, and the first day of the next week waiting outside on the right. The
 * strip moved one column is the same weeks drawn from the next day, which is what the
 * drawing shows a week turning into.
 */
export function threeWeeks(
  local: Local,
  from: WeekStart
): { letters: string[]; rows: DayCell[][] } {
  const on = weekStartsOn(from)
  const today = parseDateString(local.today)
  const first = addDays(today, -daysBefore(today, on) - 14)

  const colors = new Map(local.activities.map((activity) => [activity.id, activity.color]))
  const doneOn = new Map<string, string[]>()
  for (const log of local.logs) {
    if (!log.completed) continue
    const day = doneOn.get(log.date) ?? []
    day.push(colors.get(log.activityId) ?? NO_ACTIVITY)
    doneOn.set(log.date, day)
  }

  const week = inWeekOrder(LETTERS, on)
  const rows = [0, 1, 2].map((row) =>
    Array.from({ length: 8 }, (_, column) => {
      const date = addDays(first, row * 7 + column)
      const dateStr = formatDate(date)
      const inMonth = date.getMonth() === today.getMonth()
      const dots = (doneOn.get(dateStr) ?? []).slice(0, 3)
      return {
        date: dateStr,
        day: date.getDate(),
        inMonth,
        today: dateStr === local.today,
        done: inMonth && dots.length > 0,
        dots,
      }
    })
  )
  return { letters: [...week, week[0]], rows }
}

/**
 * The month's width: the room there is, down to a multiple of seven pixels. Each column is
 * then whole pixels and the week, once moved, settles on whole pixels, with sharp text.
 * Worked out here rather than with CSS round(), which the WebViews may not have.
 */
export function weekWidth(room: number): number {
  return Math.floor(room / 7) * 7
}
