import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { YearHeatmap } from './YearHeatmap'
import { useCalendarStore } from '../../store'

function paint() {
  return render(
    <YearHeatmap
      year={2026}
      dayData={new Map()}
      habitsOn={() => 3}
      selectedDate={null}
      onSelectDate={() => {}}
    />
  )
}

const letters = () =>
  Array.from(screen.getByTestId('weekday-letters').children).map((row) => row.textContent)
/** Where a day sits in the grid, counting the padding: the grid fills a column at a time. */
const place = (date: string) => {
  const grid = screen.getByRole('group')
  const index = Array.from(grid.children).findIndex((c) => c.getAttribute('data-date') === date)
  return { column: Math.floor(index / 7), row: index % 7 }
}

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 2, 4, 12))
})

afterEach(() => {
  act(() => useCalendarStore.setState({ weekStart: 'sunday' }))
  vi.useRealTimers()
})

describe('the year, by the day the week starts on (#348)', () => {
  it('writes Monday, Wednesday and Friday beside a week that starts on Sunday', () => {
    paint()
    expect(letters()).toEqual(['', 'M', '', 'W', '', 'F', ''])
    // 1 January 2026 is a Thursday.
    expect(place('2026-01-01')).toEqual({ column: 0, row: 4 })
  })

  it('writes the same three, Monday on top, when the week starts on Monday', () => {
    useCalendarStore.setState({ weekStart: 'monday' })
    paint()
    expect(letters()).toEqual(['M', '', 'W', '', 'F', '', ''])
    expect(place('2026-01-01')).toEqual({ column: 0, row: 3 })
    expect(screen.getByRole('group').children.length / 7).toBe(53)
  })

  // The grid is memoised on the year; a change of the setting has to draw it again.
  it('is drawn again as soon as the setting changes', () => {
    paint()
    act(() => useCalendarStore.getState().setWeekStart('monday'))
    expect(letters()).toEqual(['M', '', 'W', '', 'F', '', ''])
    expect(place('2026-01-01')).toEqual({ column: 0, row: 3 })
  })

  it('still moves a day with up and down and a week with left and right', async () => {
    useCalendarStore.setState({ weekStart: 'monday' })
    const user = userEvent.setup()
    paint()
    const grid = screen.getByRole('group')
    const cell = (date: string) => grid.querySelector<HTMLElement>(`[data-date="${date}"]`)!
    act(() => cell('2026-03-04').focus())
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(cell('2026-03-05'))
    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(cell('2026-03-12'))
    await user.keyboard('{ArrowUp}')
    expect(document.activeElement).toBe(cell('2026-03-11'))
    await user.keyboard('{ArrowLeft}')
    expect(document.activeElement).toBe(cell('2026-03-04'))
  })
})
