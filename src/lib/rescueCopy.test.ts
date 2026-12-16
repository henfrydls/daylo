import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { startAgain, readStoredAsIs, readStoredNow } from './rescueCopy'
import { useRescueStore } from '../store/rescue'
import { STORAGE_KEY, PERSIST_VERSION } from '../store'
import { THIS_VERSION } from './whatsNew'

const reopen = vi.hoisted(() => vi.fn())
vi.mock('./reopen', () => ({ reopen }))

const disableReminder = vi.hoisted(() => vi.fn())
vi.mock('./reminders', () => ({ disableReminder }))

const flushPendingWrite = vi.hoisted(() => vi.fn())
vi.mock('../store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../store')>()),
  flushPendingWrite,
}))

const STORED = '{"state":{"activities":[{"id":"a","name":"Run"}],"logs":[truncated'

beforeEach(() => {
  reopen.mockReset()
  disableReminder.mockReset().mockResolvedValue(undefined)
  flushPendingWrite.mockReset()
  localStorage.clear()
  useRescueStore.setState({ failure: null, copied: null, startingAgain: false })
})

afterEach(() => {
  vi.useRealTimers()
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

  it('refuses before any copy has been saved', async () => {
    stranded()

    expect(await startAgain()).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBe(STORED)
    expect(reopen).not.toHaveBeenCalled()
  })

  it('refuses when what is on the disk is not what was copied', async () => {
    stranded()
    useRescueStore.setState({ copied: STORED })
    localStorage.setItem(STORAGE_KEY, `${STORED}, and more since`)

    expect(await startAgain()).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBe(`${STORED}, and more since`)
    expect(reopen).not.toHaveBeenCalled()
  })

  // Daylo opened fine: there is nothing to start again from, whatever was copied once.
  it('refuses when the data did not fail to open', async () => {
    localStorage.setItem(STORAGE_KEY, STORED)
    useRescueStore.setState({ failure: null, copied: STORED })

    expect(await startAgain()).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBe(STORED)
    expect(reopen).not.toHaveBeenCalled()
  })

  it('refuses when the copy is of something other than what failed to open', async () => {
    stranded()
    useRescueStore.setState({ copied: 'something else' })
    localStorage.setItem(STORAGE_KEY, 'something else')

    expect(await startAgain()).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBe('something else')
    expect(reopen).not.toHaveBeenCalled()
  })

  /**
   * Opening again over the value that would not open is the same screen again, and pressing
   * again is the same failure: a loop. So it only opens again once that value is gone.
   */
  it('does not open again when the data could not be replaced', async () => {
    stranded()
    useRescueStore.setState({ copied: STORED })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    })

    expect(await startAgain()).toBe(false)
    expect(reopen).not.toHaveBeenCalled()
  })

  it('does not open again when replacing it did not take', async () => {
    stranded()
    useRescueStore.setState({ copied: STORED })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {})

    expect(await startAgain()).toBe(false)
    expect(reopen).not.toHaveBeenCalled()
  })

  it('replaces only the stored data, then opens Daylo again', async () => {
    stranded()
    useRescueStore.setState({ copied: STORED })
    localStorage.setItem('something-else', 'kept')

    expect(await startAgain()).toBe(true)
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
  const startFrom = async (raw: string) => {
    localStorage.setItem(STORAGE_KEY, raw)
    useRescueStore.setState({
      failure: { reason: 'unreadable', raw },
      copied: raw,
      startingAgain: false,
    })
    expect(await startAgain()).toBe(true)
    const left = localStorage.getItem(STORAGE_KEY)
    return left === null ? null : JSON.parse(left)
  }
  // A value that parses and still did not open: a version this build cannot read.
  const stored = (state: Record<string, unknown>) =>
    JSON.stringify({ state: { activities: [{ id: 'a' }], ...state }, version: 7 })

  it('leaves the check-in off when it was off', async () => {
    const left = await startFrom(stored({ checkinEnabled: false, checkinId: null }))

    expect(left.state.checkinEnabled).toBe(false)
    expect(left.state.checkinId).toBeNull()
  })

  it('leaves the check-in off when what was stored cannot be read', async () => {
    const left = await startFrom(STORED)

    expect(left.state.checkinEnabled).toBe(false)
    expect(left.state.checkinId).toBeNull()
  })

  it('leaves the check-in off when what was stored does not say', async () => {
    expect((await startFrom(stored({}))).state.checkinEnabled).toBe(false)
  })

  // Only a plain true is on. Anything else is not knowing, and not knowing is off.
  it('leaves the check-in off when it says something other than on', async () => {
    expect(
      (await startFrom(stored({ checkinEnabled: 'true', checkinId: 'x' }))).state.checkinEnabled
    ).toBe(false)
  })

  /**
   * On stays on, and under the same id: a new one would count this copy twice, once as the
   * copy it was and once as a new installation that never happened.
   */
  it('leaves the check-in on, under the same id, when it was on', async () => {
    const left = await startFrom(stored({ checkinEnabled: true, checkinId: 'id-of-this-copy' }))

    expect(left.state.checkinEnabled).toBe(true)
    expect(left.state.checkinId).toBe('id-of-this-copy')
  })

  /**
   * On, with no id to carry on under. Not left as nothing: nothing is a new installation,
   * and every other preference would go with it. The check-in alone is judged, and without
   * an id it cannot go on as the same copy, so it is off and decided, like not knowing.
   */
  it('turns the check-in off, as decided, when it was on and had no id', async () => {
    const left = await startFrom(stored({ checkinEnabled: true, checkinId: null }))

    expect(left.state.checkinEnabled).toBe(false)
    expect(left.state.checkinId).toBeNull()
  })

  /**
   * Each preference on its own. This one, exactly as it was found (#332): the check-in on
   * with no id used to leave nothing, which turned the update check back on and cancelled
   * a reminder that was plainly on at eight in the evening.
   */
  it('keeps the others as they were when the check-in was on without an id', async () => {
    const left = await startFrom(
      '{"checkinEnabled":true,"updatesEnabled":false,"reminderEnabled":true,"reminderHour":20,"reminderMinute":0,"activities":"bad"}'
    )

    expect(left.state).toEqual({
      checkinEnabled: false,
      checkinId: null,
      lastVersionRan: THIS_VERSION,
      updatesEnabled: false,
      reminderEnabled: true,
      reminderHour: 20,
      reminderMinute: 0,
    })
    expect(disableReminder).not.toHaveBeenCalled()
  })

  // The same rule for the other switch that is on until somebody turns it off.
  it('keeps the update check off when it was off', async () => {
    expect((await startFrom(stored({ updatesEnabled: false }))).state.updatesEnabled).toBe(false)
    expect((await startFrom(stored({ updatesEnabled: true }))).state.updatesEnabled).toBeUndefined()
  })

  /**
   * What is left has to open: written under this build's version, with nothing in it the
   * store would refuse, and with this version marked as run, so the first launch after is
   * not taken for an update and does not say what changed.
   */
  it('leaves a state this build opens, under its version, with nothing else in it', async () => {
    const left = await startFrom(STORED)

    expect(left.version).toBe(PERSIST_VERSION)
    expect(left.state).toEqual({
      checkinEnabled: false,
      checkinId: null,
      lastVersionRan: THIS_VERSION,
    })
  })
})

