import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { useCalendarStore } from './store'
import { useOpenDialogs } from './hooks'
import { formatDate } from './lib/dates'
import { RELEASE_NOTE, THIS_VERSION } from './lib/whatsNew'
import { useSaveNotice } from './store/saveNotice'

/**
 * The card that says what changed, on the first launch after an update (#194), and its
 * place among everything else that puts itself. Mocked at the platform's door as in
 * App.saveNotice.test.tsx, so the update card and sheet, the question with stars and the
 * reminder offer all decide for real.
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
    // The version before this one ran here last: this launch is the first after updating.
    lastVersionRan: '0.9.0',
  })
})

afterEach(() => {
  vi.restoreAllMocks()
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

const card = () => screen.queryByTestId('whats-new')

describe('the card that says what changed', () => {
  it("has a note to say: the build carries this version's", () => {
    expect(RELEASE_NOTE.length).toBeGreaterThan(0)
  })

  it('comes up once, on the first launch after an update, and the version is written down', async () => {
    const { unmount } = render(<App />)
    await settle()
    expect(card()).toHaveTextContent(`Daylo is now ${THIS_VERSION}.`)
    expect(useCalendarStore.getState().lastVersionRan).toBe(THIS_VERSION)

    // The next launch says nothing, closed or not.
    unmount()
    render(<App />)
    await settle()
    expect(card()).not.toBeInTheDocument()
  })

  // jsdom matches no media query, so this is the phone: one line, the note when asked.
  it('on a phone says one line, and the note when asked for', async () => {
    render(<App />)
    await settle()
    expect(card()).not.toHaveTextContent(RELEASE_NOTE)
    await userEvent.click(within(card()!).getByRole('button', { name: "What's new" }))
    expect(card()).toHaveTextContent(RELEASE_NOTE)
  })

  it('on a wide screen says the whole note', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('min-width'),
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList
    )
    render(<App />)
    await settle()
    expect(card()).toHaveTextContent(`Daylo is now ${THIS_VERSION}. ${RELEASE_NOTE}`)
  })

  it('goes with its cross and does not come back in that session', async () => {
    render(<App />)
    await settle()
    await userEvent.click(within(card()!).getByRole('button', { name: 'Close' }))
    expect(card()).not.toBeInTheDocument()
  })

  it('says nothing to a new installation, and still writes the version down', async () => {
    useCalendarStore.setState({ _checkinStart: 'new', lastVersionRan: null })
    render(<App />)
    await settle()
    expect(card()).not.toBeInTheDocument()
    expect(useCalendarStore.getState().lastVersionRan).toBe(THIS_VERSION)
  })

  it('says nothing before the first habit exists', async () => {
    useCalendarStore.setState({ activities: [] })
    render(<App />)
    await settle()
    expect(card()).not.toBeInTheDocument()
  })

  it('says nothing when the same version opens again', async () => {
    useCalendarStore.setState({ lastVersionRan: THIS_VERSION })
    render(<App />)
    await settle()
    expect(card()).not.toBeInTheDocument()
  })

  // 1.6.4, then 1.6.3 for a while, then 1.6.4 again: the card for 1.6.4 was already said.
  it('does not write an older version down over a newer one', async () => {
    useCalendarStore.setState({ lastVersionRan: '99.0.0' })
    render(<App />)
    await settle()
    expect(card()).not.toBeInTheDocument()
    expect(useCalendarStore.getState().lastVersionRan).toBe('99.0.0')
  })

  it('comes up for a copy from before versions were written down', async () => {
    useCalendarStore.setState({ lastVersionRan: null })
    render(<App />)
    await settle()
    expect(card()).toBeInTheDocument()
  })
})

describe('in front of the rest, and behind the card that says a write failed', () => {
  // The card that says a write failed is pinned over the page so that nothing moves. This
  // one is in the page: taking it away then would move everything under it.
  it('stays where it is when a write fails after it came up', async () => {
    render(<App />)
    await settle()
    expect(card()).toBeInTheDocument()

    act(() => useSaveNotice.getState().show())
    await settle()
    expect(screen.getByTestId('save-notice')).toBeInTheDocument()
    expect(card()).toBeInTheDocument()
  })

  it('does not come up once a write has failed in that session', async () => {
    useSaveNotice.setState({ up: true, shown: true })
    render(<App />)
    await settle()
    expect(card()).not.toBeInTheDocument()
  })

  // Still on screen when a new session starts, after half an hour away (#326): it keeps
  // that one too, or the question would come up beside it.
  it('keeps the question with stars away while it is still up in a new session', async () => {
    render(<App />)
    await settle()
    expect(card()).toBeInTheDocument()

    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 31 * 60 * 1000)
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(async () => useCalendarStore.setState({ _feedbackAsked: true }))
    await pastTheLeaving()

    expect(card()).toBeInTheDocument()
    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()
  })

  // And closed after that, it does not let the question come up behind it.
  it('keeps the question with stars away once it is closed in that new session', async () => {
    render(<App />)
    await settle()
    expect(card()).toBeInTheDocument()

    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 31 * 60 * 1000)
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(async () => useCalendarStore.setState({ _feedbackAsked: true }))
    await settle()

    await userEvent.click(within(card()!).getByRole('button', { name: 'Close' }))
    await pastTheLeaving()

    expect(card()).not.toBeInTheDocument()
    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()
  })

  it('keeps the question with stars from putting itself in that session', async () => {
    useCalendarStore.setState({ _feedbackAsked: true })
    render(<App />)
    await settle()
    expect(card()).toBeInTheDocument()
    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()

    await userEvent.click(within(card()!).getByRole('button', { name: 'Close' }))
    await pastTheLeaving()
    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()
  })

  it('keeps the reminder offer for the next session', async () => {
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
    await pastTheLeaving()
    expect(card()).toBeInTheDocument()
    expect(screen.queryByText('Remind me each evening?')).not.toBeInTheDocument()
  })

  it("keeps the APK's update sheet for the next session, without spending it", async () => {
    platform.published = '9.9.9'
    render(<App />)
    await settle()
    await pastTheLeaving()
    expect(card()).toBeInTheDocument()
    expect(screen.queryByTestId('update-sheet')).not.toBeInTheDocument()
    expect(useCalendarStore.getState().updateNoticeSeenFor).toBeNull()
  })
})

describe('on a desktop with a newer version out', () => {
  beforeEach(() => {
    platform.source = null
    platform.format = 'appimage'
    check.mockResolvedValue({ version: '9.9.9', download: vi.fn(), install: vi.fn() })
  })

  // One card in that place, never two. The offer waits for the next session, unspent, and
  // the gear's dot has it meanwhile.
  it('holds the offer back, unspent, with the dot on the gear', async () => {
    render(<App />)
    await settle()
    expect(card()).toBeInTheDocument()
    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()
    expect(useCalendarStore.getState().updateNoticeSeenFor).toBeNull()
    expect(screen.getAllByTestId('settings-button')[0]).toHaveAccessibleName(
      'Settings, update available'
    )
  })

  // Once an update is being taken, the card in that place narrates it, and this one goes:
  // the two never stand together.
  it('gives the place to an update being taken', async () => {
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
    expect(card()).toBeInTheDocument()

    await userEvent.click(screen.getAllByTestId('settings-button')[0])
    await userEvent.click(await screen.findByTestId('settings-update'))
    await settle()

    expect(screen.getByTestId('update-notice')).toBeInTheDocument()
    expect(card()).not.toBeInTheDocument()
  })
})
