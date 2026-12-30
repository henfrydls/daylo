import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useUpdates } from './useUpdates'
import { useCalendarStore } from '../store'

// Mocked at the plugin boundary rather than at our own door, so every test here runs the
// real deciding: whatWeMayDo, checkForUpdate and takeUpdate are the code under test too.
const check = vi.fn()
const relaunch = vi.fn()
const invoked = vi.fn()
let format: string | null = 'appimage'
// Android: install_format is not registered there, so it rejects and install_source is
// what answers. Set `source` to make this an Android copy.
let source: string | null = null
let published: string | null = null
let running = '1.4.2'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (command: string, args?: unknown) => {
    invoked(command, args)
    if (command === 'install_format') {
      return source === null ? Promise.resolve(format) : Promise.reject('not registered here')
    }
    if (command === 'install_source') return Promise.resolve(source)
    if (command === 'latest_version') {
      return published === null ? Promise.reject('could not ask') : Promise.resolve(published)
    }
    return Promise.resolve()
  },
  isTauri: () => true,
}))
vi.mock('@tauri-apps/plugin-updater', () => ({ check: () => check() }))
vi.mock('@tauri-apps/api/app', () => ({ getVersion: () => Promise.resolve(running) }))
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: () => relaunch() }))

const anUpdate = (version = '1.5.0') => ({
  version,
  download: vi.fn(async (onEvent: (p: unknown) => void) => {
    onEvent({ event: 'Started', data: { contentLength: 100 } })
    onEvent({ event: 'Progress', data: { chunkLength: 50 } })
  }),
  install: vi.fn().mockResolvedValue(undefined),
})

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(new Date('2026-09-27T10:00:00Z'))
  check.mockReset().mockResolvedValue(null)
  relaunch.mockReset().mockResolvedValue(undefined)
  invoked.mockReset()
  format = 'appimage'
  source = null
  published = null
  running = '1.4.2'
  vi.spyOn(console, 'error').mockImplementation(() => {})
  useCalendarStore.setState({
    _hasHydrated: true,
    updatesEnabled: true,
    updateNoticeSeenFor: null,
    updateNoticeVisits: 0,
    _updateNoticeCountedIn: null,
    _visit: 0,
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const settle = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('whether it looks at all', () => {
  it('does not ask when the switch is off', async () => {
    useCalendarStore.setState({ updatesEnabled: false })

    renderHook(() => useUpdates())
    await settle()

    expect(check).not.toHaveBeenCalled()
  })

  // A copy from the Microsoft Store is updated by the Store. Asking GitHub would be a
  // request whose answer we could do nothing with, and telling somebody would be telling
  // them to do a job their machine has already done.
  it('asks nothing and offers nothing inside the Store', async () => {
    format = 'store'
    check.mockResolvedValue(anUpdate())

    const { result } = renderHook(() => useUpdates())
    await settle()

    expect(check).not.toHaveBeenCalled()
    expect(result.current.notice).toBeNull()
    expect(result.current.waiting).toBeNull()
    expect(result.current.supported).toBe(false)
  })

  // The same, from a third store, and the one place where being wrong costs the most: a
  // snap is mounted read-only, so an offer taken up here could not finish even if the
  // Snap Store were not already refreshing the copy. Written as its own test rather than
  // another word in the one above, because what is being watched is the hook and not the
  // table it reads.
  it('asks nothing and offers nothing inside a snap', async () => {
    format = 'snap'
    check.mockResolvedValue(anUpdate())

    const { result } = renderHook(() => useUpdates())
    await settle()

    expect(check).not.toHaveBeenCalled()
    expect(result.current.notice).toBeNull()
    expect(result.current.waiting).toBeNull()
    expect(result.current.supported).toBe(false)
  })

  // Nothing patched this copy, so we do not know what it is. The menu entry goes with it:
  // a setting that cannot act on anything is a setting that lies about what it does.
  it('says nothing where nothing packaged this copy', async () => {
    format = null

    const { result } = renderHook(() => useUpdates())
    await settle()

    expect(check).not.toHaveBeenCalled()
    expect(result.current.supported).toBe(false)
  })
})

describe('what a check turns into', () => {
  it('offers it when there is a version this copy can install', async () => {
    check.mockResolvedValue(anUpdate())

    const { result } = renderHook(() => useUpdates())

    await waitFor(() =>
      expect(result.current.notice).toEqual({ kind: 'available', version: '1.5.0' })
    )
    expect(result.current.status).toEqual({
      kind: 'available',
      version: '1.5.0',
      canInstall: true,
    })
  })

  it('points at the downloads page for a format it will not install', async () => {
    format = 'deb'
    check.mockResolvedValue(anUpdate())

    const { result } = renderHook(() => useUpdates())

    await waitFor(() =>
      expect(result.current.notice).toEqual({ kind: 'elsewhere', version: '1.5.0' })
    )
    expect(result.current.status).toEqual({
      kind: 'available',
      version: '1.5.0',
      canInstall: false,
    })
  })

  // Nothing on screen, because nobody asked for anything to appear. The answer is kept
  // all the same: it is what the sheet says when somebody opens it, and without it a sheet
  // opened out of the blue would have nothing to show but its own buttons.
  it('shows nothing, and keeps what it found out for the sheet', async () => {
    const { result } = renderHook(() => useUpdates())
    await settle()

    expect(result.current.notice).toBeNull()
    expect(result.current.status).toEqual({ kind: 'up-to-date' })
  })

  // A failure is the other half of this, and it is not kept. An automatic check that went
  // wrong has nothing to tell anybody: nobody asked it a question.
  it('keeps nothing from an automatic check that failed', async () => {
    check.mockRejectedValue(new Error('offline'))

    const { result } = renderHook(() => useUpdates())
    await settle()

    expect(result.current.status).toEqual({ kind: 'idle' })
  })

  // The pill is in the header for three visits per version (#325) and the dot keeps the
  // offer afterwards.
  it('leaves the offer to the dot once a version has had its three visits', async () => {
    useCalendarStore.setState({ updateNoticeSeenFor: '1.5.0', updateNoticeVisits: 3 })
    check.mockResolvedValue(anUpdate())

    const { result } = renderHook(() => useUpdates())
    await settle()

    expect(result.current.notice).toBeNull()
    expect(result.current.waiting).toBe('1.5.0')
  })

  it('offers it again in a visit before the third is over', async () => {
    useCalendarStore.setState({ updateNoticeSeenFor: '1.5.0', updateNoticeVisits: 2 })
    check.mockResolvedValue(anUpdate())

    const { result } = renderHook(() => useUpdates())

    await waitFor(() =>
      expect(result.current.notice).toEqual({ kind: 'available', version: '1.5.0' })
    )
  })

  // Counted while it is up, it stays up for the rest of the visit it was counted in.
  it('keeps the offer for the rest of the third visit once it is counted', async () => {
    useCalendarStore.setState({ updateNoticeSeenFor: '1.5.0', updateNoticeVisits: 2 })
    check.mockResolvedValue(anUpdate())
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())

    act(() => useCalendarStore.getState().countUpdateNoticeVisit('1.5.0'))
    expect(useCalendarStore.getState().updateNoticeVisits).toBe(3)
    expect(result.current.notice).toEqual({ kind: 'available', version: '1.5.0' })

    act(() => useCalendarStore.getState().startNoticeSession())
    expect(result.current.notice).toBeNull()
    expect(result.current.waiting).toBe('1.5.0')
  })

  it('gives the next version its own turn', async () => {
    useCalendarStore.setState({ updateNoticeSeenFor: '1.5.0', updateNoticeVisits: 3 })
    check.mockResolvedValue(anUpdate('1.5.1'))

    const { result } = renderHook(() => useUpdates())

    await waitFor(() =>
      expect(result.current.notice).toEqual({ kind: 'available', version: '1.5.1' })
    )
  })
})

describe("the menu entry is the phone's", () => {
  // A desktop has no menu to put it in, and its gear keeps the dot it always had.
  it('offers nothing to a menu on a desktop', async () => {
    check.mockResolvedValue(anUpdate())
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())

    expect(result.current.apk).toBe(false)
    expect(result.current.offered).toBeNull()
  })
})

