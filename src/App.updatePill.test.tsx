import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { useCalendarStore } from './store'
import { useOpenDialogs } from './hooks'
import { useSaveNotice } from './store/saveNotice'
import { formatDate } from './lib/dates'

/**
 * A newer version, said in the header (#325): a pill beside the run in the first three
 * visits after a version is found, which opens the sheet with the details when pressed,
 * and only then. After the third visit only the dot on the corner, the menu entry on the
 * APK and Settings say it. The pill is not a notice (#326): it takes no visit and holds
 * back neither the question with stars nor the reminder offer.
 *
 * Mocked at the platform's door, as in useUpdates.test.tsx, so the deciding is real all
 * the way up: how this copy was installed, what the manifest says, which file is opened.
 */

const NOW = '2026-11-01T00:00:00.000Z'
const invoked = vi.hoisted(() => vi.fn())
const platform = vi.hoisted(() => ({
  source: 'apk' as string | null,
  format: null as string | null,
  published: '1.6.2' as string | null,
  // Held until the test lets the manifest answer, to have something open first.
  held: null as Promise<void> | null,
}))
const remindersAvailable = vi.hoisted(() => vi.fn())
const checkinFields = vi.hoisted(() => vi.fn())
const check = vi.hoisted(() => vi.fn())
const restartApp = vi.hoisted(() => vi.fn())

vi.mock('@tauri-apps/api/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tauri-apps/api/core')>()),
  isTauri: () => true,
  invoke: (command: string, args?: unknown) => {
    invoked(command, args)
    if (command === 'install_format') {
      return platform.source === null
        ? Promise.resolve(platform.format)
        : Promise.reject('not registered here')
    }
    if (command === 'install_source') return Promise.resolve(platform.source)
    if (command === 'latest_version') {
      const answer = () =>
        platform.published === null
          ? Promise.reject('could not ask')
          : Promise.resolve(platform.published)
      return platform.held === null ? answer() : platform.held.then(answer)
    }
    return Promise.resolve()
  },
}))
vi.mock('@tauri-apps/api/app', () => ({ getVersion: () => Promise.resolve('1.6.1') }))
vi.mock('@tauri-apps/plugin-updater', () => ({ check: () => check() }))
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: () => restartApp() }))

vi.mock('./lib/feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/feedback')>()),
  sendShown: vi.fn().mockResolvedValue(true),
  sendRating: vi.fn().mockResolvedValue(true),
  sendComment: vi.fn().mockResolvedValue(true),
}))
vi.mock('./lib/checkin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/checkin')>()),
  checkinFields,
  sendCheckinIfDue: vi.fn().mockResolvedValue(undefined),
  startCheckinOnNewInstall: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('./lib/reminders', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/reminders')>()),
  remindersAvailable,
  enableReminder: vi.fn().mockResolvedValue('on'),
  disableReminder: vi.fn().mockResolvedValue(undefined),
  reconcileReminder: vi.fn().mockResolvedValue(undefined),
}))

const APK_URL =
  'https://github.com/henfrydls/daylo/releases/download/v1.6.2/Daylo-android-arm64.apk'
const openedUrls = () =>
  invoked.mock.calls.filter(([command]) => command === 'plugin:opener|open_url').map(([, a]) => a)

const anActivity = { id: 'a1', name: 'Read', color: '#10B981', createdAt: NOW, updatedAt: NOW }

beforeEach(() => {
  invoked.mockReset()
  check.mockReset().mockResolvedValue(null)
  platform.source = 'apk'
  platform.format = null
  platform.published = '1.6.2'
  platform.held = null
  restartApp.mockReset().mockResolvedValue(undefined)
  remindersAvailable.mockReset().mockResolvedValue(true)
  checkinFields.mockReset().mockResolvedValue({ version: '1.6.1', os: 'android', source: 'apk' })
  useOpenDialogs.setState({ open: 0 })
  useSaveNotice.setState({ up: false, shown: false })
  useCalendarStore.setState({
    // This version has run here before: the pill that says what changed (#194) is
    // App.whatsNew.test.tsx's.
    lastVersionRan: __APP_VERSION__,
    _hasHydrated: true,
    _checkinStart: 'decided',
    checkinEnabled: false,
    activities: [anActivity],
    logs: [],
    selectedDate: null,
    reminderEnabled: false,
    reminderOffered: true,
    _tickedThisSession: false,
    _loggedThisSession: false,
    _offerThisSession: null,
    _feedbackAsked: false,
    feedbackInviteSeen: true,
    updatesEnabled: true,
    updateNoticeSeenFor: null,
    updateNoticeVisits: 0,
    _updateNoticeCountedIn: null,
    _visit: 0,
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  setVisibility('visible')
})

const BUDGET = { timeout: 30_000 }

/** Long enough for the platform to answer twice: how it was installed, then the manifest. */
async function settle() {
  for (let i = 0; i < 6; i++) await act(async () => {})
}

/** Longer than a dialog takes to leave the page. */
async function pastTheLeaving() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 500))
  })
  await settle()
}

