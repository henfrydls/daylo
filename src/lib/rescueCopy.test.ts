import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { startAgain, readStoredAsIs } from './rescueCopy'
import { useRescueStore } from '../store/rescue'
import { STORAGE_KEY, PERSIST_VERSION } from '../store'
import { THIS_VERSION } from './whatsNew'

const reopen = vi.hoisted(() => vi.fn())
vi.mock('./reopen', () => ({ reopen }))

const STORED = '{"state":{"activities":[{"id":"a","name":"Run"}],"logs":[truncated'

beforeEach(() => {
  reopen.mockReset()
  localStorage.clear()
  useRescueStore.setState({ failure: null, copied: null })
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

/**
 * The only code in Daylo that deletes the data on purpose.
 *
 * The screen offers it only after the copy is saved, and that is not enough on its own: a
 * hidden button is one stray render away from a shown one. So the deleting itself asks
 * again, every time, and refuses unless the bytes it is about to remove are exactly the
 * bytes somebody already has a copy of.
 */
describe('starting again', () => {
  const stranded = () => {
    localStorage.setItem(STORAGE_KEY, STORED)
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED } })
  }

  it('refuses before any copy has been saved', () => {
    stranded()

    expect(startAgain()).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBe(STORED)
    expect(reopen).not.toHaveBeenCalled()
  })

  it('refuses when what is on the disk is not what was copied', () => {
    stranded()
    useRescueStore.setState({ copied: STORED })
    localStorage.setItem(STORAGE_KEY, `${STORED}, and more since`)

    expect(startAgain()).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBe(`${STORED}, and more since`)
    expect(reopen).not.toHaveBeenCalled()
  })

  // Daylo opened fine: there is nothing to start again from, whatever was copied once.
  it('refuses when the data did not fail to open', () => {
    localStorage.setItem(STORAGE_KEY, STORED)
    useRescueStore.setState({ failure: null, copied: STORED })

    expect(startAgain()).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBe(STORED)
    expect(reopen).not.toHaveBeenCalled()
  })

  it('refuses when the copy is of something other than what failed to open', () => {
    stranded()
    useRescueStore.setState({ copied: 'something else' })
    localStorage.setItem(STORAGE_KEY, 'something else')

    expect(startAgain()).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBe('something else')
    expect(reopen).not.toHaveBeenCalled()
  })

  /**
   * Opening again over the value that would not open is the same screen again, and pressing
   * again is the same failure: a loop. So it only opens again once that value is gone.
   */
  it('does not open again when the data could not be replaced', () => {
    stranded()
    useRescueStore.setState({ copied: STORED })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    })

    expect(startAgain()).toBe(false)
    expect(reopen).not.toHaveBeenCalled()
  })

  it('does not open again when replacing it did not take', () => {
    stranded()
    useRescueStore.setState({ copied: STORED })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {})

    expect(startAgain()).toBe(false)
    expect(reopen).not.toHaveBeenCalled()
  })

  it('replaces only the stored data, then opens Daylo again', () => {
    stranded()
    useRescueStore.setState({ copied: STORED })
    localStorage.setItem('something-else', 'kept')

    expect(startAgain()).toBe(true)
    expect(localStorage.getItem(STORAGE_KEY)).not.toBe(STORED)
    expect(localStorage.getItem('something-else')).toBe('kept')
    expect(reopen).toHaveBeenCalledOnce()
  })
})

/**
 * What starting again leaves on the disk, and why it is not simply nothing.
 *
 * Nothing at all is a new installation, and a new installation turns the check-in on
 * (#221). Somebody who had turned it off, and then lost data Daylo could not open, would
 * have it turned back on by the button that was meant to help them. So the check-in is
 * written down as decided, and off, unless what was stored says plainly that it was on.
 * No way out of this screen turns on something the person turned off.
 */
