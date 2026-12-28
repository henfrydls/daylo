import { describe, it, expect, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MonthCard } from './MonthCard'
import { monthCompletion } from '../../lib/monthCompletion'
import { useCalendarStore } from '../../store'

// December 2026: the 1st is a Tuesday.
function paint() {
  return render(
    <MonthCard
      year={2026}
      month={11}
      habitsOn={() => 1}
      logsByDate={new Map()}
      figure={monthCompletion(2026, 11, () => false, new Date(2026, 11, 28))}
      onSelect={() => {}}
    />
  )
}

/** The empty cells before the 1st. */
const gap = () => {
  const grid = screen.getByTestId('month-card').querySelector('[role="presentation"]')!
  return Array.from(grid.children).findIndex((cell) => cell.hasAttribute('data-date'))
}

afterEach(() => {
  act(() => useCalendarStore.setState({ weekStart: 'sunday' }))
})

describe('a month card, by the day the week starts on (#348)', () => {
  it('leaves two cells before a Tuesday 1st when the week starts on Sunday', () => {
    paint()
    expect(gap()).toBe(2)
  })

  it('leaves one when the week starts on Monday', () => {
    useCalendarStore.setState({ weekStart: 'monday' })
    paint()
    expect(gap()).toBe(1)
  })

  it('moves as soon as the setting changes', () => {
    paint()
    act(() => useCalendarStore.getState().setWeekStart('monday'))
    expect(gap()).toBe(1)
  })
})
