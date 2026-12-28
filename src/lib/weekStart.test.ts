import { describe, it, expect } from 'vitest'
import { DEFAULT_WEEK_START, daysBefore, inWeekOrder, weekStartsOn } from './weekStart'

describe('the day a week starts on', () => {
  it('is Sunday until somebody chooses', () => {
    expect(DEFAULT_WEEK_START).toBe('sunday')
    expect(weekStartsOn(DEFAULT_WEEK_START)).toBe(0)
  })

  it('is Monday when that is what is stored', () => {
    expect(weekStartsOn('monday')).toBe(1)
  })

  // A copy written by a later build may hold a word this one does not know (#322).
  it('reads a word it does not know as Sunday', () => {
    expect(weekStartsOn('tuesday')).toBe(0)
    expect(weekStartsOn('')).toBe(0)
  })
})

describe('a list of the seven days', () => {
  const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const

  it('stays as it is when the week starts on Sunday', () => {
    expect(inWeekOrder(LETTERS, 0)).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S'])
  })

  it('moves Sunday to the end when the week starts on Monday', () => {
    expect(inWeekOrder(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], 1)).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ])
  })
})

describe('the days of a week before a date', () => {
  // 1 December 2026 is a Tuesday.
  const TUESDAY = new Date(2026, 11, 1)
  // 1 November 2026 is a Sunday, and 1 June 2026 a Monday.
  const SUNDAY = new Date(2026, 10, 1)
  const MONDAY = new Date(2026, 5, 1)

  it('counts from Sunday', () => {
    expect(daysBefore(TUESDAY, 0)).toBe(2)
    expect(daysBefore(SUNDAY, 0)).toBe(0)
    expect(daysBefore(MONDAY, 0)).toBe(1)
  })

  it('counts from Monday', () => {
    expect(daysBefore(TUESDAY, 1)).toBe(1)
    expect(daysBefore(SUNDAY, 1)).toBe(6)
    expect(daysBefore(MONDAY, 1)).toBe(0)
  })
})