const day = (back: number) => {
  const d = new Date()
  d.setDate(d.getDate() - back)
  return formatDate(d)
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
}

/** The window hidden, and back `minutes` later by the clock: past 30, a new visit. */
async function awayFor(minutes: number) {
  setVisibility('hidden')
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const now = Date.now()
  vi.spyOn(Date, 'now').mockReturnValue(now + minutes * 60 * 1000)
  setVisibility('visible')
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await settle()
}

/** The next morning, noticed the way the app notices it: the window taking the focus. */
async function theNextDay() {
  vi.useFakeTimers({ toFake: ['Date'] })
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  tomorrow.setHours(9, 0, 0, 0)
  vi.setSystemTime(tomorrow)
  await act(async () => {
    window.dispatchEvent(new Event('focus'))
  })
  await settle()
}

/**
 * Daylo closed and opened again: what is written to disk stays, what lives only while it
 * runs does not. The store is the same object here, so the second half is put back by hand.
 */
function relaunch(unmount: () => void) {
  unmount()
  useCalendarStore.setState({ _visit: 0, _updateNoticeCountedIn: null, _offerThisSession: null })
  vi.restoreAllMocks()
  setVisibility('visible')
}

/** Past the gate of the question with stars, as App.test.tsx puts it, not yet asked. */
function owedTheQuestion() {
  useCalendarStore.setState({
    logs: [day(7), day(4), day(0)].map((date) => ({
      id: date,
      activityId: 'a1',
      date,
      completed: true,
      createdAt: date,
    })),
    firstOpenedAt: day(7),
    feedbackInviteSeen: false,
    _loggedThisSession: true,
  })
}

/** The reminder offer owed, with a tick in this session behind it. */
function owedTheReminderOffer() {
  useCalendarStore.setState({
    reminderOffered: false,
    reminderLastTickDay: day(0),
    reminderOfferDismissals: 0,
    reminderOfferDismissedOn: null,
    _reminderOfferClosed: false,
    _tickedThisSession: true,
  })
}

// The header mounts the pill twice, one for a phone and one for wider screens, and jsdom
// applies no media queries: the first is as good as the other.
const pills = () => screen.queryAllByTestId('update-pill')
const pill = () => pills()[0]
const sheet = () => screen.queryByTestId('update-sheet')
const menuButton = () => screen.getAllByRole('button', { name: /^More options/ })[0]
const gear = () => screen.getAllByTestId('settings-button')[0]

/** The pill pressed, and its sheet up. */
async function openTheSheet() {
  await userEvent.click(await screen.findAllByTestId('update-pill').then((all) => all[0]))
  return screen.findByTestId('update-sheet')
}

/** A download that has started and goes on for as long as the test does. */
const aDownload = () =>
  vi.fn((onEvent: (progress: unknown) => void) => {
    onEvent({ event: 'Started', data: { contentLength: 100 } })
    return new Promise<void>(() => {})
  })

function onADesktop(format = 'appimage', download = aDownload()) {
  platform.source = null
  platform.format = format
  remindersAvailable.mockResolvedValue(false)
  checkinFields.mockResolvedValue({ version: '1.6.1', os: 'linux', source: format })
  check.mockResolvedValue({ version: '1.6.2', download, install: vi.fn() })
  return download
}