describe('later, and the dot', () => {
  it('moves the offer to the dot', async () => {
    check.mockResolvedValue(anUpdate())
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())
    expect(result.current.waiting).toBeNull()

    act(() => result.current.later())

    expect(result.current.notice).toBeNull()
    expect(result.current.waiting).toBe('1.5.0')
    // Still there to be taken: later, not no.
    expect(result.current.status).toEqual({
      kind: 'available',
      version: '1.5.0',
      canInstall: true,
    })
  })

  // Later is for this visit: the next one has the pill again, while it has visits left.
  it('offers it again in the next visit', async () => {
    check.mockResolvedValue(anUpdate())
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())
    act(() => result.current.later())
    expect(result.current.notice).toBeNull()

    act(() => useCalendarStore.getState().startNoticeSession())

    expect(result.current.notice).toEqual({ kind: 'available', version: '1.5.0' })
  })
})

describe('taking it', () => {
  it('walks the card through the steps', async () => {
    const update = anUpdate()
    check.mockResolvedValue(update)
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())

    await act(async () => result.current.act())

    expect(update.install).toHaveBeenCalledOnce()
    await waitFor(() => expect(relaunch).toHaveBeenCalledOnce())
  })

  it('asks for a restart only when the app did not come back by itself', async () => {
    check.mockResolvedValue(anUpdate())
    relaunch.mockRejectedValue(new Error('no'))
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())

    await act(async () => result.current.act())

    expect(result.current.notice).toEqual({ kind: 'restart' })
  })

  // The button under that sentence is a second try at the one thing that did not happen.
  // Not a second install: the new version is already on disk.
  it('tries the restart again, and downloads nothing more', async () => {
    const update = anUpdate()
    check.mockResolvedValue(update)
    relaunch.mockRejectedValueOnce(new Error('no'))
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())
    await act(async () => result.current.act())
    await waitFor(() => expect(result.current.notice).toEqual({ kind: 'restart' }))

    await act(async () => result.current.act())

    await waitFor(() => expect(relaunch).toHaveBeenCalledTimes(2))
    expect(update.download).toHaveBeenCalledOnce()
  })

  // Opened mid-flight, the sheet may not offer an update that is already being taken.
  it('tells the sheet the work is under way', async () => {
    let arrived: (value: unknown) => void = () => {}
    const update = {
      ...anUpdate(),
      install: vi.fn(() => new Promise((resolve) => (arrived = resolve))),
    }
    check.mockResolvedValue(update)
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())

    act(() => result.current.act())

    await waitFor(() => expect(result.current.status).toEqual({ kind: 'working' }))
    await act(async () => arrived(undefined))
  })

  it('leaves the restart in the sheet too', async () => {
    check.mockResolvedValue(anUpdate())
    relaunch.mockRejectedValue(new Error('no'))
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())

    await act(async () => result.current.act())

    await waitFor(() => expect(result.current.status).toEqual({ kind: 'restart' }))
  })

  // A download that failed leaves the offer standing, because trying again is the whole
  // of what there is to do about it.
  it('offers the update again after a failure', async () => {
    const update = { ...anUpdate(), download: vi.fn().mockRejectedValue(new Error('offline')) }
    check.mockResolvedValue(update)
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())

    await act(async () => result.current.act())

    expect(result.current.notice).toEqual({ kind: 'download-failed' })
    expect(result.current.status).toEqual({
      kind: 'available',
      version: '1.5.0',
      canInstall: true,
    })
  })

  it('opens the downloads page instead of installing what it cannot', async () => {
    format = 'deb'
    check.mockResolvedValue(anUpdate())
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())

    await act(async () => result.current.act())

    expect(invoked).toHaveBeenCalledWith('plugin:opener|open_url', {
      url: 'https://daylo.henfrydls.com/#download',
    })
  })

  // Taken, the version has been seen (#325): the pill does not come back for it, in this
  // visit or the next. The dot, the menu entry and Settings still say it is out.
  it('takes the pill away for good once the downloads page is opened', async () => {
    format = 'deb'
    check.mockResolvedValue(anUpdate())
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())

    await act(async () => result.current.act())

    expect(result.current.notice).toBeNull()
    expect(result.current.waiting).toBe('1.5.0')
    act(() => useCalendarStore.getState().startNoticeSession())
    expect(result.current.notice).toBeNull()
    expect(useCalendarStore.getState()).toMatchObject({
      updateNoticeSeenFor: '1.5.0',
      updateNoticeVisits: 3,
    })
  })

  it('takes the pill away for good once the APK is downloaded', async () => {
    source = 'apk'
    published = '1.5.0'
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())

    act(() => result.current.act())

    expect(result.current.notice).toBeNull()
    act(() => useCalendarStore.getState().startNoticeSession())
    expect(result.current.notice).toBeNull()
    expect(result.current.offered).toBe('1.5.0')
  })

  // Installed, and the relaunch did not happen: the card that said so was closed. What is
  // left to do with that version is the restart, not a second install, whatever says it.
  it('offers the restart, not the install, once the card that asked for it is closed', async () => {
    const update = anUpdate()
    check.mockResolvedValue(update)
    relaunch.mockRejectedValueOnce(new Error('no'))
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())
    await act(async () => result.current.act())
    await waitFor(() => expect(result.current.notice).toEqual({ kind: 'restart' }))

    act(() => result.current.later())
    act(() => useCalendarStore.getState().startNoticeSession())

    expect(result.current.notice).toEqual({ kind: 'installed', version: '1.5.0' })
    expect(result.current.status).toEqual({ kind: 'restart' })
    await act(async () => result.current.act())
    await waitFor(() => expect(relaunch).toHaveBeenCalledTimes(2))
    expect(update.download).toHaveBeenCalledOnce()
  })

  it('does not take the same update twice while it is working', async () => {
    const update = anUpdate()
    check.mockResolvedValue(update)
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())

    await act(async () => {
      result.current.act()
      result.current.act()
    })

    expect(update.download).toHaveBeenCalledOnce()
  })
})

