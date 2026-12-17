import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, within, act, fireEvent } from '@testing-library/react'
import { ActivityList } from './ActivityList'
import { useCalendarStore } from '../../store'
import { useUndoDelete } from '../../store/undoDelete'
import type { Activity } from '../../types'

/**
 * Deleting from the form the pencil opens (#333). On a touch screen the row shows only its
 * pencil, so the name keeps the room of the bin, and "Delete activity" is in the form. Which
 * of the two is drawn is CSS, which jsdom does not apply: what can be seen where is in
 * e2e/sidebar-names.spec.ts. This is the way through, with the real form.
 */

const activity = (id: string, name: string): Activity => ({
  id,
  name,
  color: '#3B82F6',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})

function settle() {
  act(() => {
    vi.advanceTimersByTime(400)
  })
}

const form = () => screen.queryByRole('dialog', { name: 'Edit Activity' })
const question = () => screen.queryByTestId('delete-activity-confirm')

function askFromTheForm(name: string) {
  fireEvent.click(screen.getByRole('button', { name: `Edit ${name}` }))
  settle()
  fireEvent.click(within(form()!).getByRole('button', { name: 'Delete activity' }))
  settle()
}

beforeEach(() => {
  vi.useFakeTimers()
  useUndoDelete.getState().clear()
  useCalendarStore.setState({
    activities: [activity('a1', 'Read'), activity('a2', 'Walk')],
    logs: [],
    firstDayKept: null,
  })
})

afterEach(() => {
  useUndoDelete.getState().clear()
  vi.useRealTimers()
})

describe('Delete activity, in the form that edits one', () => {
  it('asks the same question, over the form', () => {
    render(<ActivityList />)
    askFromTheForm('Walk')

    expect(within(question()!).getByText('Delete "Walk"?')).toBeInTheDocument()
    expect(within(question()!).getByText('It has no logged days.')).toBeInTheDocument()
    expect(form()).not.toBeNull()
  })

  it('Cancel goes back to the form, and nothing is deleted', () => {
    render(<ActivityList />)
    askFromTheForm('Walk')
    fireEvent.click(within(question()!).getByRole('button', { name: 'Cancel' }))
    settle()

    expect(question()).toBeNull()
    expect(form()).not.toBeNull()
    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['a1', 'a2'])
  })

  it('Delete closes both, and leaves the struck row with Undo', () => {
    render(<ActivityList />)
    askFromTheForm('Walk')
    fireEvent.click(within(question()!).getByRole('button', { name: 'Delete' }))
    settle()

    expect(question()).toBeNull()
    expect(form()).toBeNull()
    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['a1'])
    const gone = screen.getByTestId('activity-gone')
    expect(within(gone).getByText('Walk')).toHaveClass('line-through')
    expect(within(gone).getByRole('button', { name: 'Undo deleting Walk' })).toHaveFocus()
  })

  it('is not in the form that makes a new one', () => {
    render(<ActivityList />)
    fireEvent.click(screen.getByTestId('add-activity-button'))
    settle()

    const created = screen.getByRole('dialog', { name: 'New Activity' })
    expect(within(created).queryByRole('button', { name: 'Delete activity' })).toBeNull()
  })
})
