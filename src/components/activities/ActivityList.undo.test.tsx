import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, within, act, fireEvent } from '@testing-library/react'
import { ActivityList } from './ActivityList'
import { useCalendarStore } from '../../store'
import { useUndoDelete, UNDO_FOR } from '../../store/undoDelete'
import { useToastStore } from '../../store/toast'
import type { Activity, ActivityLog } from '../../types'

// The form is not what this is about, and it brings its own dialog.
vi.mock('./ActivityForm', () => ({ ActivityForm: () => null }))

const activity = (id: string, name: string): Activity => ({
  id,
  name,
  color: '#3B82F6',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})

const log = (activityId: string, date: string, completed = true): ActivityLog => ({
  id: `${activityId}-${date}-${Math.random()}`,
  activityId,
  date,
  completed,
  createdAt: `${date}T09:00:00.000Z`,
})

function seed(activities: Activity[], logs: ActivityLog[] = []) {
  useCalendarStore.setState({ activities, logs, firstDayKept: null })
}

/** Past the dialog's way in and out, so what is on the page is what stays. */
function settle() {
  act(() => {
    vi.advanceTimersByTime(400)
  })
}

function askToDelete(name: string) {
  fireEvent.click(screen.getByRole('button', { name: `Delete ${name}` }))
  settle()
  return screen.getByTestId('delete-activity-confirm')
}

function deleteIt(name: string) {
  const dialog = askToDelete(name)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
  settle()
}

beforeEach(() => {
  vi.useFakeTimers()
  useUndoDelete.getState().clear()
  useToastStore.setState({ toasts: [] })
})

afterEach(() => {
  useUndoDelete.getState().clear()
  vi.useRealTimers()
})

describe('the question before deleting', () => {
  it('names the activity and says how many days go with it', () => {
    seed(
      [activity('a1', 'Read 20 minutes')],
      [log('a1', '2026-12-01'), log('a1', '2026-12-02'), log('a1', '2026-12-03')]
    )
    render(<ActivityList />)

    const dialog = askToDelete('Read 20 minutes')
    expect(within(dialog).getByText('Delete "Read 20 minutes"?')).toBeInTheDocument()
    expect(within(dialog).getByText('Its 3 logged days will be deleted too.')).toBeInTheDocument()
  })

  it('says one day, not one days', () => {
    seed([activity('a1', 'Walk')], [log('a1', '2026-12-01')])
    render(<ActivityList />)

    expect(
      within(askToDelete('Walk')).getByText('Its 1 logged day will be deleted too.')
    ).toBeInTheDocument()
  })

  it('says so when there are none', () => {
    seed([activity('a1', 'Walk')])
    render(<ActivityList />)

    expect(within(askToDelete('Walk')).getByText('It has no logged days.')).toBeInTheDocument()
  })

  it('counts days, not records, and only days that were done', () => {
    // Two records for one day, which an old import can leave behind, and one unticked.
    seed(
      [activity('a1', 'Walk')],
      [log('a1', '2026-12-01'), log('a1', '2026-12-01'), log('a1', '2026-12-02', false)]
    )
    render(<ActivityList />)

    expect(
      within(askToDelete('Walk')).getByText('Its 1 logged day will be deleted too.')
    ).toBeInTheDocument()
  })

  it('still starts on Cancel', () => {
    seed([activity('a1', 'Walk')])
    render(<ActivityList />)

    const dialog = askToDelete('Walk')
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
  })
})

describe('after Delete', () => {
  beforeEach(() => {
    seed(
      [activity('a1', 'Read 20 minutes'), activity('a2', 'Walk'), activity('a3', 'Water')],
      [log('a2', '2026-12-05')]
    )
  })

  it('the activity is deleted at once, and its row stays where it was, struck through, with Undo', () => {
    render(<ActivityList />)
    deleteIt('Walk')

    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['a1', 'a3'])
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual([
      'Read 20 minutes',
      expect.stringContaining('Walk'),
      'Water',
    ])
    const gone = screen.getByTestId('activity-gone')
    expect(within(gone).getByText('Walk')).toHaveClass('line-through')
    expect(within(gone).getByRole('button', { name: 'Undo deleting Walk' })).toBeInTheDocument()
  })

  it('says "deleted" to a screen reader as well', () => {
    render(<ActivityList />)
    deleteIt('Walk')

    expect(screen.getByTestId('activity-gone')).toHaveTextContent('Walk deleted')
  })

  it('no toast: the row is where the news is', () => {
    render(<ActivityList />)
    deleteIt('Walk')

    expect(useToastStore.getState().toasts).toEqual([])
  })

  it('the focus goes to Undo, since the button that was pressed is gone', () => {
    render(<ActivityList />)
    deleteIt('Walk')

    expect(screen.getByRole('button', { name: 'Undo deleting Walk' })).toHaveFocus()
  })

  it('Undo brings it back in its place, with its days, and the focus to its row', () => {
    render(<ActivityList />)
    deleteIt('Walk')
    fireEvent.click(screen.getByRole('button', { name: 'Undo deleting Walk' }))

    expect(screen.queryByTestId('activity-gone')).toBeNull()
    expect(screen.getAllByTestId('activity-item').map((r) => r.textContent)).toEqual([
      'Read 20 minutes',
      'Walk',
      'Water',
    ])
    expect(useCalendarStore.getState().logs.map((l) => l.date)).toEqual(['2026-12-05'])
    expect(screen.getByRole('button', { name: 'Delete Walk' })).toHaveFocus()
  })

  it(`after ${UNDO_FOR / 1000} seconds the row goes and the focus moves to "+ Add"`, () => {
    render(<ActivityList />)
    deleteIt('Walk')
    act(() => {
      vi.advanceTimersByTime(UNDO_FOR)
    })

    expect(screen.queryByTestId('activity-gone')).toBeNull()
    expect(screen.getAllByTestId('activity-item')).toHaveLength(2)
    expect(screen.getByTestId('add-activity-button')).toHaveFocus()
  })

  it('when the focus has gone elsewhere, the row going leaves it there', () => {
    render(<ActivityList />)
    deleteIt('Walk')
    screen.getByRole('button', { name: 'Edit Water' }).focus()
    act(() => {
      vi.advanceTimersByTime(UNDO_FOR)
    })

    expect(screen.getByRole('button', { name: 'Edit Water' })).toHaveFocus()
  })
})

