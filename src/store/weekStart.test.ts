import { describe, it, expect, beforeEach } from 'vitest'
import { useCalendarStore } from './index'
import { useRescueStore } from './rescue'
import { weekStartsOn } from '../lib/weekStart'
import { exportToCSV, exportToJSON } from '../lib/dataExport'

const KEY = 'simple-calendar-storage'
/** Writes are deferred; waiting lets one land first (see activitiesButton.test.ts). */
const settle = () => new Promise((done) => setTimeout(done, 20))
const stored = (state: Record<string, unknown>) =>
  localStorage.setItem(
    KEY,
    JSON.stringify({ state: { activities: [], logs: [], ...state }, version: 0 })
  )

describe('the day the week starts on, kept (#348)', () => {
  beforeEach(async () => {
    useCalendarStore.setState({ weekStart: 'sunday' })
    await settle()
    localStorage.clear()
  })

  it('is Sunday for somebody who never chose', () => {
    expect(useCalendarStore.getInitialState().weekStart).toBe('sunday')
  })

  it('is written with the rest', async () => {
    useCalendarStore.getState().setWeekStart('monday')
    await settle()
    expect(JSON.parse(localStorage.getItem(KEY)!).state.weekStart).toBe('monday')
  })

  it('comes back from the disk as it was chosen', async () => {
    stored({ weekStart: 'monday' })
    await useCalendarStore.persist.rehydrate()
    expect(weekStartsOn(useCalendarStore.getState().weekStart)).toBe(1)
  })

  // Somebody updating from 1.6.5: nothing on the disk says, and the week stays on Sunday.
  it('opens data written before it existed on Sunday', async () => {
    stored({ doneColor: 'blue' })
    await useCalendarStore.persist.rehydrate()
    expect(useCalendarStore.getState().doneColor).toBe('blue')
    expect(useCalendarStore.getState().weekStart).toBe('sunday')
  })

  // From a later build: drawn as Sunday, not refused, and not rewritten until somebody chooses.
  it('keeps a word this build does not know, and draws it as Sunday', async () => {
    stored({ weekStart: 'saturday' })
    await useCalendarStore.persist.rehydrate()
    expect(useCalendarStore.getState().weekStart).toBe('saturday')
    expect(weekStartsOn(useCalendarStore.getState().weekStart)).toBe(0)
  })

  // A preference is not a reason to keep somebody from their data (#322).
  it('opens a value that is not a string as Sunday, with the rest of the data', async () => {
    useRescueStore.setState({ failure: null })
    stored({
      weekStart: 3,
      activities: [
        {
          id: 'a1',
          name: 'Read',
          color: '#10B981',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    })
    await useCalendarStore.persist.rehydrate()
    expect(useRescueStore.getState().failure).toBeNull()
    expect(useCalendarStore.getState().weekStart).toBe('sunday')
    expect(useCalendarStore.getState().activities.map((a) => a.name)).toEqual(['Read'])
  })
})

// A backup is the records, not how somebody likes to see them on this device (#348).
describe('the day the week starts on, and a backup', () => {
  const read = {
    id: 'a1',
    name: 'Read',
    color: '#10B981',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }

  beforeEach(() => {
    useCalendarStore.setState({ weekStart: 'monday', activities: [read], logs: [] })
  })

  it('is not in an export', () => {
    const { activities, logs } = useCalendarStore.getState()
    expect(exportToJSON(activities, logs)).not.toMatch(/weekStart|monday/i)
    expect(exportToCSV(activities, logs)).not.toMatch(/weekStart|monday/i)
  })

  it('stays as it was after an import, merged or replacing everything', () => {
    useCalendarStore.getState().mergeRecords([read], [])
    expect(useCalendarStore.getState().weekStart).toBe('monday')
    useCalendarStore.getState().replaceRecords([read], [])
    expect(useCalendarStore.getState().weekStart).toBe('monday')
  })
})