describe('on the loose APK, with a newer version out', BUDGET, () => {
  it('says it in a pill in the header, and opens no sheet by itself', async () => {
    render(<App />)

    expect(await screen.findAllByTestId('update-pill')).not.toEqual([])
    expect(pill()).toHaveAccessibleName('Daylo 1.6.2 is out. Update')
    expect(pill()).toHaveTextContent('Update')
    await pastTheLeaving()
    expect(sheet()).not.toBeInTheDocument()
    // Nor the card that used to be above the calendar.
    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()
  })

  it('opens the sheet when the pill is pressed, which opens that version file on Download', async () => {
    render(<App />)
    const opened = await openTheSheet()
    expect(opened).toHaveAccessibleName('Daylo 1.6.2 is out')

    await userEvent.click(screen.getByRole('button', { name: 'Download' }))

    await waitFor(() => expect(openedUrls()).toEqual([{ url: APK_URL }]))
    await waitFor(() => expect(sheet()).not.toBeInTheDocument())
    expect(pills()).toEqual([])
  })

  it('closes on Later, takes the pill with it, and leaves the offer on the three dots', async () => {
    render(<App />)
    await openTheSheet()

    await userEvent.click(screen.getByRole('button', { name: 'Later' }))
    await waitFor(() => expect(sheet()).not.toBeInTheDocument())

    expect(pills()).toEqual([])
    expect(menuButton()).toHaveAccessibleName('More options, update available')
    expect(within(menuButton()).getByTestId('update-dot')).toBeInTheDocument()
    // The focus does not fall to the page with the pill gone: the corner holds the offer.
    expect(screen.getAllByRole('button', { name: /^More options/ })).toContain(
      document.activeElement
    )
    expect(openedUrls()).toEqual([])
  })

  it('keeps "Update to" first in the menu, doing what Download does', async () => {
    render(<App />)
    await screen.findAllByTestId('update-pill')

    await userEvent.click(menuButton())
    const items = within(screen.getByRole('menu')).getAllByRole('menuitem')
    expect(items[0]).toHaveAccessibleName('Update to 1.6.2')
    await userEvent.click(items[0])

    await waitFor(() => expect(openedUrls()).toEqual([{ url: APK_URL }]))
  })

  it('says nothing anywhere with the check turned off', async () => {
    useCalendarStore.setState({ updatesEnabled: false })
    render(<App />)
    await settle()

    expect(pills()).toEqual([])
    expect(menuButton()).toHaveAccessibleName('More options')
  })

  it('says nothing when there is nothing newer', async () => {
    platform.published = '1.6.1'
    render(<App />)
    await settle()

    expect(pills()).toEqual([])
    expect(menuButton()).toHaveAccessibleName('More options')
  })
})

describe('before the first activity', BUDGET, () => {
  // The first day has its own door in the calendar, and nothing else to say: the visit
  // is not spent on a screen with no habit on it.
  it('waits for the first activity, and spends no visit before it', async () => {
    useCalendarStore.setState({ activities: [] })
    render(<App />)
    await pastTheLeaving()

    expect(pills()).toEqual([])
    expect(useCalendarStore.getState()).toMatchObject({
      updateNoticeSeenFor: null,
      updateNoticeVisits: 0,
    })

    await act(async () => useCalendarStore.setState({ activities: [anActivity] }))

    expect(await screen.findAllByTestId('update-pill')).not.toEqual([])
    await waitFor(() => expect(useCalendarStore.getState().updateNoticeVisits).toBe(1))
  })
})

describe('taken, the version is seen', BUDGET, () => {
  it('does not bring the pill back once Download was pressed', async () => {
    const { unmount } = render(<App />)
    await openTheSheet()
    await userEvent.click(screen.getByRole('button', { name: 'Download' }))
    await waitFor(() => expect(openedUrls()).toEqual([{ url: APK_URL }]))
    relaunch(unmount)

    render(<App />)
    await pastTheLeaving()

    expect(pills()).toEqual([])
    // Still out, for as long as it is: the dot and the menu entry say so.
    expect(menuButton()).toHaveAccessibleName('More options, update available')
  })

  it('does not bring the pill back once the downloads page was opened', async () => {
    onADesktop('deb')
    const { unmount } = render(<App />)
    await openTheSheet()
    await userEvent.click(screen.getByRole('button', { name: 'Downloads page' }))
    await waitFor(() => expect(openedUrls()).toHaveLength(1))
    relaunch(unmount)

    render(<App />)
    await pastTheLeaving()

    expect(pills()).toEqual([])
    expect(gear()).toHaveAccessibleName('Settings, update available')
  })
})

describe('an open sheet', BUDGET, () => {
  // The pill's visits can end under it: a new day, or half an hour away with the sheet
  // open. The pill goes; the sheet stays until it is closed.
  it('stays open when the last visit of the pill ends under it', async () => {
    useCalendarStore.setState({ updateNoticeSeenFor: '1.6.2', updateNoticeVisits: 2 })
    render(<App />)
    await openTheSheet()
    expect(useCalendarStore.getState().updateNoticeVisits).toBe(3)

    await awayFor(31)
    await pastTheLeaving()

    expect(pills()).toEqual([])
    expect(sheet()).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Download' }))
    await waitFor(() => expect(openedUrls()).toEqual([{ url: APK_URL }]))
    await waitFor(() => expect(sheet()).not.toBeInTheDocument())
  })

  it('stays open when the day changes under it', async () => {
    useCalendarStore.setState({ updateNoticeSeenFor: '1.6.2', updateNoticeVisits: 2 })
    render(<App />)
    await openTheSheet()

    await theNextDay()
    await pastTheLeaving()

    expect(pills()).toEqual([])
    expect(sheet()).toBeInTheDocument()
  })
})

