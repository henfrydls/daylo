import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { useCalendarStore } from './store'
import { useOpenDialogs } from './hooks'
import { formatDate } from './lib/dates'
import { changesUrlFor, NEWS, NEWS_VERSION, RELEASE_NOTE, THIS_VERSION } from './lib/whatsNew'
import { newsFor } from './whatsNew/registry'
import { useSaveNotice } from './store/saveNotice'

/**
 * The pill that says what changed, in the first visit after an update (#194, #325), and
 * its place among everything else. Mocked at the platform's door as in
 * App.saveNotice.test.tsx, so the update pill, the question with stars and the reminder
 * offer all decide for real.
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
// The relaunch that does not happen by itself, which is what leaves the card on Restart.
vi.mock('@tauri-apps/plugin-process', () => ({
  relaunch: () => Promise.reject(new Error('no relaunch here')),
}))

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

const anActivity = { id: 'a1', name: 'Read', color: '#10B981', createdAt: NOW, updatedAt: NOW }

beforeEach(() => {
  invoked.mockReset()
  check.mockReset().mockResolvedValue(null)
  platform.source = 'apk'
  platform.format = null
  platform.published = null
  platform.held = null
  remindersAvailable.mockReset().mockResolvedValue(false)
  checkinFields.mockReset().mockResolvedValue({ version: '1.6.1', os: 'android', source: 'apk' })
  useOpenDialogs.setState({ open: 0 })
  useSaveNotice.setState({ up: false, shown: false })
  useCalendarStore.setState({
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
    // The version before this one ran here last: this launch is the first after updating.
    lastVersionRan: '0.9.0',
    news: null,
    _newsCountedIn: null,
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  setVisibility('visible')
})

async function settle() {
  for (let i = 0; i < 6; i++) await act(async () => {})
}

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

// The header mounts it twice, one for a phone and one for wider screens; jsdom applies no
// media queries, so the first is as good as the other.
const pill = () => screen.queryAllByTestId('whats-new-pill')[0] ?? null
const sheet = () => screen.queryByTestId('whats-new-sheet')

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

// The news this build carries (lib/whatsNew.ts, NEWS): its own, or in a version in silence
// the last version's (changelog.d/NEWS-OF). The pill, its sheet and the news kept are of
// that version; the version written down is this one.
describe('the pill that says what changed', () => {
  it("has a note to say: the build carries this version's", () => {
    expect(RELEASE_NOTE.length).toBeGreaterThan(0)
  })

  it('carries news to tell: its own, or the last version that had some', () => {
    expect(NEWS?.note.length).toBeGreaterThan(0)
  })

  it('comes up in the first launch after an update, and the version is written down', async () => {
    const { unmount } = render(<App />)
    await settle()
    expect(pill()).toHaveAccessibleName(`See what's new in Daylo ${NEWS_VERSION}`)
    expect(pill()).toHaveTextContent("What's new")
    expect(useCalendarStore.getState().lastVersionRan).toBe(THIS_VERSION)
    expect(useCalendarStore.getState().news).toEqual({
      version: NEWS_VERSION,
      visits: 0,
      done: false,
      seen: [],
    })
    // Nothing opens by itself.
    expect(sheet()).not.toBeInTheDocument()

    // The next launch, not pressed, it is there again: its visit was not used.
    unmount()
    useCalendarStore.setState({ _visit: 0, _newsCountedIn: null })
    render(<App />)
    await settle()
    expect(pill()).toBeInTheDocument()
  })

  it('opens what is new in a sheet when pressed, and leaves the header', async () => {
    render(<App />)
    await settle()

    await userEvent.click(pill()!)

    // A version that draws what it changed shows the drawing and its title; one that draws
    // nothing shows its sentence. The same test for both, whichever this build is.
    const opened = await screen.findByRole('dialog', { name: `What's new in ${NEWS_VERSION}` })
    if (within(opened).queryByTestId('whats-new-scene')) {
      const titles = newsFor(NEWS_VERSION, {
        platform: 'web',
        wide: false,
        weekStart: 'sunday',
        doneColor: 'green',
        activities: [],
        logs: [],
        today: formatDate(new Date()),
      }).scenes.map((scene) => scene.title)
      expect(titles).toContain(within(opened).getByRole('heading', { level: 3 }).textContent)
    } else {
      expect(opened).toHaveTextContent(NEWS!.note)
    }
    expect(pill()).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Got it' }))
    await waitFor(() => expect(sheet()).not.toBeInTheDocument())
    expect(pill()).not.toBeInTheDocument()
  })

  it('leads to the whole list of changes from its sheet', async () => {
    render(<App />)
    await settle()
    await userEvent.click(pill()!)

    await userEvent.click(await screen.findByRole('link', { name: 'All changes' }))

    await waitFor(() =>
      expect(invoked).toHaveBeenCalledWith('plugin:opener|open_url', {
        url: changesUrlFor(NEWS_VERSION),
      })
    )
  })

  // Three visits in which somebody did something, and the fourth has no pill.
  it('stays for three visits that were used, and not the fourth', async () => {
    render(<App />)
    await settle()
    for (let used = 1; used <= 3; used++) {
      expect(pill()).toBeInTheDocument()
      await userEvent.keyboard('{Shift}')
      expect(useCalendarStore.getState().news).toMatchObject({ visits: used })
      // A second use in the same visit counts nothing.
      await userEvent.keyboard('{Shift}')
      expect(useCalendarStore.getState().news).toMatchObject({ visits: used })
      await awayFor(31)
    }
    expect(pill()).not.toBeInTheDocument()
  })

  // A press anywhere is a use, as a key is.
  it('counts a visit at a press anywhere', async () => {
    render(<App />)
    await settle()
    await userEvent.pointer({ keys: '[MouseLeft]', target: document.body })
    expect(useCalendarStore.getState().news).toMatchObject({ visits: 1 })
    expect(pill()).toBeInTheDocument()
  })

  // A visit that starts with nobody there (midnight with the window open) spends nothing.
  it('counts no visit in which nothing was pressed', async () => {
    render(<App />)
    await settle()
    await awayFor(31)
    await awayFor(31)
    await awayFor(31)
    await awayFor(31)
    expect(useCalendarStore.getState().news).toMatchObject({ visits: 0 })
    expect(pill()).toBeInTheDocument()
  })

  // Opened, it stays open until it is closed, whatever the visit does under it.
  it('leaves its sheet open when the visit ends under it', async () => {
    render(<App />)
    await settle()
    await userEvent.click(pill()!)
    await screen.findByTestId('whats-new-sheet')

    await awayFor(31)
    await pastTheLeaving()

    expect(sheet()).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Got it' }))
    await pastTheLeaving()
    expect(sheet()).not.toBeInTheDocument()
  })

  // A new day is a new visit: the one that was used is counted, and the pill stays.
  it('stays when the day changes', async () => {
    render(<App />)
    await settle()
    expect(pill()).toBeInTheDocument()
    await userEvent.keyboard('{Shift}')

    vi.useFakeTimers({ toFake: ['Date'] })
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    tomorrow.setHours(9, 0, 0, 0)
    vi.setSystemTime(tomorrow)
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    await settle()
    vi.useRealTimers()

    expect(pill()).toBeInTheDocument()
    expect(useCalendarStore.getState().news).toMatchObject({ visits: 1 })
  })

  it('does not come back once pressed, not even in the next launch', async () => {
    const { unmount } = render(<App />)
    await settle()
    await userEvent.click(pill()!)
    await userEvent.click(await screen.findByRole('button', { name: 'Got it' }))
    await waitFor(() => expect(sheet()).not.toBeInTheDocument())
    expect(useCalendarStore.getState().news).toMatchObject({ done: true, visits: 1 })

    unmount()
    useCalendarStore.setState({ _visit: 0, _newsCountedIn: null })
    render(<App />)
    await settle()
    expect(pill()).not.toBeInTheDocument()
  })

  it('says nothing to a new installation, keeps no news, and still writes the version down', async () => {
    useCalendarStore.setState({ _checkinStart: 'new', lastVersionRan: null })
    render(<App />)
    await settle()
    expect(pill()).not.toBeInTheDocument()
    expect(useCalendarStore.getState().news).toBeNull()
    expect(useCalendarStore.getState().lastVersionRan).toBe(THIS_VERSION)
  })

  // The news start all the same, for the mark in Settings; the pill waits for a habit.
  it('says nothing before the first habit exists, and spends no visit', async () => {
    useCalendarStore.setState({ activities: [] })
    render(<App />)
    await settle()
    expect(pill()).not.toBeInTheDocument()
    await userEvent.keyboard('{Shift}')
    expect(useCalendarStore.getState().news).toMatchObject({ visits: 0, done: false })
  })

  it('says nothing when the same version opens again', async () => {
    useCalendarStore.setState({ lastVersionRan: THIS_VERSION })
    render(<App />)
    await settle()
    expect(pill()).not.toBeInTheDocument()
  })

  // 1.6.4, then 1.6.3 for a while, then 1.6.4 again: the news of 1.6.4 was already said.
  it('does not write an older version down over a newer one', async () => {
    useCalendarStore.setState({ lastVersionRan: '99.0.0' })
    render(<App />)
    await settle()
    expect(pill()).not.toBeInTheDocument()
    expect(useCalendarStore.getState().lastVersionRan).toBe('99.0.0')
  })

  it('comes up for a copy from before versions were written down', async () => {
    useCalendarStore.setState({ lastVersionRan: null })
    render(<App />)
    await settle()
    expect(pill()).toBeInTheDocument()
  })
})

describe('beside the rest', () => {
  // The card that says a write failed outranks everything: the pill hides under it, and
  // nothing is spent while it does.
  it('hides when a write fails after it came up, and spends nothing', async () => {
    render(<App />)
    await settle()
    expect(pill()).toBeInTheDocument()

    act(() => useSaveNotice.getState().show())
    await settle()
    expect(screen.getByTestId('save-notice')).toBeInTheDocument()
    expect(pill()).not.toBeInTheDocument()
    expect(useCalendarStore.getState().news).toMatchObject({ visits: 0, done: false })
  })

  // Hidden behind the card that says a write failed: it neither counts nor closes.
  it('hides while a write has failed, counting nothing, and comes back after', async () => {
    useSaveNotice.setState({ up: true, shown: true })
    render(<App />)
    await settle()
    expect(pill()).not.toBeInTheDocument()
    await userEvent.keyboard('{Shift}')
    expect(useCalendarStore.getState().news).toMatchObject({ visits: 0, done: false })

    act(() => useSaveNotice.setState({ up: false, shown: false }))
    await settle()
    expect(pill()).toBeInTheDocument()
  })

  // Not one of the notices of a visit (#325, lib/notices.ts): it holds nothing back.
  it('lets the question with stars come in the same visit', async () => {
    useCalendarStore.setState({ _feedbackAsked: true })
    render(<App />)
    await settle()

    expect(pill()).toBeInTheDocument()
    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()
  })

  it('lets the reminder offer come in the same visit', async () => {
    remindersAvailable.mockResolvedValue(true)
    useCalendarStore.setState({
      reminderOffered: false,
      reminderLastTickDay: day(0),
      reminderOfferDismissals: 0,
      reminderOfferDismissedOn: null,
      _reminderOfferClosed: false,
      _tickedThisSession: true,
    })
    render(<App />)
    await settle()

    expect(pill()).toBeInTheDocument()
    expect(await screen.findByText('Remind me each evening?')).toBeInTheDocument()
  })

  // Its sheet was asked for: nothing puts itself over it.
  it('keeps the question with stars from opening over its sheet', async () => {
    render(<App />)
    await settle()
    await userEvent.click(pill()!)
    await screen.findByTestId('whats-new-sheet')

    await act(async () => useCalendarStore.setState({ _feedbackAsked: true }))
    await pastTheLeaving()

    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()
  })
})

describe('with a newer version out as well', () => {
  // One pill at a time, and what changed first: the newer version waits for the next
  // visit, unspent, with the dot on the corner meanwhile. Then it has the header, and what
  // changed is closed for good in this version.
  it('holds the update pill back for that visit, unspent, with the dot', async () => {
    platform.published = '9.9.9'
    render(<App />)
    await settle()
    await pastTheLeaving()

    expect(pill()).toBeInTheDocument()
    expect(screen.queryAllByTestId('update-pill')).toEqual([])
    expect(useCalendarStore.getState().updateNoticeVisits).toBe(0)
    expect(screen.getAllByTestId('settings-button')[0]).toHaveAccessibleName(
      'Settings, update available'
    )

    // Opened in that visit, it still waits: the visit was this pill's.
    await userEvent.click(pill()!)
    await userEvent.click(await screen.findByRole('button', { name: 'Got it' }))
    await pastTheLeaving()
    expect(screen.queryAllByTestId('update-pill')).toEqual([])

    await awayFor(31)
    expect(screen.queryAllByTestId('update-pill')).not.toEqual([])
    expect(useCalendarStore.getState().updateNoticeVisits).toBe(1)
  })

  // With an offer, the first visit is what changed's, used or not; the second is the
  // update's, and what changed does not come back even when the offer goes.
  it('has the first visit only, used or not, and then closes for good', async () => {
    platform.published = '9.9.9'
    render(<App />)
    await settle()
    await pastTheLeaving()
    expect(pill()).toBeInTheDocument()
    expect(useCalendarStore.getState().news).toMatchObject({ visits: 1 })

    await awayFor(31)
    await pastTheLeaving()
    expect(pill()).not.toBeInTheDocument()
    expect(screen.queryAllByTestId('update-pill')).not.toEqual([])
    expect(useCalendarStore.getState().news).toMatchObject({ done: true })
    expect(useCalendarStore.getState().updateNoticeSeenFor).toBe('9.9.9')
  })

  // Once an update is being taken, the card above the calendar narrates it, and the pill
  // goes: the two never stand together.
  it('gives way to an update being taken', async () => {
    platform.source = null
    platform.format = 'appimage'
    check.mockResolvedValue({
      version: '9.9.9',
      // Started, and then still going: an update being taken.
      download: vi.fn((onEvent: (event: unknown) => void) => {
        onEvent({ event: 'Started', data: { contentLength: 100 } })
        return new Promise(() => {})
      }),
      install: vi.fn(),
    })
    render(<App />)
    await settle()
    expect(pill()).toBeInTheDocument()

    await userEvent.click(screen.getAllByTestId('settings-button')[0])
    await userEvent.click(await screen.findByTestId('settings-update'))
    await settle()

    expect(screen.getByTestId('update-notice')).toBeInTheDocument()
    expect(pill()).not.toBeInTheDocument()
    // Hidden, not spent: it neither counts nor closes while the update is being taken.
    expect(useCalendarStore.getState().news).toMatchObject({ done: false })
  })
})
