import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { useCalendarStore } from './index'
import { useUndoDelete, UNDO_FOR } from './undoDelete'
import type { Activity, ActivityLog } from '../types'

const activity = (id: string, name: string): Activity => ({
  id,
  name,
  color: '#3B82F6',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})

const log = (activityId: string, date: string): ActivityLog => ({
  id: `${activityId}-${date}`,
  activityId,
  date,
  completed: true,
  createdAt: `${date}T09:00:00.000Z`,
})

const READ = activity('a1', 'Read 20 minutes')
const WALK = activity('a2', 'Walk')
const WATER = activity('a3', 'Water')

beforeEach(() => {
  vi.useFakeTimers()
  useUndoDelete.setState({ pending: [] })
  useCalendarStore.setState({
    activities: [READ, WALK, WATER],
    logs: [log('a1', '2026-12-01'), log('a1', '2026-12-02'), log('a2', '2026-12-05')],
    firstDayKept: null,
  })
})

afterEach(() => {
  useUndoDelete.getState().clear()
  vi.useRealTimers()
})

describe('deleting with a way back', () => {
  it('deletes at once, as before: the activity and its days are gone from the records', () => {
    useUndoDelete.getState().remove('a2')

    const { activities, logs } = useCalendarStore.getState()
    expect(activities.map((a) => a.id)).toEqual(['a1', 'a3'])
    expect(logs.some((l) => l.activityId === 'a2')).toBe(false)
  })

  it('remembers what went, and where it was in the list', () => {
    useUndoDelete.getState().remove('a2')

    const [removed] = useUndoDelete.getState().pending
    expect(removed.activity).toEqual(WALK)
    expect(removed.before).toEqual(['a1'])
    expect(removed.after).toEqual(['a3'])
    expect(removed.logs.map((l) => l.date)).toEqual(['2026-12-05'])
  })

  it('Undo puts it back in its place, with its days', () => {
    useUndoDelete.getState().remove('a2')
    useUndoDelete.getState().undo('a2')

    const { activities, logs } = useCalendarStore.getState()
    expect(activities.map((a) => a.id)).toEqual(['a1', 'a2', 'a3'])
    expect(logs.filter((l) => l.activityId === 'a2').map((l) => l.date)).toEqual(['2026-12-05'])
    expect(useUndoDelete.getState().pending).toEqual([])
  })

  it('Undo leaves the first day as it was before the deletion', () => {
    // Deleting the only activity done on the first day keeps that day as the first day,
    // so the months before do not start counting from somewhere else. Undo takes that
    // back too: nothing was really deleted.
    useUndoDelete.getState().remove('a1')
    expect(useCalendarStore.getState().firstDayKept).toBe('2026-12-01')

    useUndoDelete.getState().undo('a1')
    expect(useCalendarStore.getState().firstDayKept).toBe(null)
  })

  it(`after ${UNDO_FOR / 1000} seconds the deletion stands and Undo does nothing`, () => {
    useUndoDelete.getState().remove('a2')
    vi.advanceTimersByTime(UNDO_FOR)

    expect(useUndoDelete.getState().pending).toEqual([])
    useUndoDelete.getState().undo('a2')
    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['a1', 'a3'])
  })

  it('a second deletion of the same activity gets its own full time', () => {
    useUndoDelete.getState().remove('a2')
    vi.advanceTimersByTime(UNDO_FOR - 1000)
    useUndoDelete.getState().undo('a2')
    useUndoDelete.getState().remove('a2')

    // The first deletion's clock runs out here, and it must not take the second with it.
    vi.advanceTimersByTime(2000)
    expect(useUndoDelete.getState().pending.map((r) => r.activity.id)).toEqual(['a2'])

    vi.advanceTimersByTime(UNDO_FOR)
    expect(useUndoDelete.getState().pending).toEqual([])
  })

  it('two deletions in a row come back each to its own place', () => {
    useUndoDelete.getState().remove('a1')
    useUndoDelete.getState().remove('a2')
    useUndoDelete.getState().undo('a1')
    useUndoDelete.getState().undo('a2')

    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['a1', 'a2', 'a3'])
  })

  it('the same, put back in the other order', () => {
    useUndoDelete.getState().remove('a1')
    useUndoDelete.getState().remove('a2')
    useUndoDelete.getState().undo('a2')
    useUndoDelete.getState().undo('a1')

    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['a1', 'a2', 'a3'])
  })

  it('the last one in the list goes back last', () => {
    useUndoDelete.getState().remove('a3')
    useUndoDelete.getState().remove('a2')
    useUndoDelete.getState().undo('a3')
    useUndoDelete.getState().undo('a2')

    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['a1', 'a2', 'a3'])
  })

  it('does not bring back an activity that is already there again', () => {
    useUndoDelete.getState().remove('a2')
    // Brought back some other way in the meantime, by an import of a backup.
    useCalendarStore.setState((state) => ({ activities: [...state.activities, WALK] }))
    useUndoDelete.getState().undo('a2')

    expect(useCalendarStore.getState().activities.filter((a) => a.id === 'a2')).toHaveLength(1)
  })

  it('nothing to remember for an activity that is not there', () => {
    expect(useUndoDelete.getState().remove('nope')).toBe(null)
    expect(useUndoDelete.getState().pending).toEqual([])
  })
})