describe('copies that something else keeps up to date', BUDGET, () => {
  // The Microsoft Store, Play and the snap store update their own copies: no pill, no dot,
  // no question asked at all.
  it.each(['store', 'play', 'snap'])('never shows it to a copy from %s', async (where) => {
    if (where === 'play') {
      platform.source = 'play'
    } else {
      platform.source = null
      platform.format = where
    }
    check.mockResolvedValue({ version: '1.6.2', download: vi.fn(), install: vi.fn() })
    render(<App />)
    await pastTheLeaving()

    expect(pills()).toEqual([])
    expect(screen.queryAllByTestId('update-dot')).toEqual([])
    expect(check).not.toHaveBeenCalled()
    expect(invoked.mock.calls.map(([command]) => command)).not.toContain('latest_version')
  })
})

describe('three visits per version', BUDGET, () => {
  it('is in the header in visits 1, 2 and 3 after launches, and not in the fourth', async () => {
    const seen: boolean[] = []
    for (let launch = 0; launch < 4; launch++) {
      const { unmount } = render(<App />)
      await pastTheLeaving()
      seen.push(pills().length > 0)
      relaunch(unmount)
    }

    expect(seen).toEqual([true, true, true, false])
    expect(useCalendarStore.getState()).toMatchObject({
      updateNoticeSeenFor: '1.6.2',
      updateNoticeVisits: 3,
    })
  })

  it('leaves the dot, the menu entry and Settings once its visits are over', async () => {
    useCalendarStore.setState({ updateNoticeSeenFor: '1.6.2', updateNoticeVisits: 3 })
    render(<App />)
    await pastTheLeaving()

    expect(pills()).toEqual([])
    expect(menuButton()).toHaveAccessibleName('More options, update available')
    await userEvent.click(menuButton())
    expect(screen.getByRole('menuitem', { name: 'Update to 1.6.2' })).toBeInTheDocument()
  })

  it('counts coming back after more than half an hour away as a visit', async () => {
    render(<App />)
    await screen.findAllByTestId('update-pill')
    // Later, so that what brings it back is the new visit and nothing else.
    await openTheSheet()
    await userEvent.click(screen.getByRole('button', { name: 'Later' }))
    await waitFor(() => expect(pills()).toEqual([]))

    await awayFor(29)
    expect(pills()).toEqual([])
    expect(useCalendarStore.getState().updateNoticeVisits).toBe(1)

    await awayFor(31)
    expect(pills()).not.toEqual([])
    expect(useCalendarStore.getState().updateNoticeVisits).toBe(2)

    await awayFor(31)
    expect(useCalendarStore.getState().updateNoticeVisits).toBe(3)
    await awayFor(31)
    expect(pills()).toEqual([])
    expect(useCalendarStore.getState().updateNoticeVisits).toBe(3)
  })

  it('counts a new day as a visit', async () => {
    useCalendarStore.setState({ updateNoticeSeenFor: '1.6.2', updateNoticeVisits: 2 })
    render(<App />)
    await screen.findAllByTestId('update-pill')
    await waitFor(() => expect(useCalendarStore.getState().updateNoticeVisits).toBe(3))

    await theNextDay()

    expect(pills()).toEqual([])
    expect(useCalendarStore.getState().updateNoticeVisits).toBe(3)
  })

  it('starts again at the first visit for a newer version', async () => {
    useCalendarStore.setState({ updateNoticeSeenFor: '1.6.1', updateNoticeVisits: 3 })
    render(<App />)

    expect(await screen.findAllByTestId('update-pill')).not.toEqual([])
    expect(pill()).toHaveAccessibleName('Daylo 1.6.2 is out. Update')
    await waitFor(() =>
      expect(useCalendarStore.getState()).toMatchObject({
        updateNoticeSeenFor: '1.6.2',
        updateNoticeVisits: 1,
      })
    )
  })
})