describe('being asked out loud', () => {
  // The automatic check says nothing when it fails; the one somebody pressed owes an
  // answer either way.
  it('reports a failure the automatic check swallowed', async () => {
    check.mockRejectedValue(new Error('offline'))
    const { result } = renderHook(() => useUpdates())
    await settle()
    expect(result.current.status).toEqual({ kind: 'idle' })

    await act(async () => result.current.act())

    expect(result.current.status).toEqual({ kind: 'failed' })
  })

  it('answers a check that found nothing', async () => {
    const { result } = renderHook(() => useUpdates())
    await settle()

    await act(async () => result.current.act())

    expect(result.current.status).toEqual({ kind: 'up-to-date' })
  })

  it('says it is looking while it looks', async () => {
    const { result } = renderHook(() => useUpdates())
    await settle()

    let answer: (value: unknown) => void = () => {}
    check.mockReturnValue(new Promise((resolve) => (answer = resolve)))

    act(() => result.current.act())
    expect(result.current.status).toEqual({ kind: 'checking' })

    await act(async () => answer(null))
    expect(result.current.status).toEqual({ kind: 'up-to-date' })
  })
})

describe('coming back to the window', () => {
  // A desktop is left running for days, and the window coming back is the only thing that
  // says time has passed. Once an hour, because the other reading of "every time the
  // window comes back" is a request to GitHub every time somebody alt-tabs.
  it('does not ask again within the hour', async () => {
    const { unmount } = renderHook(() => useUpdates())
    await settle()
    expect(check).toHaveBeenCalledOnce()

    act(() => document.dispatchEvent(new Event('visibilitychange')))
    await settle()

    expect(check).toHaveBeenCalledOnce()
    unmount()
  })

  it('asks again once an hour has passed', async () => {
    renderHook(() => useUpdates())
    await settle()

    vi.setSystemTime(new Date('2026-09-27T11:00:01Z'))
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    await settle()

    expect(check).toHaveBeenCalledTimes(2)
  })

  // A desktop window that was only covered by another one never stops being visible, so
  // the page hears no visibilitychange when it is brought forward again. Focus is what it
  // hears then.
  it('asks again when a covered window gets the focus back after an hour', async () => {
    renderHook(() => useUpdates())
    await settle()

    vi.setSystemTime(new Date('2026-09-27T11:00:01Z'))
    act(() => window.dispatchEvent(new Event('focus')))
    await settle()

    expect(check).toHaveBeenCalledTimes(2)
  })

  it('does not ask again when the focus comes back within the hour', async () => {
    renderHook(() => useUpdates())
    await settle()

    act(() => window.dispatchEvent(new Event('focus')))
    await settle()

    expect(check).toHaveBeenCalledOnce()
  })

  // Bringing back a minimised window sends both, one after the other.
  it('asks once when the window comes back with both signals', async () => {
    renderHook(() => useUpdates())
    await settle()

    vi.setSystemTime(new Date('2026-09-27T11:00:01Z'))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
    })
    await settle()

    expect(check).toHaveBeenCalledTimes(2)
  })

  it('stops listening for the focus once it is gone', async () => {
    const { unmount } = renderHook(() => useUpdates())
    await settle()
    unmount()

    vi.setSystemTime(new Date('2026-09-27T11:00:01Z'))
    act(() => window.dispatchEvent(new Event('focus')))
    await settle()

    expect(check).toHaveBeenCalledOnce()
  })
})

