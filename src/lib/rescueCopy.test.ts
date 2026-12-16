import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { startAgain, readStoredAsIs } from './rescueCopy'
import { useRescueStore } from '../store/rescue'
import { STORAGE_KEY } from '../store'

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
   * Opening again over a key that is still there is the same screen again, and pressing
   * again is the same failure: a loop. So it only opens again once the key is gone.
   */
  it('does not open again when the data could not be removed', () => {
    stranded()
    useRescueStore.setState({ copied: STORED })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    })

    expect(startAgain()).toBe(false)
    expect(reopen).not.toHaveBeenCalled()
  })

  it('does not open again when removing it did not take', () => {
    stranded()
    useRescueStore.setState({ copied: STORED })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {})

    expect(startAgain()).toBe(false)
    expect(reopen).not.toHaveBeenCalled()
  })

  it('removes only the stored data, then opens Daylo again', () => {
    stranded()
    useRescueStore.setState({ copied: STORED })
    localStorage.setItem('something-else', 'kept')

    expect(startAgain()).toBe(true)
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem('something-else')).toBe('kept')
    expect(reopen).toHaveBeenCalledOnce()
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
