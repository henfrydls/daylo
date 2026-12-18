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

  // It used to go with the toasts after 3 seconds. Now it has ten, and longer while
  // somebody is on it (below), and the cross takes it at any time.
  it('says so in English, outlasts a toast, and the cross closes it', async () => {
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

    expect(COULD_NOT_SAVE).toBe('Daylo could not save your last changes.')
    expect(screen.getByText(COULD_NOT_SAVE)).toBeInTheDocument()

    act(() => void vi.advanceTimersByTime(3_000))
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
  // of the session, the way the question with stars and the reminder offer keep out of
  // each other's (#300, #326).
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

  // A new session of notices (a new day, or back after half an hour away) does not let go
  // of it while the writes still fail: it will come back five minutes after it was closed,
  // and anything that put itself up in between would be talked over by it (#326).
  it('keeps the session through a new one while the writes still fail', async () => {
    const { useCalendarStore, useSaveNotice } = await freshStore()
    refuseWrites()

    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)
    useSaveNotice.getState().close()

    useCalendarStore.getState().startNoticeSession()
    expect(useSaveNotice.getState().shown).toBe(true)
    useCalendarStore.getState().startNewDay('2026-12-17')
    expect(useSaveNotice.getState().shown).toBe(true)
  })

  // Once a write goes through there is no run of failures left to hold it for.
  it('lets the next session go once a write has gone through', async () => {
    const { useCalendarStore, useSaveNotice } = await freshStore()
    refuseWrites()

    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)
    useSaveNotice.getState().close()
    acceptWrites()
    useCalendarStore.getState().addActivity('Swim')
    vi.advanceTimersByTime(10)

    expect(useSaveNotice.getState().shown).toBe(true)
    useCalendarStore.getState().startNoticeSession()
    expect(useSaveNotice.getState().shown).toBe(false)
  })

  // The disk may come back while nobody is looking, and the session that started while it
  // was still failing was only held for the run. Once a write goes through, that session is
  // free again: a card that will not come back cannot keep it.
  it('gives back a session it was only holding for the failures once a write goes through', async () => {
    const { useCalendarStore, useSaveNotice } = await freshStore()
    refuseWrites()

    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)
    useSaveNotice.getState().close()
    useCalendarStore.getState().startNoticeSession()
    expect(useSaveNotice.getState().shown).toBe(true)

    acceptWrites()
    useCalendarStore.getState().addActivity('Swim')
    vi.advanceTimersByTime(10)

    expect(useSaveNotice.getState().shown).toBe(false)
  })

  // But a card that came up in this session keeps it, as before, after the disk recovers.
  it('keeps a session in which the card came up, after a write goes through', async () => {
    const { useCalendarStore, useSaveNotice } = await freshStore()
    refuseWrites()

    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)
    useSaveNotice.getState().close()
    useCalendarStore.getState().startNoticeSession()
    vi.advanceTimersByTime(5 * 60_000)
    useCalendarStore.getState().addActivity('Walk')
    vi.advanceTimersByTime(10)
    expect(useSaveNotice.getState().up).toBe(true)
    useSaveNotice.getState().close()

    acceptWrites()
    useCalendarStore.getState().addActivity('Swim')
    vi.advanceTimersByTime(10)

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

/**
 * The card goes by itself after ten seconds, the way the cross takes it (#330): a ring
 * around the cross empties over those seconds, the time stops while somebody has the
 * pointer, a finger or the focus on the card, and if the writes still fail it comes back
 * five minutes after it went, by the same rule as after the cross.
 */
describe('the card that goes by itself', { timeout: 30_000 }, () => {
  let setItem: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
    localStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setItem = vi.spyOn(Storage.prototype, 'setItem')
    // jsdom says the window never has the focus; a browser in use says it has.
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
    // Back to the document's own answer, after a test that hid the page.
    Reflect.deleteProperty(document, 'visibilityState')
  })

  /** The page hidden or shown, as when the app goes to the background and comes back. */
  const pageIs = (state: 'hidden' | 'visible') =>
    act(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
      document.dispatchEvent(new Event('visibilitychange'))
    })

  const refuseWrites = () => {
    setItem.mockImplementation(() => {
      throw new DOMException('quota exceeded', 'QuotaExceededError')
    })
  }

  /** A write is refused, with the card drawn the way App draws it. */
  async function cardUp() {
    const { useCalendarStore } = await import('./index')
    const { useSaveNotice } = await import('./saveNotice')
    const { SaveNotice } = await import('../components/data/SaveNotice')
    const Shown = () => {
      const up = useSaveNotice((s) => s.up)
      return up ? <SaveNotice onExport={() => {}} /> : null
    }
    refuseWrites()
    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)
    expect(useSaveNotice.getState().up).toBe(true)
    // Drawn from here, so that its ten seconds start now to the millisecond.
    render(
      <>
        <button>Outside</button>
        <Shown />
      </>
    )
    expect(screen.getByTestId('save-notice')).toBeInTheDocument()
    const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
    const card = () => screen.queryByTestId('save-notice')
    return { useCalendarStore, useSaveNotice, wait, card }
  }

  it('is still there a moment before ten seconds, and gone at ten', async () => {
    const { useSaveNotice, wait, card } = await cardUp()

    wait(9_999)
    expect(card()).toBeInTheDocument()
    wait(1)
    expect(card()).not.toBeInTheDocument()
    expect(useSaveNotice.getState().up).toBe(false)
  })

  it('does not go while the pointer is on it, and has ten seconds again after it leaves', async () => {
    const { wait, card } = await cardUp()

    wait(5_000)
    fireEvent.pointerEnter(card()!)
    wait(60_000)
    expect(card()).toBeInTheDocument()

    fireEvent.pointerLeave(card()!)
    wait(9_999)
    expect(card()).toBeInTheDocument()
    wait(1)
    expect(card()).not.toBeInTheDocument()
  })

  it('does not go while the focus is in it, and has ten seconds again after it leaves', async () => {
    const { wait, card } = await cardUp()

    wait(5_000)
    act(() => screen.getByRole('button', { name: 'Export a backup' }).focus())
    wait(60_000)
    expect(card()).toBeInTheDocument()

    // From Export to the cross is still inside: the time stays stopped.
    act(() => screen.getByRole('button', { name: 'Dismiss' }).focus())
    wait(60_000)
    expect(card()).toBeInTheDocument()

    act(() => screen.getByRole('button', { name: 'Outside' }).focus())
    wait(9_999)
    expect(card()).toBeInTheDocument()
    wait(1)
    expect(card()).not.toBeInTheDocument()
  })

  // Going by itself is a close like the cross: the five minutes of rest start when it goes.
  it('comes back five minutes after it went by itself if the writes still fail, and not before', async () => {
    const { useCalendarStore, useSaveNotice, wait } = await cardUp()
    const write = () =>
      act(() => {
        useCalendarStore.getState().addActivity('Again')
        vi.advanceTimersByTime(10)
      })

    wait(10_000)
    expect(useSaveNotice.getState().up).toBe(false)

    // A write ten milliseconds short of five minutes after it went is still quiet...
    wait(5 * 60_000 - 10)
    write()
    expect(useSaveNotice.getState().up).toBe(false)

    // ...and one at five minutes brings it back. (Each write moves the clock 10 ms.)
    write()
    expect(useSaveNotice.getState().up).toBe(true)
  })

  it('leaves the focus where it is when it goes by itself', async () => {
    const { wait, card } = await cardUp()
    const outside = screen.getByRole('button', { name: 'Outside' })
    act(() => outside.focus())

    wait(10_000)
    expect(card()).not.toBeInTheDocument()
    expect(document.activeElement).toBe(outside)
  })

  it('still goes at once when a write goes through', async () => {
    const { useCalendarStore, wait, card } = await cardUp()

    wait(2_000)
    setItem.mockRestore()
    act(() => {
      useCalendarStore.getState().addActivity('Swim')
      vi.advanceTimersByTime(10)
    })
    expect(card()).not.toBeInTheDocument()
  })

  // The ring is how much is left, for whoever sees it. It says nothing to a screen reader,
  // runs for the same ten seconds as the clock and stops when the clock stops.
  it('draws a ring that runs with the clock and is hidden from screen readers', async () => {
    const { card } = await cardUp()
    const ring = screen.getByTestId('save-notice-ring')

    expect(ring.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Dismiss' }).contains(ring)).toBe(true)
    expect(ring.style.animationDuration).toBe('10000ms')
    expect(ring.style.animationPlayState).toBe('running')

    fireEvent.pointerEnter(card()!)
    expect(screen.getByTestId('save-notice-ring').style.animationPlayState).toBe('paused')
    fireEvent.pointerLeave(card()!)
    expect(screen.getByTestId('save-notice-ring').style.animationPlayState).toBe('running')

    act(() => screen.getByRole('button', { name: 'Export a backup' }).focus())
    expect(screen.getByTestId('save-notice-ring').style.animationPlayState).toBe('paused')
  })

  // The ring starts again with the time: a new drawing, full, not the old one carrying on.
  it('draws the ring afresh when the pointer or the focus lets go', async () => {
    const { card } = await cardUp()
    const ring = () => screen.getByTestId('save-notice-ring')

    const first = ring()
    fireEvent.pointerEnter(card()!)
    expect(ring()).toBe(first)
    fireEvent.pointerLeave(card()!)
    const second = ring()
    expect(second).not.toBe(first)

    act(() => screen.getByRole('button', { name: 'Export a backup' }).focus())
    expect(ring()).toBe(second)
    act(() => screen.getByRole('button', { name: 'Outside' }).focus())
    expect(ring()).not.toBe(second)
  })

  // A write that fails as the app goes to the background (the store writes at once on
  // pagehide and on visibilitychange) puts the card up where nobody sees it. Counted from
  // there, it would be gone, and quiet for five minutes, before anybody came back.
  it('counts only while the page can be seen, and has ten whole seconds when it comes back', async () => {
    pageIs('hidden')
    const { wait, card } = await cardUp()
    const first = screen.getByTestId('save-notice-ring')
    expect(first.style.animationPlayState).toBe('paused')

    wait(60_000)
    expect(card()).toBeInTheDocument()

    pageIs('visible')
    expect(screen.getByTestId('save-notice-ring')).not.toBe(first)
    expect(screen.getByTestId('save-notice-ring').style.animationPlayState).toBe('running')
    wait(9_999)
    expect(card()).toBeInTheDocument()
    wait(1)
    expect(card()).not.toBeInTheDocument()
  })

  it('stops again when the page is hidden while it counts', async () => {
    const { wait, card } = await cardUp()

    wait(5_000)
    pageIs('hidden')
    wait(60_000)
    expect(card()).toBeInTheDocument()
    pageIs('visible')
    wait(9_999)
    expect(card()).toBeInTheDocument()
    wait(1)
    expect(card()).not.toBeInTheDocument()
  })

  // Tab to Export, then switch to another window: the window loses the focus, but inside
  // the page it is still on Export, and it is there when the person comes back.
  it('keeps counting stopped when the window loses the focus with the focus in the card', async () => {
    const { wait, card } = await cardUp()
    const exportButton = screen.getByRole('button', { name: 'Export a backup' })
    act(() => exportButton.focus())

    vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    fireEvent.focusOut(exportButton, { relatedTarget: null })
    wait(20_000)
    expect(card()).toBeInTheDocument()
    expect(document.activeElement).toBe(exportButton)
  })

  // Should it ever go with the focus inside, the focus goes where the cross would send it,
  // not to the page's body. Not reached by a person any more (the focus inside stops the
  // time), so forced: the card is told the focus left, and the focus stays on Export.
  it('gives the focus back, as the cross does, if it goes with the focus inside', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 200,
      bottom: 240,
      left: 0,
      right: 100,
      x: 0,
      y: 200,
      width: 100,
      height: 40,
    } as DOMRect)
    const { useCalendarStore } = await import('./index')
    const { useSaveNotice } = await import('./saveNotice')
    const { SaveNotice } = await import('../components/data/SaveNotice')
    const Shown = () => (useSaveNotice((s) => s.up) ? <SaveNotice onExport={() => {}} /> : null)
    render(<button>Outside</button>)
    const outside = screen.getByRole('button', { name: 'Outside' })
    act(() => outside.focus())
    refuseWrites()
    useCalendarStore.getState().addActivity('Run')
    vi.advanceTimersByTime(10)
    render(<Shown />)

    const exportButton = screen.getByRole('button', { name: 'Export a backup' })
    act(() => exportButton.focus())
    fireEvent.focusOut(exportButton, { relatedTarget: outside })
    expect(document.activeElement).toBe(exportButton)

    act(() => void vi.advanceTimersByTime(10_000))
    expect(screen.queryByTestId('save-notice')).not.toBeInTheDocument()
    expect(document.activeElement).toBe(outside)
  })
})