describe('reading what is stored, as it is', () => {
  it('hands back the stored text untouched', async () => {
    localStorage.setItem(STORAGE_KEY, STORED)

    expect(readStoredAsIs()).toBe(STORED)
  })

  it('hands back nothing when nothing is stored', async () => {
    expect(readStoredAsIs()).toBeNull()
  })

  // Called from the screen for a failure; it may not add one of its own.
  it('hands back nothing when the storage refuses, instead of throwing', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })

    expect(readStoredAsIs()).toBeNull()
  })
})

/**
 * The reminder, which outlives the data on Android.
 *
 * The alarm is the phone's, not the data's: the plugin puts it back after a restart. A
 * state that says the reminder is off over an alarm that is still set rings every evening
 * into an empty Daylo whose Settings say off. So a reminder that was plainly on is kept, at
 * its time, and the app picks the alarm up again; anything else is cancelled before Daylo
 * opens again.
 */
describe('the reminder when starting again', () => {
  const startFrom = async (state: Record<string, unknown>) => {
    const raw = JSON.stringify({ state: { activities: [{ id: 'a' }], ...state }, version: 7 })
    localStorage.setItem(STORAGE_KEY, raw)
    useRescueStore.setState({
      failure: { reason: 'unreadable', raw },
      copied: raw,
      startingAgain: false,
    })
    expect(await startAgain()).toBe(true)
    const left = localStorage.getItem(STORAGE_KEY)
    return left === null ? null : JSON.parse(left).state
  }

  it('keeps it, at its time, when it was plainly on, and cancels nothing', async () => {
    const left = await startFrom({ reminderEnabled: true, reminderHour: 7, reminderMinute: 30 })

    expect(left).toMatchObject({ reminderEnabled: true, reminderHour: 7, reminderMinute: 30 })
    expect(disableReminder).not.toHaveBeenCalled()
  })

  it('cancels the alarm before opening again when it was off', async () => {
    const left = await startFrom({ reminderEnabled: false, reminderHour: 7, reminderMinute: 30 })

    expect(left.reminderEnabled).toBeUndefined()
    expect(disableReminder).toHaveBeenCalledOnce()
    expect(disableReminder.mock.invocationCallOrder[0]).toBeLessThan(
      reopen.mock.invocationCallOrder[0]
    )
  })

  it('cancels the alarm when what was stored cannot be read', async () => {
    const raw = '{"state":{"reminderEnabled":true,"reminderHour":7,"remind'
    localStorage.setItem(STORAGE_KEY, raw)
    useRescueStore.setState({
      failure: { reason: 'unreadable', raw },
      copied: raw,
      startingAgain: false,
    })

    expect(await startAgain()).toBe(true)
    expect(
      JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}').state.reminderEnabled
    ).toBeUndefined()
    expect(disableReminder).toHaveBeenCalledOnce()
  })

  // On, at a time the phone cannot be given: not plainly on. Kept, it would not open.
  it.each([
    ['an hour out of range', { reminderHour: 24, reminderMinute: 0 }],
    ['a minute out of range', { reminderHour: 7, reminderMinute: 60 }],
    ['an hour that is not whole', { reminderHour: 7.5, reminderMinute: 0 }],
    ['an hour that is text', { reminderHour: '7', reminderMinute: 0 }],
    ['no time at all', {}],
  ])('cancels it when it was on at %s', async (_, time) => {
    const left = await startFrom({ reminderEnabled: true, ...time })

    expect(left.reminderEnabled).toBeUndefined()
    expect(left.reminderHour).toBeUndefined()
    expect(left.reminderMinute).toBeUndefined()
    expect(disableReminder).toHaveBeenCalledOnce()
  })

  // Only a plain true is on.
  it('cancels it when it says something other than on', async () => {
    const left = await startFrom({ reminderEnabled: 'true', reminderHour: 7, reminderMinute: 30 })

    expect(left.reminderEnabled).toBeUndefined()
    expect(disableReminder).toHaveBeenCalledOnce()
  })

  /**
   * The copy is already safe, and the data already replaced: a cancel that fails is not a
   * reason to leave somebody on this screen. Daylo opens again, and the switch in Settings,
   * which reads off, is the way to take the alarm down by hand.
   */
  it('opens again even when the alarm could not be cancelled', async () => {
    disableReminder.mockRejectedValue(new Error('the plugin did not answer'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await startFrom({ reminderEnabled: false })

    expect(reopen).toHaveBeenCalledOnce()
  })

  it('cancels nothing when it refuses to start again', async () => {
    localStorage.setItem(STORAGE_KEY, STORED)
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED }, copied: null })

    expect(await startAgain()).toBe(false)
    expect(disableReminder).not.toHaveBeenCalled()
  })
})