describe('the first day, with more than one deletion waiting', () => {
  // Walk's oldest day is 2026-11-01 here, older than Read's 2026-12-01.
  beforeEach(() => {
    useCalendarStore.setState({
      logs: [log('a1', '2026-12-01'), log('a2', '2026-11-01')],
      firstDayKept: null,
    })
  })
  const kept = () => useCalendarStore.getState().firstDayKept

  it('goes back to where it was when both are put back, oldest first', () => {
    const { remove, undo } = useUndoDelete.getState()
    remove('a1')
    expect(kept()).toBe('2026-12-01')
    remove('a2')
    expect(kept()).toBe('2026-11-01')
    undo('a1')
    expect(kept()).toBe('2026-11-01')
    undo('a2')
    expect(kept()).toBe(null)
  })

  it('and newest first', () => {
    const { remove, undo } = useUndoDelete.getState()
    remove('a1')
    remove('a2')
    undo('a2')
    expect(kept()).toBe('2026-12-01')
    undo('a1')
    expect(kept()).toBe(null)
  })

  // A deletion whose time ran out stands, and so does the day it kept.
  it('keeps the day of a deletion whose time ran out in between', () => {
    const { remove } = useUndoDelete.getState()
    remove('a1')
    vi.advanceTimersByTime(UNDO_FOR / 2)
    remove('a2')
    vi.advanceTimersByTime(UNDO_FOR / 2)
    // Read stands now; Walk can still come back.
    useUndoDelete.getState().undo('a2')
    expect(kept()).toBe('2026-12-01')
  })

  // An import that replaces everything moves the first day under a waiting deletion: what
  // stands is then what the import left, not what was there before it.
  it('starts again from what an import left, for the next deletion', () => {
    const { remove, undo } = useUndoDelete.getState()
    remove('a1')
    useCalendarStore.getState().replaceRecords([WALK], [log('a2', '2026-11-01')])
    expect(kept()).toBe('2026-11-01')
    remove('a2')
    undo('a2')
    expect(kept()).toBe('2026-11-01')
  })

  it('is left alone when something else has moved it since', () => {
    const { remove, undo } = useUndoDelete.getState()
    remove('a1')
    useCalendarStore.setState({ firstDayKept: '2020-01-01' })
    undo('a1')
    expect(kept()).toBe('2020-01-01')
  })
})

describe('Ctrl+Z', () => {
  const press = (target: EventTarget, init: KeyboardEventInit) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true, ...init }))

  it('undoes the last deletion while it can still be undone', () => {
    useUndoDelete.getState().remove('a1')
    useUndoDelete.getState().remove('a2')
    press(document.body, { ctrlKey: true })

    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['a2', 'a3'])
    expect(useUndoDelete.getState().pending.map((r) => r.activity.id)).toEqual(['a1'])
  })

  it('Cmd+Z does the same on a Mac', () => {
    useUndoDelete.getState().remove('a2')
    press(document.body, { metaKey: true })

    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['a1', 'a2', 'a3'])
  })

  it('leaves the keys to a field somebody is writing in', () => {
    useUndoDelete.getState().remove('a2')
    const field = document.createElement('input')
    document.body.appendChild(field)
    press(field, { ctrlKey: true })
    field.remove()

    expect(useUndoDelete.getState().pending).toHaveLength(1)
  })

  it('Ctrl+Shift+Z is not undo', () => {
    useUndoDelete.getState().remove('a2')
    press(document.body, { ctrlKey: true, shiftKey: true })

    expect(useUndoDelete.getState().pending).toHaveLength(1)
  })
})
