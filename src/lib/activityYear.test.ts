import { describe, it, expect } from 'vitest'
import { completedDates, summariseActivities } from './activityYear'
import type { Activity, ActivityLog } from '../types'

const activity = (id: string, name: string): Activity => ({
  id,
  name,
  color: '#10B981',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})

const log = (activityId: string, date: string, completed = true): ActivityLog => ({
  id: `${activityId}-${date}`,
  activityId,
  date,
  completed,
  createdAt: date,
})

const TODAY = new Date(2026, 2, 4, 12)

describe('summarising a year by activity', () => {
  it('keeps the order the activities are in', () => {
    const rows = summariseActivities(
      [activity('a', 'Hiking'), activity('b', 'Walk')],
      [],
      TODAY,
      2026
    )

    expect(rows.map((r) => r.activity.name)).toEqual(['Hiking', 'Walk'])
  })

  it('counts the days done and the run they are on', () => {
    const rows = summariseActivities(
      [activity('a', 'Hiking')],
      [log('a', '2026-03-02'), log('a', '2026-03-03'), log('a', '2026-03-04')],
      TODAY,
      2026
    )

    expect(rows[0]).toMatchObject({ days: 3, streak: 3 })
    expect(rows[0].done.has('2026-03-02')).toBe(true)
  })

  // An unticked log is a day with a note on it, not a day the thing was done.
  it('ignores a log that was unticked', () => {
    const rows = summariseActivities(
      [activity('a', 'Hiking')],
      [log('a', '2026-03-04', false)],
      TODAY,
      2026
    )

    expect(rows[0].days).toBe(0)
  })

  it('never lends one activity the days of another', () => {
    const rows = summariseActivities(
      [activity('a', 'Hiking'), activity('b', 'Walk')],
      [log('a', '2026-03-04'), log('b', '2026-01-01')],
      TODAY,
      2026
    )

    expect(rows[0].days).toBe(1)
    expect(rows[1].done.has('2026-03-04')).toBe(false)
  })

  // The count sits beside one year's grid, so it is that year's: days done in another
  // year used to be counted in it as well.
  it('counts only the days of the year asked about', () => {
    const logs = [log('a', '2025-06-01'), log('a', '2025-06-02'), log('a', '2026-03-04')]

    expect(summariseActivities([activity('a', 'Hiking')], logs, TODAY, 2026)[0].days).toBe(1)
    expect(summariseActivities([activity('a', 'Hiking')], logs, TODAY, 2025)[0].days).toBe(2)
  })

  // The run is about the person, not the year: one through the new year is not cut in two,
  // and the days drawn are all of them, for a strip of weeks that crosses into the last year.
  it('keeps the run and the days drawn across the new year', () => {
    const newYear = new Date(2026, 0, 2, 12)
    const logs = [log('a', '2025-12-31'), log('a', '2026-01-01'), log('a', '2026-01-02')]

    const [row] = summariseActivities([activity('a', 'Hiking')], logs, newYear, 2026)
    expect(row).toMatchObject({ days: 2, streak: 3 })
    expect(row.done.has('2025-12-31')).toBe(true)
  })

  it('gives an activity with nothing logged an empty row rather than none', () => {
    const rows = summariseActivities([activity('a', 'Hiking')], [], TODAY, 2026)

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ days: 0, streak: 0 })
  })
})

describe('the days that count', () => {
  it('gathers every day with something done, whatever the activity or the year', () => {
    const days = completedDates([
      log('a', '2025-12-31'),
      log('b', '2026-01-01'),
      log('b', '2026-01-01'),
    ])

    expect([...days].sort()).toEqual(['2025-12-31', '2026-01-01'])
  })

  it('leaves out a log that was unticked', () => {
    expect(completedDates([log('a', '2026-03-04', false)]).size).toBe(0)
  })
})
