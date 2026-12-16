import { describe, it, expect, beforeEach } from 'vitest'
import { buttonPlace, useCalendarStore } from './index'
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

describe('the place of the activities button, kept (#209)', () => {
  beforeEach(async () => {
    useCalendarStore.setState({ activitiesButton: 'top' })
    await settle()
    localStorage.clear()
  })

  it('is at the top for somebody who never chose', () => {
    expect(useCalendarStore.getInitialState().activitiesButton).toBe('top')
  })

  it('is written with the rest', async () => {
    useCalendarStore.getState().setActivitiesButton('floating')
    await settle()
    expect(JSON.parse(localStorage.getItem(KEY)!).state.activitiesButton).toBe('floating')
  })

  it('comes back from the disk as it was chosen', async () => {
    stored({ activitiesButton: 'floating' })
    await useCalendarStore.persist.rehydrate()
    expect(buttonPlace(useCalendarStore.getState().activitiesButton)).toBe('floating')
  })

  // Somebody updating: their data was written before the field existed, and the button
  // moves to the top for them too.
  it('opens data written before it existed at the top', async () => {
    stored({ doneColor: 'blue' })
    await useCalendarStore.persist.rehydrate()
    expect(useCalendarStore.getState().doneColor).toBe('blue')
    expect(buttonPlace(useCalendarStore.getState().activitiesButton)).toBe('top')
  })

  // From a later build: drawn at the top, not refused, and not rewritten.
  it('opens a place this build does not know, as it was, and draws it at the top', async () => {
    stored({ activitiesButton: 'sidebar' })
    await useCalendarStore.persist.rehydrate()
    expect(useCalendarStore.getState().activitiesButton).toBe('sidebar')
    expect(buttonPlace('sidebar')).toBe('top')
  })

  // A preference is not a reason to keep somebody from their data (#322): the wrong
  // value is dropped, the default is used, and everything else opens as it was.
  it('opens a value that is not a string as the default, with the rest of the data', async () => {
    useRescueStore.setState({ failure: null })
    stored({
      activitiesButton: 1,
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
    expect(useCalendarStore.getState().activitiesButton).toBe('top')
    expect(useCalendarStore.getState().activities.map((a) => a.name)).toEqual(['Read'])
  })

  it('opens an object, null or a list there as the default as well', async () => {
    for (const wrong of [{ id: 'x' }, null, ['x'], true]) {
      // Each value that opens leaves a write waiting, and while it waits the adapter
      // answers with it rather than with the disk: without this, only the first value
      // would be read at all.
      await settle()
      useRescueStore.setState({ failure: null })
      stored({ activitiesButton: wrong })
      await useCalendarStore.persist.rehydrate()
      expect(useRescueStore.getState().failure).toBeNull()
      expect(useCalendarStore.getState().activitiesButton).toBe('top')
    }
  })
})

describe('buttonPlace', () => {
  it('reads each place it knows, and anything else as the top', () => {
    expect(buttonPlace('top')).toBe('top')
    expect(buttonPlace('floating')).toBe('floating')
    expect(buttonPlace('')).toBe('top')
    expect(buttonPlace('Floating')).toBe('top')
  })
})
