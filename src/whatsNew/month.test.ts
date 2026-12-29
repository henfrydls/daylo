import { describe, it, expect } from 'vitest'
import { threeWeeks, weekWidth } from './month'
import type { Local } from './types'
import type { Activity, ActivityLog } from '../types'

const activity = (id: string, color: string): Activity => ({
  id,
  name: id,
  color,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})

const log = (activityId: string, date: string, completed = true): ActivityLog => ({
  id: `${activityId}-${date}`,
  activityId,
  date,
  completed,
  createdAt: '2026-01-01T00:00:00.000Z',
})

const local = (over: Partial<Local> = {}): Local => ({
  platform: 'web',
  wide: false,
  weekStart: 'sunday',
  doneColor: 'green',
  activities: [],
  logs: [],
  today: '2026-12-29',
  ...over,
})

describe('the three weeks of the drawing', () => {
  it("are the week of today and the two before it, Sunday first, with the next Sunday waiting", () => {
    const { letters, rows } = threeWeeks(local(), 'sunday')
    expect(letters).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S', 'S'])
    expect(rows.map((row) => row.map((cell) => cell.day))).toEqual([
      [13, 14, 15, 16, 17, 18, 19, 20],
      [20, 21, 22, 23, 24, 25, 26, 27],
      [27, 28, 29, 30, 31, 1, 2, 3],
    ])
  })

  // The same weeks seen from Monday are the strip moved one column: what the drawing
  // ends on is the month as it is drawn once Monday is picked.
  it('read from Monday, start one day later, as the app draws them', () => {
    const { letters, rows } = threeWeeks(local(), 'monday')
    expect(letters).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S', 'M'])
    expect(rows[0][0].day).toBe(14)
    expect(rows[2].map((cell) => cell.day)).toEqual([28, 29, 30, 31, 1, 2, 3, 4])
  })

  it('mark today, and the days of another month', () => {
    const { rows } = threeWeeks(local(), 'sunday')
    const all = rows.flat()
    expect(all.filter((cell) => cell.today).map((cell) => cell.date)).toEqual(['2026-12-29'])
    expect(all.filter((cell) => !cell.inMonth).map((cell) => cell.day)).toEqual([1, 2, 3])
  })

  it("are drawn with the person's own days and the colors of their activities", () => {
    const { rows } = threeWeeks(
      local({
        activities: [activity('run', '#F59E0B'), activity('read', '#3B82F6')],
        logs: [
          log('run', '2026-12-15'),
          log('read', '2026-12-15'),
          log('read', '2026-12-16', false),
          log('gone', '2026-12-17'),
        ],
      }),
      'sunday'
    )
    const day = (date: string) => rows.flat().find((cell) => cell.date === date)
    expect(day('2026-12-15')).toMatchObject({ done: true, dots: ['#F59E0B', '#3B82F6'] })
    // A log that is not completed is not a done day.
    expect(day('2026-12-16')).toMatchObject({ done: false, dots: [] })
    // An activity that is no longer there is drawn in the app's own green, as the month does.
    expect(day('2026-12-17')).toMatchObject({ done: true, dots: ['#10B981'] })
  })

  it('draw three dots at most, as a small cell has room for', () => {
    const many = ['a', 'b', 'c', 'd'].map((id) => activity(id, '#000000'))
    const { rows } = threeWeeks(
      local({ activities: many, logs: many.map((a) => log(a.id, '2026-12-22')) }),
      'sunday'
    )
    expect(rows.flat().find((cell) => cell.date === '2026-12-22')?.dots).toHaveLength(3)
  })

  it('leave a day of another month undone, as the month does', () => {
    const { rows } = threeWeeks(
      local({ activities: [activity('run', '#F59E0B')], logs: [log('run', '2027-01-02')] }),
      'sunday'
    )
    expect(rows.flat().find((cell) => cell.date === '2027-01-02')).toMatchObject({
      inMonth: false,
      done: false,
      dots: ['#F59E0B'],
    })
  })

  it('work with nothing stored at all', () => {
    const { rows } = threeWeeks(local(), 'sunday')
    expect(rows.flat().every((cell) => !cell.done && cell.dots.length === 0)).toBe(true)
  })
})

describe("the month's width", () => {
  // A column of whole pixels, so the week settles on whole pixels and its text is sharp.
  it('is the room there is, down to a multiple of seven', () => {
    expect(weekWidth(300)).toBe(294)
    expect(weekWidth(294)).toBe(294)
    expect(weekWidth(300.9)).toBe(294)
    expect(weekWidth(6)).toBe(0)
  })
})
