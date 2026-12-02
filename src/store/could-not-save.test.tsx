import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

/**
 * When the disk refuses a write: full, or blocked.
 *
 * It is the one moment Daylo knows it is about to lose something and can still prevent it,
 * because what was not written is still in memory and Export still works. The notice used
 * to be in Spanish in an app in English, went away by itself after 3 seconds, and came once
 * per session whatever happened after it.
 *
 * Each test imports the store afresh, because whether a failure has been reported lives in
 * the module, and a test that inherited the one before it would prove nothing.
 */
describe('a write the disk refuses', { timeout: 30_000 }, () => {
  let setItem: ReturnType<typeof vi.spyOn>

  async function freshStore() {
    const store = await import('./index')
    const notice = await import('./saveNotice')
    const toast = await import('./toast')
    return { ...store, ...notice, ...toast }
  }

  const refuseWrites = () => {
    setItem.mockImplementation(() => {
      throw new DOMException('quota exceeded', 'QuotaExceededError')
    })
  }
  const acceptWrites = () => setItem.mockRestore()

  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
    localStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setItem = vi.spyOn(Storage.prototype, 'setItem')
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('says so in English, and stays until it is closed', async () => {
    const { useCalendarStore, useSaveNotice, COULD_NOT_SAVE } = await freshStore()
    const { SaveNotice } = await import('../components/data/SaveNotice')
    refuseWrites()

    useCalendarStore.getState().addActivity('Run')
    act(() => void vi.advanceTimersByTime(10))
    const Shown = () => {
      const up = useSaveNotice((s) => s.up)
      return up ? <SaveNotice onExport={() => {}} /> : null
    }
    render(<Shown />)

    expect(COULD_NOT_SAVE).toBe(
      'Daylo could not save your last changes. Export a backup now so nothing is lost.'
    )
    expect(screen.getByText(COULD_NOT_SAVE)).toBeInTheDocument()

    act(() => void vi.advanceTimersByTime(3_000))
    expect(screen.getByText(COULD_NOT_SAVE)).toBeInTheDocument()
    act(() => void vi.advanceTimersByTime(27_000))
    expect(screen.getByText(COULD_NOT_SAVE)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(COULD_NOT_SAVE)).not.toBeInTheDocument()
    expect(useSaveNotice.getState().up).toBe(false)
  })

  // It is a card now, not a toast: nothing about it goes through the toasts any more,
  // which go after three seconds and stack in a corner.
  it('is not a toast', async () => {
    const { useCalendarStore, useToastStore, useSaveNotice } = await freshStore()
    refuseWrites()

    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)

    expect(useSaveNotice.getState().up).toBe(true)
    expect(useToastStore.getState().toasts).toEqual([])
  })

  // What App reads to keep everything else that interrupts out of the way, for the rest
  // of the session, the way the update sheet and the question with stars keep out of each
  // other's (#300).
  it('remembers that it came up in this session after it is closed', async () => {
    const { useCalendarStore, useSaveNotice } = await freshStore()
    expect(useSaveNotice.getState().shown).toBe(false)
    refuseWrites()

    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)
    useSaveNotice.getState().close()

    expect(useSaveNotice.getState().up).toBe(false)
    expect(useSaveNotice.getState().shown).toBe(true)
  })

  // Every tap is a write. A notice per tap would bury the screen under copies of itself.
  it('says it once while the writes keep failing, even after it is closed', async () => {
    const { useCalendarStore, useSaveNotice } = await freshStore()
    refuseWrites()

    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)
    useSaveNotice.getState().close()
    useCalendarStore.getState().addActivity('Swim')
    vi.advanceTimersByTime(10)

    expect(useSaveNotice.getState().up).toBe(false)
  })

  // A write that went through is the disk working again. If it stops after that, that is
  // new, and the person has to hear about it again.
  it('says it again when the disk fails again after a write went through', async () => {
    const { useCalendarStore, useSaveNotice } = await freshStore()
    const said = () => (useSaveNotice.getState().up ? 1 : 0)

    refuseWrites()
    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)
    expect(said()).toBe(1)
    useSaveNotice.getState().close()

    acceptWrites()
    useCalendarStore.getState().addActivity('Swim')
    vi.advanceTimersByTime(10)

    setItem = vi.spyOn(Storage.prototype, 'setItem')
    refuseWrites()
    useCalendarStore.getState().addActivity('Walk')
    vi.advanceTimersByTime(10)
    expect(said()).toBe(1)
  })

  // The disk works again, so the notice is no longer true. Left up, it would ask for a
  // backup that is no longer needed, and the next real failure would look like the old one.
  it('goes away by itself once a later write goes through', async () => {
    const { useCalendarStore, useSaveNotice } = await freshStore()

    refuseWrites()
    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)
    expect(useSaveNotice.getState().up).toBe(true)

    acceptWrites()
    useCalendarStore.getState().addActivity('Swim')
    vi.advanceTimersByTime(10)

    expect(useSaveNotice.getState().up).toBe(false)
  })

  // Closing it is not the same as the problem going away. Once per tap would bury the
  // screen; never again would leave somebody losing changes for the rest of the day
  // because they closed one notice in the morning.
  it('says it again five minutes later if it was closed and the writes still fail', async () => {
    const { useCalendarStore, useSaveNotice } = await freshStore()
    const said = () => (useSaveNotice.getState().up ? 1 : 0)

    refuseWrites()
    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)
    useSaveNotice.getState().close()

    vi.advanceTimersByTime(4 * 60_000 + 59_000)
    useCalendarStore.getState().addActivity('Swim')
    vi.advanceTimersByTime(10)
    expect(said()).toBe(0)

    vi.advanceTimersByTime(1_000)
    useCalendarStore.getState().addActivity('Walk')
    vi.advanceTimersByTime(10)
    expect(said()).toBe(1)
  })

  // The five minutes are a rest from the notice, so they start when the person sends it
  // away. Counted from when it appeared, a notice read for ten minutes and then closed
  // would come straight back on the next tap.
  it('counts the five minutes from when it was closed, not from when it appeared', async () => {
    const { useCalendarStore, useSaveNotice } = await freshStore()
    const said = () => (useSaveNotice.getState().up ? 1 : 0)

    refuseWrites()
    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)
    vi.advanceTimersByTime(10 * 60_000)
    useSaveNotice.getState().close()

    vi.advanceTimersByTime(2 * 60_000)
    useCalendarStore.getState().addActivity('Swim')
    vi.advanceTimersByTime(10)
    expect(said()).toBe(0)

    vi.advanceTimersByTime(3 * 60_000)
    useCalendarStore.getState().addActivity('Walk')
    vi.advanceTimersByTime(10)
    expect(said()).toBe(1)
  })

  it('says it again if the clock went back after it was closed', async () => {
    const { useCalendarStore, useSaveNotice } = await freshStore()
    const said = () => (useSaveNotice.getState().up ? 1 : 0)

    refuseWrites()
    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)
    useSaveNotice.getState().close()

    // The device's clock is put back an hour, as a wrong clock being corrected does.
    // Without care the time since closing reads as negative and the notice stays quiet
    // for that hour while the writes keep failing.
    vi.setSystemTime(Date.now() - 60 * 60_000)
    useCalendarStore.getState().addActivity('Swim')
    vi.advanceTimersByTime(10)
    expect(said()).toBe(1)
  })

  // Fail, go through, fail again: the second failure is new and is said, but as the one
  // card, never a second copy stacked over the first.
  it('does not stack a second copy over one still on the screen', async () => {
    const { useCalendarStore, useSaveNotice } = await freshStore()
    const { SaveNotice } = await import('../components/data/SaveNotice')
    const Shown = () => {
      const up = useSaveNotice((s) => s.up)
      return up ? <SaveNotice onExport={() => {}} /> : null
    }
    render(<Shown />)

    refuseWrites()
    act(() => {
      useCalendarStore.getState().addActivity('Run')
      vi.advanceTimersByTime(10)
    })
    expect(screen.getAllByTestId('save-notice')).toHaveLength(1)

    acceptWrites()
    act(() => {
      useCalendarStore.getState().addActivity('Swim')
      vi.advanceTimersByTime(10)
    })

    setItem = vi.spyOn(Storage.prototype, 'setItem')
    refuseWrites()
    act(() => {
      useCalendarStore.getState().addActivity('Walk')
      vi.advanceTimersByTime(10)
    })

    expect(screen.getAllByTestId('save-notice')).toHaveLength(1)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  it('still lets an ordinary notice go after 3 seconds', async () => {
    const { useToastStore } = await freshStore()

    useToastStore.getState().addToast('Saved', 'success')
    vi.advanceTimersByTime(3_000)

    expect(useToastStore.getState().toasts).toEqual([])
  })
})
