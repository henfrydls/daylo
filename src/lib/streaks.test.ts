import { describe, it, expect } from 'vitest'
import {
  currentStreak,
  isARun,
  isBestEver,
  isSecondDay,
  lastDays,
  longestStreak,
  yesterdayStillOpen,
} from './streaks'

const on = (...dates: string[]) => new Set(dates)
const march = (day: number) => new Date(2026, 2, day, 12)

describe('the current streak', () => {
  it('counts the run of days ending today', () => {
    expect(currentStreak(on('2026-03-02', '2026-03-03', '2026-03-04'), march(4))).toBe(3)
  })

  it('is nothing when there is nothing', () => {
    expect(currentStreak(on(), march(4))).toBe(0)
  })

  // A day is not lost until it is over. Counting back from yesterday when today has not
  // been ticked yet is the difference between a streak that encourages and one that
  // punishes you every morning.
  it('survives a today that has not happened yet', () => {
    expect(currentStreak(on('2026-03-02', '2026-03-03'), march(4))).toBe(2)
  })

  it('ends once yesterday is missing too', () => {
    expect(currentStreak(on('2026-03-01', '2026-03-02'), march(4))).toBe(0)
  })

  it('stops at the first gap rather than counting every day ever done', () => {
    expect(
      currentStreak(on('2026-02-20', '2026-02-21', '2026-03-03', '2026-03-04'), march(4))
    ).toBe(2)
  })

  it('crosses the end of a month', () => {
    expect(
      currentStreak(on('2026-02-27', '2026-02-28', '2026-03-01'), new Date(2026, 2, 1, 12))
    ).toBe(3)
  })

  // A day in the future is not part of a run that ends today.
  it('ignores anything after today', () => {
    expect(currentStreak(on('2026-03-04', '2026-03-10'), march(4))).toBe(1)
  })
})

describe('the current streak, continued', () => {
  // A streak belongs to the person, not to the calendar. Cutting it on 1 January told
  // everybody their run had ended because a year did.
  it('crosses the end of a year', () => {
    const dates = ['2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02']
    expect(currentStreak(on(...dates), new Date(2026, 0, 2, 12))).toBe(4)
  })
})

describe('a yesterday that is still open', () => {
  // Friday 13 November 2026, the morning after an empty Thursday.
  const friday = new Date(2026, 10, 13, 9)
  const nov = (...days: number[]) => on(...days.map((d) => `2026-11-${String(d).padStart(2, '0')}`))

  // What the bar and yesterday's sheet promise is the number the header will show once
  // yesterday is logged, so every row is checked against currentStreak with yesterday in.
  it.each([
    ['three days up to the day before yesterday', 4, nov(9, 10, 11)],
    ['the same with today already logged, which joins the run', 5, nov(9, 10, 11, 13)],
    ['a long run behind a gap, counting only the run', 8, nov(1, 2, 3, 5, 6, 7, 8, 9, 10, 11)],
    ['a day logged in the future, which counts for nothing', 4, nov(9, 10, 11, 20)],
  ])('is open after %s, and promises %i', (_, promised, done) => {
    expect(yesterdayStillOpen(done, friday)).toBe(promised)
    expect(currentStreak(new Set([...done, '2026-11-12']), friday)).toBe(promised)
  })

  // Case 2: nothing to rescue, and Daylo says nothing.
  it.each([
    ['nothing logged at all', nov()],
    ['a run of one', nov(11)],
    ['a run of two', nov(10, 11)],
    ['a run of two with today logged', nov(10, 11, 13)],
    ['two empty days, after a run of four', nov(7, 8, 9, 10)],
    ['yesterday already logged', nov(9, 10, 11, 12)],
    ['yesterday logged and today too', nov(10, 11, 12, 13)],
    ['only today logged', nov(13)],
  ])('is not open with %s', (_, done) => {
    expect(yesterdayStillOpen(done, friday)).toBeNull()
  })

  it('crosses the end of a month: on 1 December, yesterday is 30 November', () => {
    const december = new Date(2026, 11, 1, 9)
    expect(yesterdayStillOpen(nov(27, 28, 29), december)).toBe(4)
  })

  it('crosses the end of a year', () => {
    const newYear = new Date(2027, 0, 1, 9)
    expect(yesterdayStillOpen(on('2026-12-28', '2026-12-29', '2026-12-30'), newYear)).toBe(4)
  })
})