describe('not one of the notices of a visit (#326)', BUDGET, () => {
  it('lets the question with stars come in a visit the pill is up in', async () => {
    owedTheQuestion()
    render(<App />)
    await screen.findAllByTestId('update-pill')

    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()
  })

  it('lets the reminder offer come in a visit the pill is up in', async () => {
    owedTheReminderOffer()
    render(<App />)
    await screen.findAllByTestId('update-pill')

    expect(await screen.findByText('Remind me each evening?')).toBeInTheDocument()
    expect(pills()).not.toEqual([])
  })

  it('does not take the visit once its sheet is closed either', async () => {
    render(<App />)
    await openTheSheet()
    await userEvent.click(screen.getByRole('button', { name: 'Later' }))
    await pastTheLeaving()

    expect(useCalendarStore.getState()._offerThisSession).toBeNull()
    await act(async () => owedTheReminderOffer())
    expect(await screen.findByText('Remind me each evening?')).toBeInTheDocument()
  })

  // The sheet is asked for, and counts as an open dialog while it is: nothing puts itself
  // over it.
  it('keeps the question with stars from opening over its sheet', async () => {
    render(<App />)
    await openTheSheet()

    await act(async () => owedTheQuestion())
    await act(async () => useCalendarStore.setState({ _feedbackAsked: true }))
    await pastTheLeaving()

    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()
  })
})

describe('on a desktop', BUDGET, () => {
  it('opens the sheet with Update, which starts the install the card narrates', async () => {
    const download = onADesktop()
    render(<App />)
    expect(await screen.findAllByTestId('update-pill')).not.toEqual([])
    expect(gear()).toHaveAccessibleName('Settings')

    await openTheSheet()
    await userEvent.click(screen.getByRole('button', { name: 'Update' }))

    await waitFor(() => expect(download).toHaveBeenCalledOnce())
    await waitFor(() => expect(sheet()).not.toBeInTheDocument())
    expect(screen.getByTestId('update-notice')).toHaveTextContent('Downloading…')
    expect(pills()).toEqual([])
  })

  it('names the downloads page on a .deb, and opens it', async () => {
    onADesktop('deb')
    render(<App />)
    await openTheSheet()

    const button = screen.getByTestId('update-sheet-download')
    expect(button).toHaveTextContent(/^Downloads page$/)
    await userEvent.click(button)

    await waitFor(() =>
      expect(openedUrls()).toEqual([{ url: 'https://daylo.henfrydls.com/#download' }])
    )
  })

  it('moves the offer to the dot on the gear after Later', async () => {
    onADesktop()
    render(<App />)
    await openTheSheet()

    await userEvent.click(screen.getByRole('button', { name: 'Later' }))

    await waitFor(() => expect(gear()).toHaveAccessibleName('Settings, update available'))
    expect(pills()).toEqual([])
  })

  // Installed, the relaunch did not happen, and the card that said so was closed. In the
  // next visit what the pill offers is the restart, and nothing is downloaded again.
  it('offers the restart in the next visit when the relaunch did not happen', async () => {
    // The app stays open on the old version.
    restartApp.mockRejectedValue(new Error('no'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const download = vi.fn(async (onEvent: (progress: unknown) => void) => {
      onEvent({ event: 'Started', data: { contentLength: 100 } })
    })
    onADesktop('appimage', download)
    render(<App />)
    await openTheSheet()
    await userEvent.click(screen.getByRole('button', { name: 'Update' }))
    const card = await screen.findByTestId('update-notice')
    await waitFor(() => expect(card).toHaveTextContent('Restart Daylo to finish'))
    await userEvent.click(within(card).getByRole('button', { name: 'Later' }))
    await waitFor(() => expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument())

    await awayFor(31)

    expect(await screen.findAllByTestId('update-pill')).not.toEqual([])
    expect(pill()).toHaveAccessibleName('Daylo 1.6.2 is ready. Restart')
    expect(pill()).toHaveTextContent('Restart')
    const opened = await openTheSheet()
    expect(opened).toHaveAccessibleName('Daylo 1.6.2 is ready')
    expect(restartApp).toHaveBeenCalledOnce()
    await userEvent.click(within(opened).getByRole('button', { name: 'Restart' }))

    await waitFor(() => expect(restartApp).toHaveBeenCalledTimes(2))
    expect(download).toHaveBeenCalledOnce()
  })

  // The row under "Your version" says so, and the button below it takes it.
  it('says Update available in Settings, with the button that takes it', async () => {
    const download = onADesktop()
    render(<App />)
    await screen.findAllByTestId('update-pill')

    await userEvent.click(gear())
    await screen.findByTestId('settings')
    expect(screen.getByTestId('settings-update-status')).toHaveTextContent('Update available')

    await userEvent.click(screen.getByTestId('settings-update'))
    await waitFor(() => expect(download).toHaveBeenCalledOnce())
  })
})