/**
 * Two presses, or a press and a second one while the first is still cancelling the old
 * reminder (on Android that waits its turn with the reminder plugin). The first has
 * already replaced the stored data; the second must not look at the disk, find it changed,
 * and say nothing was done. From the moment the first starts writing it is Daylo opening
 * again, until the page goes.
 */
describe('starting again twice', () => {
  it('writes once, cancels once, opens once, and the second press says it is opening', async () => {
    localStorage.setItem(STORAGE_KEY, STORED)
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED }, copied: STORED })
    let cancelled = () => {}
    disableReminder.mockImplementation(() => new Promise<void>((done) => (cancelled = done)))
    const writes = vi.spyOn(Storage.prototype, 'setItem')

    const first = startAgain()
    const second = startAgain()
    cancelled()

    expect(await first).toBe(true)
    expect(await second).toBe(true)
    expect(writes.mock.calls.filter(([key]) => key === STORAGE_KEY)).toHaveLength(1)
    expect(disableReminder).toHaveBeenCalledOnce()
    expect(reopen).toHaveBeenCalledOnce()
  })

  // A refusal is not a start: pressing again after one is a real second try.
  it('can be tried again after a refusal', async () => {
    localStorage.setItem(STORAGE_KEY, STORED)
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED }, copied: STORED })
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    })

    expect(await startAgain()).toBe(false)
    write.mockRestore()
    expect(await startAgain()).toBe(true)
    expect(reopen).toHaveBeenCalledOnce()
  })
})