describe('the last activity', () => {
  it('stays as a row with Undo, and the list says it is empty once the time is up', () => {
    seed([activity('a1', 'Walk')])
    render(<ActivityList />)
    deleteIt('Walk')

    expect(screen.queryByTestId('activity-list-empty')).toBeNull()
    expect(screen.getByRole('button', { name: 'Undo deleting Walk' })).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(UNDO_FOR)
    })
    expect(screen.getByTestId('activity-list-empty')).toHaveTextContent('No activities yet.')
  })
})

describe('what a screen reader is told', () => {
  beforeEach(() => {
    seed([activity('a1', 'Read 20 minutes'), activity('a2', 'Walk')])
  })

  // The toast this replaces was an alert. The row is not a live region (a region that
  // arrives with its words is one most screen readers do not read), so the list keeps one
  // from the start, and says it there.
  it('says the activity was deleted in a polite live region that was there before', () => {
    render(<ActivityList />)
    const said = screen.getByTestId('activity-list-said')
    expect(said).toHaveAttribute('aria-live', 'polite')
    expect(said).toHaveTextContent('')

    deleteIt('Walk')
    expect(said).toHaveTextContent('Walk deleted.')

    fireEvent.click(screen.getByRole('button', { name: 'Undo deleting Walk' }))
    expect(said).toHaveTextContent('Walk is back.')
  })

  // The same words twice are not news to a live region: the second deletion of an activity
  // with the same name has to change what the region holds, or it is not said.
  it('says a second deletion with the same words as well', () => {
    seed([activity('a1', 'Walk'), activity('a2', 'Walk')])
    render(<ActivityList />)
    const said = screen.getByTestId('activity-list-said')
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete Walk' })[0])
    settle()
    fireEvent.click(
      within(screen.getByTestId('delete-activity-confirm')).getByRole('button', { name: 'Delete' })
    )
    settle()
    const first = said.textContent
    fireEvent.click(screen.getByRole('button', { name: 'Delete Walk' }))
    settle()
    fireEvent.click(
      within(screen.getByTestId('delete-activity-confirm')).getByRole('button', { name: 'Delete' })
    )
    settle()
    expect(said.textContent).not.toBe(first)
    expect(said).toHaveTextContent('Walk deleted.')
  })

  it('names Undo after what it undoes, starting with what it shows', () => {
    render(<ActivityList />)
    deleteIt('Walk')
    expect(screen.getByTestId('activity-undo')).toHaveAccessibleName('Undo deleting Walk')
    expect(screen.getByTestId('activity-undo')).toHaveTextContent('Undo')
  })
})

describe('Ctrl+Z', () => {
  beforeEach(() => {
    seed([activity('a1', 'Read 20 minutes'), activity('a2', 'Walk')])
  })

  it('puts it back, and the focus goes to its row as Undo would have sent it', () => {
    render(<ActivityList />)
    deleteIt('Walk')
    expect(screen.getByRole('button', { name: 'Undo deleting Walk' })).toHaveFocus()

    fireEvent.keyDown(document.activeElement!, { key: 'z', ctrlKey: true })
    settle()

    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['a1', 'a2'])
    expect(screen.getByRole('button', { name: 'Delete Walk' })).toHaveFocus()
  })
})

describe('a folded list on a phone (five shown)', () => {
  const six = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'].map((name, i) =>
    activity(`a${i + 1}`, name)
  )

  // The deleted row stands where it was, so it must not push a living one out of the
  // folded list, nor take away the button that shows the rest.
  it('keeps every living activity that was shown in sight while a deleted one waits', () => {
    seed(six)
    render(<ActivityList />)
    expect(screen.queryByRole('button', { name: 'Delete Six' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Show all (6)' })).toBeInTheDocument()

    deleteIt('Two')

    // Five living ones now, so all five are shown, with Two struck through among them.
    for (const name of ['One', 'Three', 'Four', 'Five', 'Six']) {
      expect(screen.getByRole('button', { name: `Delete ${name}` })).toBeInTheDocument()
    }
    expect(screen.getByTestId('activity-gone')).toHaveTextContent('Two')
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull()
  })

  it('still offers the rest when more than five are living', () => {
    seed([...six, activity('a7', 'Seven')])
    render(<ActivityList />)
    deleteIt('Two')

    expect(screen.getByRole('button', { name: 'Delete Six' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete Seven' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Show all (6)' })).toBeInTheDocument()
  })
})