/**
 * Checking and installing are two things, and which one happens is decided by the control
 * that was pressed and never by what has already been found.
 *
 * The settings screen has a whole row for the version. Somebody running a thumb down a
 * list of settings presses it by accident, and installing closes the application and opens
 * it again, so the row may only ever ask. Only the small word beside the version installs.
 */
describe('asking is not installing', () => {
  it('asks again without installing the version it already found', async () => {
    const update = anUpdate()
    check.mockResolvedValue(update)
    const { result } = renderHook(() => useUpdates())
    await waitFor(() =>
      expect(result.current.status).toEqual({
        kind: 'available',
        version: '1.5.0',
        canInstall: true,
      })
    )

    await act(async () => {
      result.current.check()
      await vi.advanceTimersByTimeAsync(50)
    })

    expect(update.download).not.toHaveBeenCalled()
    expect(update.install).not.toHaveBeenCalled()
    expect(relaunch).not.toHaveBeenCalled()
  })

  it('still installs when the word beside the version is the one pressed', async () => {
    const update = anUpdate()
    check.mockResolvedValue(update)
    const { result } = renderHook(() => useUpdates())
    await waitFor(() =>
      expect(result.current.status).toEqual({
        kind: 'available',
        version: '1.5.0',
        canInstall: true,
      })
    )

    await act(async () => {
      result.current.act()
      await vi.advanceTimersByTimeAsync(50)
    })

    expect(update.install).toHaveBeenCalled()
  })
})

