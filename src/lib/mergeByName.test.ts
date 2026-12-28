import { describe, it, expect } from 'vitest'
import { mergeData } from './dataExport'
import type { Activity, ActivityLog } from '../types'

const activity = (id: string, name: string): Activity => ({
  id,
  name,
  color: '#10B981',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})
const day = (id: string, activityId: string, date: string, more: Partial<ActivityLog> = {}) => ({
  id,
  activityId,
  date,
  completed: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...more,
})
const daysOf = (logs: ActivityLog[], activityId: string) =>
  logs
    .filter((l) => l.activityId === activityId)
    .map((l) => l.date)
    .sort()

// Somebody reinstalls, makes "Read" again, ticks a few days, and then imports the backup
// with Merge: one "Read" with every day, not two (#195).
describe('an imported activity with the name of one already here', () => {
  it('is not added again: its days go to the one already here', () => {
    const result = mergeData(
      [activity('new', 'Read')],
      [day('n1', 'new', '2026-12-20')],
      [activity('old', 'Read')],
      [day('o1', 'old', '2026-10-01'), day('o2', 'old', '2026-10-02')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['new'])
    expect(daysOf(result.logs, 'new')).toEqual(['2026-10-01', '2026-10-02', '2026-12-20'])
    expect(result.logs.every((l) => l.activityId === 'new')).toBe(true)
    expect(result.joinedByName).toBe(1)
  })

  it('is the same name with other capitals or spaces around it', () => {
    const result = mergeData(
      [activity('new', 'Read')],
      [],
      [activity('old', '  read ')],
      [day('o1', 'old', '2026-10-01')]
    )
    expect(result.activities).toHaveLength(1)
    expect(daysOf(result.logs, 'new')).toEqual(['2026-10-01'])
  })

  it('is added as it always was when the name is another', () => {
    const result = mergeData(
      [activity('new', 'Read')],
      [],
      [activity('old', 'Reading')],
      [day('o1', 'old', '2026-10-01')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['new', 'old'])
    expect(daysOf(result.logs, 'old')).toEqual(['2026-10-01'])
    expect(result.joinedByName).toBe(0)
  })

  // The id says it is the same activity, whatever it is called now.
  it('goes by its id first, when the id is one already here', () => {
    const result = mergeData(
      [activity('a', 'Gym'), activity('b', 'Read')],
      [],
      [activity('a', 'Read')],
      [day('o1', 'a', '2026-10-01')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['a', 'b'])
    expect(daysOf(result.logs, 'a')).toEqual(['2026-10-01'])
    expect(daysOf(result.logs, 'b')).toEqual([])
    expect(result.joinedByName).toBe(0)
  })
})

// Two different activities can share a name: Daylo lets somebody make them. Which one the
// days belong to cannot be told, so nothing is joined and nothing is lost.
describe('a name shared by two activities', () => {
  it('joins nothing when two activities here have the name', () => {
    const result = mergeData(
      [activity('a', 'Read'), activity('b', 'Read')],
      [],
      [activity('old', 'Read')],
      [day('o1', 'old', '2026-10-01')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['a', 'b', 'old'])
    expect(daysOf(result.logs, 'old')).toEqual(['2026-10-01'])
    expect(result.joinedByName).toBe(0)
  })

  it('joins nothing when two activities in the file have the name', () => {
    const result = mergeData(
      [activity('a', 'Read')],
      [],
      [activity('x', 'Read'), activity('y', 'read')],
      [day('x1', 'x', '2026-10-01'), day('y1', 'y', '2026-10-02')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['a', 'x', 'y'])
    expect(daysOf(result.logs, 'x')).toEqual(['2026-10-01'])
    expect(daysOf(result.logs, 'y')).toEqual(['2026-10-02'])
    expect(result.joinedByName).toBe(0)
  })
})

// Joined, the same day can be on both sides. It stays one day, and what either side says
// about it is kept.
describe('a day on both sides', () => {
  const join = (here: Partial<ActivityLog>, there: Partial<ActivityLog>) =>
    mergeData(
      [activity('new', 'Read')],
      [day('n1', 'new', '2026-10-01', here)],
      [activity('old', 'Read')],
      [day('o1', 'old', '2026-10-01', there)]
    ).logs

  it('is one day, the one already here', () => {
    const logs = join({}, {})
    expect(logs).toHaveLength(1)
    expect(logs[0].id).toBe('n1')
  })

  it('takes the note from the file when the day here has none', () => {
    expect(join({}, { notes: 'Chapter 3' })[0].notes).toBe('Chapter 3')
  })

  it('keeps both notes when they differ, the one here first', () => {
    expect(join({ notes: 'Finished it' }, { notes: 'Chapter 3' })[0].notes).toBe(
      'Finished it\n\nChapter 3'
    )
  })

  it('keeps a note once when both say the same', () => {
    expect(join({ notes: 'Chapter 3' }, { notes: 'Chapter 3' })[0].notes).toBe('Chapter 3')
  })

  // A day kept for its note but unticked here, and done in the backup.
  it('is done when either side says it was done', () => {
    expect(join({ completed: false, notes: 'Tired' }, {})[0].completed).toBe(true)
  })

  it('is the same for an activity matched by its id', () => {
    const logs = mergeData(
      [activity('a', 'Read')],
      [day('n1', 'a', '2026-10-01')],
      [activity('a', 'Read')],
      [day('o1', 'a', '2026-10-01', { notes: 'Chapter 3' })]
    ).logs
    expect(logs).toHaveLength(1)
    expect(logs[0].notes).toBe('Chapter 3')
  })
})

describe('a day whose id is already taken by another day', () => {
  // Two entries with one id break the lists' keys, so one of them used to be dropped,
  // with its day. It comes in under an id of its own instead.
  it('comes in under a new id instead of being dropped', () => {
    const result = mergeData(
      [activity('a', 'Read')],
      [day('log-1', 'a', '2026-03-01')],
      [],
      [day('log-1', 'a', '2026-03-02')]
    )
    expect(daysOf(result.logs, 'a')).toEqual(['2026-03-01', '2026-03-02'])
    expect(new Set(result.logs.map((l) => l.id)).size).toBe(2)
    expect(result.logs.find((l) => l.date === '2026-03-01')!.id).toBe('log-1')
  })
})
