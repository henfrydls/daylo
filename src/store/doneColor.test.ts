import { describe, it, expect, beforeEach } from 'vitest'
import { useCalendarStore } from './index'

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

  it('refuses a value that is not a string, as it refuses any other wrong field', async () => {
    stored({ doneColor: 3 })
    await useCalendarStore.persist.rehydrate()
    expect(useCalendarStore.getState().doneColor).not.toBe(3)
  })
})