describe('the second day', () => {
  // The morning after the first day ever logged, with today still open. Nothing is saved
  // to know it: the logs already say it.
  it('is the day after the only day ever logged, with today still open', () => {
    expect(isSecondDay(on('2026-03-03'), march(4))).toBe(true)
  })

  it('is over once today is logged', () => {
    expect(isSecondDay(on('2026-03-03', '2026-03-04'), march(4))).toBe(false)
  })

  // A backup comes home with its history, so it is never anybody's second day.
  it('is not a history of more than one day, however it ends', () => {
    expect(isSecondDay(on('2026-03-01', '2026-03-03'), march(4))).toBe(false)
    expect(isSecondDay(on('2026-03-02', '2026-03-03'), march(4))).toBe(false)
  })

  it('is not a day after a gap', () => {
    expect(isSecondDay(on('2026-03-02'), march(4))).toBe(false)
  })

  it('is not the first day itself, logged or not', () => {
    expect(isSecondDay(on('2026-03-04'), march(4))).toBe(false)
    expect(isSecondDay(on(), march(4))).toBe(false)
  })

  // Only today matters for "today". A day in the future, from a backup, is not yesterday.
  it('is not a single day that is tomorrow', () => {
    expect(isSecondDay(on('2026-03-05'), march(4))).toBe(false)
  })
})

describe('the longest streak', () => {
  it('is nothing when there is nothing', () => {
    expect(longestStreak(on(), march(4))).toBe(0)
  })

  it('is one for a single day', () => {
    expect(longestStreak(on('2026-01-07'), march(4))).toBe(1)
  })

  it('is the best run anywhere, not the most recent one', () => {
    const dates = on(
      '2026-01-05',
      '2026-01-06',
      '2026-01-07',
      '2026-01-08',
      '2026-03-03',
      '2026-03-04'
    )
    expect(longestStreak(dates, march(4))).toBe(4)
  })

  it('carries a run across a month and a year', () => {
    const dates = on('2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-03')
    expect(longestStreak(dates, march(4))).toBe(5)
  })

  // An import can carry dates in the future. A run nobody has lived yet is not a record.
  it('never counts a day still to come', () => {
    const dates = on('2026-03-04', '2026-06-01', '2026-06-02', '2026-06-03')
    expect(longestStreak(dates, march(4))).toBe(1)
  })

  // A Set keeps insertion order, and the logs it is built from arrive in whatever order
  // the store holds them. Without sorting first, a run written down out of order reads as
  // a pile of single days.
  it('does not care what order the days were logged in', () => {
    const shuffled = on('2026-03-03', '2026-03-01', '2026-03-04', '2026-03-02')
    expect(longestStreak(shuffled, march(4))).toBe(4)
  })

  it('does not join two runs separated by a gap', () => {
    expect(longestStreak(on('2026-03-01', '2026-03-03'), march(4))).toBe(1)
  })
})

// The second tile of the streak sheet. "Longest" beside the same number as "Right now"
// reads as a second fact when it is the same one, so the tile says so (agreed 2026-11-03).
describe('whether the run going now is the best ever', () => {
  it('is when the run now equals the best', () => {
    expect(isBestEver(5, 5)).toBe(true)
  })

  it('is not while the run now is shorter than the best', () => {
    expect(isBestEver(4, 9)).toBe(false)
  })

  // Nothing equals nothing, and "Your best ever" over 0 days would be a joke at somebody's
  // expense.
  it('is not with no run at all, even when there has never been one', () => {
    expect(isBestEver(0, 0)).toBe(false)
  })
})

describe('the last days', () => {
  it('lists the days ending today, oldest first, today last', () => {
    const days = lastDays(on(), march(14), 14)

    expect(days).toHaveLength(14)
    expect(days[0].date).toBe('2026-03-01')
    expect(days[13].date).toBe('2026-03-14')
    expect(days.filter((day) => day.isToday).map((day) => day.date)).toEqual(['2026-03-14'])
  })

  it('says which of them have something logged', () => {
    const days = lastDays(on('2026-03-02', '2026-03-04', '2026-02-27'), march(4), 3)

    expect(days.map((day) => [day.date, day.done])).toEqual([
      ['2026-03-02', true],
      ['2026-03-03', false],
      ['2026-03-04', true],
    ])
  })

  it('crosses the end of a month and a year', () => {
    const days = lastDays(on('2025-12-31'), new Date(2026, 0, 2, 12), 3)

    expect(days.map((day) => day.date)).toEqual(['2025-12-31', '2026-01-01', '2026-01-02'])
    expect(days[0].done).toBe(true)
  })
})

// The one threshold for saying a run out loud: the pill in the header, the phone's strips
// and the desktop's rows all ask this, so the four cannot disagree about a single day.
describe('a run worth saying', () => {
  it.each([
    [0, false],
    [1, false],
    [2, true],
    [3, true],
    [365, true],
  ])('is %i days: %s', (days, said) => {
    expect(isARun(days)).toBe(said)
  })
})