describe('on a phone', () => {
  // The word is the difference: a desktop is sent to a page that asks which of eight
  // files is theirs, while a phone is handed the one APK there is.
  it('tells a loose APK there is a newer one, and offers the download', async () => {
    source = 'apk'
    published = '1.5.0'

    const { result } = renderHook(() => useUpdates())

    await waitFor(() =>
      expect(result.current.notice).toEqual({ kind: 'download', version: '1.5.0' })
    )
    expect(result.current.status).toEqual({
      kind: 'available',
      version: '1.5.0',
      canInstall: false,
    })
  })

  // The file, not the page that lists eight of them. Until 1.5.3 this opened the landing,
  // which on a phone asks somebody to know which file is theirs when there has only ever
  // been one for them. The old test asserted `expect.anything()` as the address, so it
  // would have passed on either behaviour and said nothing about which one shipped.
  it('hands an APK the file itself, named after the version it just announced', async () => {
    source = 'apk'
    published = '1.5.0'
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())

    act(() => result.current.act())

    await waitFor(() =>
      expect(invoked).toHaveBeenCalledWith('plugin:opener|open_url', {
        url: 'https://github.com/henfrydls/daylo/releases/download/v1.5.0/Daylo-android-arm64.apk',
      })
    )
    expect(invoked).not.toHaveBeenCalledWith('plugin:opener|open_url', {
      url: 'https://daylo.henfrydls.com/#download',
    })
  })

  // The pill says it for three visits; the dot and the menu entry say it for as long as it
  // is true. So the version is there while the pill is up and after Later, which `waiting`
  // is not: that one is for the desktop's gear and is null while the pill is showing.
  it('keeps the version out for the menu, with the pill up and after Later', async () => {
    source = 'apk'
    published = '1.5.0'
    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.notice).not.toBeNull())

    expect(result.current.apk).toBe(true)
    expect(result.current.offered).toBe('1.5.0')

    act(() => result.current.later())

    expect(result.current.notice).toBeNull()
    expect(result.current.offered).toBe('1.5.0')
  })

  // Play keeps its own copies current, exactly as the Microsoft Store does. Not a quieter
  // notice: no question asked at all, which is the only way to be sure nothing is said.
  it('asks nothing at all on a copy from Play', async () => {
    source = 'play'
    published = '1.5.0'

    const { result } = renderHook(() => useUpdates())

    // Waiting for the answer to arrive, not for the first render. `supported` is false
    // before anything is known, so asserting it straight away passes whatever the rule
    // says: this test survived the rule being deleted until it waited for this line.
    await waitFor(() => expect(invoked).toHaveBeenCalledWith('install_source', undefined))

    expect(result.current.supported).toBe(false)
    expect(invoked).not.toHaveBeenCalledWith('latest_version', undefined)
    expect(result.current.notice).toBeNull()
  })

  it('says nothing when the manifest names the version already running', async () => {
    source = 'apk'
    published = '1.4.2'

    const { result } = renderHook(() => useUpdates())

    await waitFor(() => expect(invoked).toHaveBeenCalledWith('latest_version', undefined))
    expect(result.current.notice).toBeNull()
  })

  // The seven ways the command can fail all mean "we did not find out", and that is not
  // the same sentence as "you are up to date". Somebody who went and asked is told.
  it('does not turn a failed check into an up-to-date', async () => {
    source = 'apk'
    published = null

    const { result } = renderHook(() => useUpdates())
    await waitFor(() => expect(result.current.supported).toBe(true))

    act(() => result.current.check())

    await waitFor(() => expect(result.current.status).toEqual({ kind: 'failed' }))
  })
})
