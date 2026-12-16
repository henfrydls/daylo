import { describe, it, expect, beforeEach } from 'vitest'
import { useCalendarStore } from './index'
import { useRescueStore } from './rescue'

const KEY = 'simple-calendar-storage'
/**
 * The storage adapter defers its writes and, while one waits, answers with it rather than
 * with the disk (see hydration-failure.test.ts). Waiting lets the write land first.
 */
const settle = () => new Promise((done) => setTimeout(done, 20))
const stored = (state: Record<string, unknown>) =>
  localStorage.setItem(
    KEY,
    JSON.stringify({ state: { activities: [], logs: [], ...state }, version: 0 })
  )

describe('the color of a completed day, kept (#207)', () => {
  beforeEach(async () => {
    useCalendarStore.setState({ doneColor: 'green' })
    await settle()
    localStorage.clear()
  })

  it('is written with the rest', async () => {
    useCalendarStore.getState().setDoneColor('purple')
    await settle()
    expect(JSON.parse(localStorage.getItem(KEY)!).state.doneColor).toBe('purple')
  })

  it('opens data written before it existed as green', async () => {
    stored({})
    await useCalendarStore.persist.rehydrate()
    expect(useCalendarStore.getState().doneColor).toBe('green')
  })

  // From a later build: drawn green, not refused, and not rewritten.
  it('opens an id this build does not know, as it was', async () => {
    stored({ doneColor: 'teal' })
    await useCalendarStore.persist.rehydrate()
    expect(useCalendarStore.getState().doneColor).toBe('teal')
  })

  // A preference is not a reason to keep somebody from their data (#322): the wrong
  // value is dropped, the default is used, and everything else opens as it was.
  it('opens a value that is not a string as the default, with the rest of the data', async () => {
    useRescueStore.setState({ failure: null })
    stored({
      doneColor: 3,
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
    expect(useCalendarStore.getState().doneColor).toBe('green')
    expect(useCalendarStore.getState().activities.map((a) => a.name)).toEqual(['Read'])
  })

  it('opens an object, null or a list there as the default as well', async () => {
    for (const wrong of [{ id: 'x' }, null, ['x'], true]) {
      // Each value that opens leaves a write waiting, and while it waits the adapter
      // answers with it rather than with the disk: without this, only the first value
      // would be read at all.
      await settle()
      useRescueStore.setState({ failure: null })
      stored({ doneColor: wrong })
      await useCalendarStore.persist.rehydrate()
      expect(useRescueStore.getState().failure).toBeNull()
      expect(useCalendarStore.getState().doneColor).toBe('green')
    }
  })
})