describe('what starting again leaves on the disk', () => {
  const startFrom = (raw: string) => {
    localStorage.setItem(STORAGE_KEY, raw)
    useRescueStore.setState({ failure: { reason: 'unreadable', raw }, copied: raw })
    expect(startAgain()).toBe(true)
    const left = localStorage.getItem(STORAGE_KEY)
    return left === null ? null : JSON.parse(left)
  }
  // A value that parses and still did not open: a version this build cannot read.
  const stored = (state: Record<string, unknown>) =>
    JSON.stringify({ state: { activities: [{ id: 'a' }], ...state }, version: 7 })

  it('leaves the check-in off when it was off', () => {
    const left = startFrom(stored({ checkinEnabled: false, checkinId: null }))

    expect(left.state.checkinEnabled).toBe(false)
    expect(left.state.checkinId).toBeNull()
  })

  it('leaves the check-in off when what was stored cannot be read', () => {
    const left = startFrom(STORED)

    expect(left.state.checkinEnabled).toBe(false)
    expect(left.state.checkinId).toBeNull()
  })

  it('leaves the check-in off when what was stored does not say', () => {
    expect(startFrom(stored({})).state.checkinEnabled).toBe(false)
  })

  // Only a plain true is on. Anything else is not knowing, and not knowing is off.
  it('leaves the check-in off when it says something other than on', () => {
    expect(startFrom(stored({ checkinEnabled: 'true', checkinId: 'x' })).state.checkinEnabled).toBe(
      false
    )
  })

  /**
   * On stays on, and under the same id: a new one would count this copy twice, once as the
   * copy it was and once as a new installation that never happened.
   */
  it('leaves the check-in on, under the same id, when it was on', () => {
    const left = startFrom(stored({ checkinEnabled: true, checkinId: 'id-of-this-copy' }))

    expect(left.state.checkinEnabled).toBe(true)
    expect(left.state.checkinId).toBe('id-of-this-copy')
  })

  // On, with no id to carry on under: a new installation, which turns it on with a new one.
  it('leaves nothing when the check-in was on and had no id', () => {
    expect(startFrom(stored({ checkinEnabled: true, checkinId: null }))).toBeNull()
  })

  it('does not open again when it was on, had no id, and the data could not be removed', () => {
    const raw = stored({ checkinEnabled: true })
    localStorage.setItem(STORAGE_KEY, raw)
    useRescueStore.setState({ failure: { reason: 'unreadable', raw }, copied: raw })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {})

    expect(startAgain()).toBe(false)
    expect(reopen).not.toHaveBeenCalled()
  })

  // The same rule for the other switch that is on until somebody turns it off.
  it('keeps the update check off when it was off', () => {
    expect(startFrom(stored({ updatesEnabled: false })).state.updatesEnabled).toBe(false)
    expect(startFrom(stored({ updatesEnabled: true })).state.updatesEnabled).toBeUndefined()
  })

  /**
   * What is left has to open: written under this build's version, with nothing in it the
   * store would refuse, and with this version marked as run, so the first launch after is
   * not taken for an update and does not say what changed.
   */
  it('leaves a state this build opens, under its version, with nothing else in it', () => {
    const left = startFrom(STORED)

    expect(left.version).toBe(PERSIST_VERSION)
    expect(left.state).toEqual({
      checkinEnabled: false,
      checkinId: null,
      lastVersionRan: THIS_VERSION,
    })
  })
})

describe('reading what is stored, as it is', () => {
  it('hands back the stored text untouched', () => {
    localStorage.setItem(STORAGE_KEY, STORED)

    expect(readStoredAsIs()).toBe(STORED)
  })

  it('hands back nothing when nothing is stored', () => {
    expect(readStoredAsIs()).toBeNull()
  })

  // Called from the screen for a failure; it may not add one of its own.
  it('hands back nothing when the storage refuses, instead of throwing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })

    expect(readStoredAsIs()).toBeNull()
  })
})
