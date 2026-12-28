import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MonthView } from './MonthView'
import { useCalendarStore } from '../../store'

const cells = () => screen.getAllByLabelText(/^\d{4}-\d{2}-\d{2},/)
const header = () =>
  Array.from(screen.getByTestId('weekday-header').children).map((cell) =>
    Array.from(cell.children).map((span) => span.textContent)
  )
const month = (year: number, index: number) => {
  useCalendarStore.setState({ selectedYear: year, selectedMonth: index })
  return render(<MonthView />)
}

describe('the month, by the day the week starts on (#348)', () => {
  beforeEach(() => {
    useCalendarStore.setState({
      activities: [],
      logs: [],
      selectedDate: null,
      currentView: 'month',
      _hasHydrated: true,
      weekStart: 'sunday',
    })
  })

  afterEach(() => {
    act(() => useCalendarStore.setState({ weekStart: 'sunday' }))
  })

  it('starts the header on Sunday until somebody chooses', () => {
    month(2026, 11)
    expect(header()).toEqual([
      ['S', 'Sun'],
      ['M', 'Mon'],
      ['T', 'Tue'],
      ['W', 'Wed'],
      ['T', 'Thu'],
      ['F', 'Fri'],
      ['S', 'Sat'],
    ])
  })

  // 1 December 2026 is a Tuesday.
  it('starts December 2026 on Monday 30 November, with the 1st in the second column', () => {
    useCalendarStore.setState({ weekStart: 'monday' })
    month(2026, 11)
    expect(header()).toEqual([
      ['M', 'Mon'],
      ['T', 'Tue'],
      ['W', 'Wed'],
      ['T', 'Thu'],
      ['F', 'Fri'],
      ['S', 'Sat'],
      ['S', 'Sun'],
    ])
    expect(cells()).toHaveLength(42)
    expect(cells()[0]).toHaveAccessibleName(/^2026-11-30,/)
    expect(cells()[1]).toHaveAccessibleName(/^2026-12-01,/)
  })

  // The rule of the first column holds whichever day it is: a 1st that would sit there gets
  // the whole last week of the month before above it, so the grid is still 42.
  it('puts the last week of May above a June that begins on a Monday', () => {
    useCalendarStore.setState({ weekStart: 'monday' })
    month(2026, 5)
    expect(cells()[0]).toHaveAccessibleName(/^2026-05-25,/)
    expect(cells()[6]).toHaveAccessibleName(/^2026-05-31,/)
    expect(cells()[7]).toHaveAccessibleName(/^2026-06-01,/)
    expect(cells()).toHaveLength(42)
  })

  // 1 November 2026 is a Sunday: the last column of the first row with Monday first.
  it('puts a 1st that is a Sunday in the last column when the week starts on Monday', () => {
    useCalendarStore.setState({ weekStart: 'monday' })
    month(2026, 10)
    expect(cells()[0]).toHaveAccessibleName(/^2026-10-26,/)
    expect(cells()[6]).toHaveAccessibleName(/^2026-11-01,/)
    expect(cells()).toHaveLength(42)
  })

  it('keeps the whole week before a 1st that is a Sunday when the week starts on Sunday', () => {
    month(2026, 10)
    expect(cells()[0]).toHaveAccessibleName(/^2026-10-25,/)
    expect(cells()[7]).toHaveAccessibleName(/^2026-11-01,/)
  })

  // Changing the setting redraws the grid in place: it is not a new month, so the slide a
  // new month comes in with does not play again.
  it('redraws in place when the setting changes, without sliding the month in again', () => {
    month(2026, 11)
    const grid = screen.getByTestId('weekday-header').parentElement
    act(() => useCalendarStore.getState().setWeekStart('monday'))
    expect(screen.getByTestId('weekday-header').parentElement).toBe(grid)
    expect(cells()[0]).toHaveAccessibleName(/^2026-11-30,/)
    expect(header()[0]).toEqual(['M', 'Mon'])
    expect(header()[6]).toEqual(['S', 'Sun'])
  })
})