/**
 * Cancelling the old reminder may never answer: on Android it waits its turn behind
 * anything else the reminder plugin is doing, and the plugin itself may not reply. By then
 * the data is already replaced, so waiting for ever would leave a disabled button over a
 * screen that still says the old data is there. Three seconds, then Daylo opens anyway.
 */
describe('when cancelling the old reminder does not answer', () => {
  const stranded = () => {
    localStorage.setItem(STORAGE_KEY, STORED)
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED }, copied: STORED })
  }

  it('opens again after three seconds, and not before', async () => {
    vi.useFakeTimers()
    stranded()
    disableReminder.mockImplementation(() => new Promise<void>(() => {}))
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})

    const started = startAgain()
    await vi.advanceTimersByTimeAsync(2999)
    expect(reopen).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(reopen).toHaveBeenCalledOnce()
    expect(await started).toBe(true)
    expect(said).toHaveBeenCalled()
  })

  // Answered in time: the three seconds are called off, not left to run out behind it.
  it('calls the wait off when the cancel answers', async () => {
    vi.useFakeTimers()
    stranded()
    const set = vi.spyOn(globalThis, 'setTimeout')
    const cleared = vi.spyOn(globalThis, 'clearTimeout')

    expect(await startAgain()).toBe(true)
    expect(reopen).toHaveBeenCalledOnce()
    const wait = set.mock.calls.findIndex(([, ms]) => ms === 3000)
    expect(wait).not.toBe(-1)
    expect(cleared).toHaveBeenCalledWith(set.mock.results[wait].value)
  })
})

/**
 * What is stored, with what is still waiting to be written put there first.
 *
 * The store holds a write back for up to a second, so a day ticked just before something
 * broke is in memory and not yet on the disk. A copy taken from the disk alone would miss
 * it. When putting it there fails, the disk is read as it is: a copy without the last tick
 * is still a copy.
 */
describe('reading what is stored, after what is waiting', () => {
  it('writes what is waiting before it reads', () => {
    localStorage.setItem(STORAGE_KEY, 'before')
    flushPendingWrite.mockImplementation(() => localStorage.setItem(STORAGE_KEY, 'after'))

    expect(readStoredNow()).toBe('after')
  })

  it('reads anyway when writing what is waiting throws', () => {
    localStorage.setItem(STORAGE_KEY, 'as it is')
    flushPendingWrite.mockImplementation(() => {
      throw new Error('the disk is full')
    })

    expect(readStoredNow()).toBe('as it is')
  })
})
