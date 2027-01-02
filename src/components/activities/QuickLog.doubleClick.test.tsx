import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QUICK_LOG_ARMS_AFTER, QuickLog } from './QuickLog'
import { MonthView } from '../calendar/MonthView'
import { useCalendarStore } from '../../store'
import { formatDate } from '../../lib/dates'

/**
 * A double click on a day, the way most desktop calendars are used (#215). The first click
 * opens the day's sheet right under the pointer, and the second one lands on the sheet. It
 * used to count there: it ticked whatever activity was under it, or opened the form to
 * create one. The sheet now lets presses through only once it has had time to arrive.
 */

// The clock is held in the middle of a month. On the real date, the 10th was still to come
// from the 1st to the 9th, and a day to come cannot be ticked.
const today = new Date(2026, 5, 17, 12)
// A day of the month on screen, already past and not today: today's sheet with no
// activities opens on the form by itself, and that is not what is being looked at here.
const dayOfThisMonth = formatDate(new Date(2026, 5, 10))

const habits = [
  {
    id: 'a1',
    name: 'Exercise',
    color: '#10B981',
    createdAt: '2024-01-01',
    updatedAt: '2024-01-01',
  },
  {
    id: 'a2',
    name: 'Reading',
    color: '#3B82F6',
    createdAt: '2024-01-01',
    updatedAt: '2024-01-01',
  },
]

/** The time between the two clicks of a double click: well inside any system's limit. */
const BETWEEN_THE_CLICKS = 120

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: today })
  useCalendarStore.setState({
    activities: habits,
    logs: [],
    selectedYear: today.getFullYear(),
    selectedMonth: today.getMonth(),
    selectedDate: null,
    currentView: 'month',
    _hasHydrated: true,
  })
})

afterEach(() => {
  vi.useRealTimers()
})

const show = () =>
  render(
    <>
      <MonthView />
      <QuickLog />
    </>
  )

const theDay = () => screen.getByRole('button', { name: new RegExp(`^${dayOfThisMonth},`) })

const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

describe('a double click on a day', () => {
  it('opens the day, and the second click ticks nothing on it', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    show()

    await user.click(theDay())
    await wait(BETWEEN_THE_CLICKS)
    // The second click, on whatever the sheet put under the pointer.
    await user.click(screen.getAllByTestId('quicklog-activity-checkbox')[0])
    await user.click(screen.getByText('Reading'))

    expect(useCalendarStore.getState().logs).toEqual([])
    expect(screen.getAllByTestId('quicklog-activity-checkbox')[0]).not.toBeChecked()
    expect(screen.getByTestId('quicklog-modal')).toBeInTheDocument()
  })

  it('does not open the form to create an activity', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    show()

    await user.click(theDay())
    await wait(BETWEEN_THE_CLICKS)
    await user.click(screen.getByTestId('quicklog-new-activity-button'))

    expect(screen.queryByTestId('quicklog-new-activity-input')).not.toBeInTheDocument()
    expect(useCalendarStore.getState().activities).toHaveLength(2)
  })

  it('does not open the form on a day with no activities yet', async () => {
    useCalendarStore.setState({ activities: [] })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    show()

    await user.click(theDay())
    await wait(BETWEEN_THE_CLICKS)
    await user.click(screen.getByTestId('quicklog-create-first-activity'))

    expect(screen.queryByTestId('quicklog-new-activity-input')).not.toBeInTheDocument()
  })

  // Where the sheet does not cover the pointer, the second click lands on the veil, and
  // the veil closes the sheet. A double click must not open the day and shut it again.
  it('does not close the sheet when the second click lands on the veil', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    show()

    await user.click(theDay())
    await wait(BETWEEN_THE_CLICKS)
    await user.click(document.querySelector('[data-backdrop]')!)

    expect(useCalendarStore.getState().selectedDate).toBe(dayOfThisMonth)
  })

  it('ticks normally once the sheet has arrived', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    show()

    await user.click(theDay())
    // Said on the page, for the end-to-end tests that have to wait for it.
    expect(screen.getByTestId('quicklog-modal')).toHaveAttribute('data-armed', 'false')
    await wait(QUICK_LOG_ARMS_AFTER)
    expect(screen.getByTestId('quicklog-modal')).toHaveAttribute('data-armed', 'true')
    await user.click(screen.getAllByTestId('quicklog-activity-checkbox')[0])

    expect(useCalendarStore.getState().logs).toMatchObject([
      { activityId: 'a1', date: dayOfThisMonth, completed: true },
    ])
  })

  // Each opening has its own moment, not only the first one.
  it('ignores the second click again on the next day opened', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    show()

    await user.click(theDay())
    await wait(QUICK_LOG_ARMS_AFTER)
    await user.click(screen.getByTestId('quicklog-done-button'))
    await wait(400)
    await user.click(theDay())
    await wait(BETWEEN_THE_CLICKS)
    await user.click(screen.getAllByTestId('quicklog-activity-checkbox')[0])

    expect(useCalendarStore.getState().logs).toEqual([])
  })
})

describe('keys while the sheet arrives', () => {
  // Keys are not a pointer in flight: Escape closes at once, the way Android's back does.
  it('closes on Escape straight away', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    show()

    await user.click(theDay())
    fireEvent.keyDown(document, { key: 'Escape' })

    expect(useCalendarStore.getState().selectedDate).toBeNull()
  })
})
