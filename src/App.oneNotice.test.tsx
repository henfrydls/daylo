import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { act, configure, fireEvent, getConfig, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { useCalendarStore } from './store'
import { useSaveNotice } from './store/saveNotice'
import { useOpenDialogs } from './hooks'
import { UPDATE_SHEET_ARMS_AFTER } from './components/updates/UpdateSheet'
import { formatDate } from './lib/dates'

/**
 * At most one notice a session that nobody asked for, and never one while something else
 * is open (#326). The notices: the question with stars, the reminder offer, the loose APK's
 * update sheet, the update card above the calendar on a desktop, and the card that says
 * what changed. A notice somebody opens themselves, the question from "Send feedback", is
 * never held back, and closing it does not bring up another.
 *
 * A session ends when the day changes, or when somebody comes back after more than half an
 * hour away: a window left open all week is many sessions, not one.
 *
 * Mocked at the platform's door as in App.updateSheet.test.tsx, so everything above it
 * decides for real.
 */

const NOW = '2026-11-01T00:00:00.000Z'
const platform = vi.hoisted(() => ({
  source: 'apk' as string | null,
  format: null as string | null,
  published: null as string | null,
}))
const remindersAvailable = vi.hoisted(() => vi.fn())
const checkinFields = vi.hoisted(() => vi.fn())
const check = vi.hoisted(() => vi.fn())

vi.mock('@tauri-apps/api/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tauri-apps/api/core')>()),
  isTauri: () => true,
  invoke: (command: string) => {
    if (command === 'install_format') {
      return platform.source === null
        ? Promise.resolve(platform.format)
        : Promise.reject('not registered here')
    }
    if (command === 'install_source') return Promise.resolve(platform.source)
    if (command === 'latest_version') {
      return platform.published === null
        ? Promise.reject('could not ask')
        : Promise.resolve(platform.published)
    }
    return Promise.resolve()
  },
}))
vi.mock('@tauri-apps/api/app', () => ({ getVersion: () => Promise.resolve('1.6.1') }))
vi.mock('@tauri-apps/plugin-updater', () => ({ check: () => check() }))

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
  check.mockReset().mockResolvedValue(null)
  platform.source = 'apk'
  platform.format = null
  // Nothing newer unless a test says so.
  platform.published = null
  remindersAvailable.mockReset().mockResolvedValue(true)
  checkinFields.mockReset().mockResolvedValue({ version: '1.6.1', os: 'android', source: 'apk' })
  useOpenDialogs.setState({ open: 0 })
  useSaveNotice.setState({ up: false, shown: false })
  useCalendarStore.setState({
    // This version has run here before: the card that says what changed is not up.
    lastVersionRan: __APP_VERSION__,
    _hasHydrated: true,
    _checkinStart: 'decided',
    checkinEnabled: false,
    activities: [anActivity],
    logs: [],
    selectedDate: null,
    reminderEnabled: false,
    reminderOffered: true,
    reminderLastTickDay: null,
    reminderOfferDismissals: 0,
    reminderOfferDismissedOn: null,
    _reminderOfferClosed: false,
    _tickedThisSession: false,
    _loggedThisSession: false,
    _offerThisSession: null,
    _feedbackAsked: false,
    feedbackInviteSeen: true,
    updatesEnabled: true,
    updateNoticeSeenFor: null,
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  setVisibility('visible')
})

/**
 * The time each test here may take. These render the whole App and wait for real dialogs to
 * leave, half a second each, several times a test: about two seconds on a quiet machine,
 * and up to twenty under load, as on CI's two cores. Past the default five, Vitest fails
 * the test but does not stop it, and its act() calls run on into the next test, which then
 * finds an empty page: one slow test took the whole file with it.
 */
const BUDGET = { timeout: 30_000 }

// For the same reason, what is awaited (the question and Import arrive in chunks loaded on
// demand, a backup is read from a file) may take longer than Testing Library's one second.
// A wait ends as soon as the thing is there, so this costs nothing when the machine is
// quiet, and changes nothing that is checked to be absent.
let waitedBefore: number
beforeAll(() => {
  waitedBefore = getConfig().asyncUtilTimeout
  configure({ asyncUtilTimeout: 10_000 })
})
afterAll(() => configure({ asyncUtilTimeout: waitedBefore }))

/** What the page says about whether it is on screen, as the browser would. */
function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
}

/** The window hidden, and back `minutes` later by the clock. */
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

/** Long enough for the platform to answer twice: how it was installed, then the manifest. */
async function settle() {
  for (let i = 0; i < 6; i++) await act(async () => {})
}

/** Longer than a dialog takes to leave the page, and than the lazy question takes to load. */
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

/** Past the gate of the question with stars, as App.test.tsx puts it, not yet asked. */
function owedTheQuestion() {
  useCalendarStore.setState({
    logs: [day(7), day(4)].map((date) => ({
      id: date,
      activityId: 'a1',
      date,
      completed: true,
      createdAt: date,
    })),
    firstOpenedAt: day(7),
    feedbackInviteSeen: false,
  })
}

/** The reminder offer owed, with nothing ticked yet in this session. */
function owedTheReminderOffer() {
  useCalendarStore.setState({ reminderOffered: false })
}

/** Today ticked, the way the day sheet ticks it, with the sheet already closed. */
const tickToday = () => act(async () => useCalendarStore.getState().toggleLog('a1', day(0)))

const menuButton = () => screen.getAllByRole('button', { name: /^More options/ })[0]
const question = () => screen.queryByTestId('feedback-rating')
const reminderOffer = () => screen.queryByText('Remind me each evening?')
const updateSheet = () => screen.queryByTestId('update-sheet')

async function openSettings() {
  await userEvent.click(menuButton())
  await userEvent.click(screen.getByRole('menuitem', { name: 'Settings' }))
  return screen.findByTestId('settings')
}

describe('one notice a session that nobody asked for (#326)', BUDGET, () => {
  // Seen on Android: the question opened from "Send feedback", closed, and the reminder
  // offer came up behind it.
  it('does not bring up the reminder offer after the question somebody asked for', async () => {
    owedTheReminderOffer()
    render(<App />)
    await settle()
    await openSettings()
    await userEvent.click(await screen.findByTestId('settings-feedback'))
    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()

    await userEvent.click(screen.getByLabelText('Close modal'))
    await pastTheLeaving()
    fireEvent.click(screen.getByTestId('settings-close'))
    await pastTheLeaving()
    await tickToday()
    await pastTheLeaving()

    expect(question()).not.toBeInTheDocument()
    expect(reminderOffer()).not.toBeInTheDocument()
  })

  // The control for the one above: without the question, the same tick brings the offer.
  it('still makes the reminder offer after a tick when nothing came before it', async () => {
    owedTheReminderOffer()
    render(<App />)
    await settle()
    await tickToday()

    expect(await screen.findByText('Remind me each evening?')).toBeInTheDocument()
  })

  // Seen on the loose APK: the update sheet, and later in the same session the reminder
  // offer.
  it('does not make the reminder offer in a session that had the update sheet', async () => {
    platform.published = '1.6.2'
    owedTheReminderOffer()
    render(<App />)
    expect(await screen.findByTestId('update-sheet')).toBeInTheDocument()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, UPDATE_SHEET_ARMS_AFTER + 50))
    })
    await userEvent.click(screen.getByTestId('update-sheet-later'))
    await pastTheLeaving()

    await tickToday()
    await pastTheLeaving()

    expect(updateSheet()).not.toBeInTheDocument()
    expect(reminderOffer()).not.toBeInTheDocument()
  })

  // The question with stars is held to the same rule: not after the reminder offer, and
  // not after the update sheet, however many sheets close while it waits.
  it('does not put the question in a session that had the reminder offer', async () => {
    owedTheReminderOffer()
    owedTheQuestion()
    render(<App />)
    await settle()
    await tickToday()
    expect(await screen.findByText('Remind me each evening?')).toBeInTheDocument()

    await userEvent.click(screen.getByText('Not now'))
    await pastTheLeaving()
    // A sheet opened and closed while the question is owed: its usual moment.
    await act(async () => useCalendarStore.getState().setSelectedDate(day(0)))
    await pastTheLeaving()
    await act(async () => useCalendarStore.getState().setSelectedDate(null))
    await pastTheLeaving()

    expect(reminderOffer()).not.toBeInTheDocument()
    expect(question()).not.toBeInTheDocument()
  })

  it('does not put the question after the update card on a desktop', async () => {
    platform.source = null
    platform.format = 'appimage'
    remindersAvailable.mockResolvedValue(false)
    checkinFields.mockResolvedValue({ version: '1.6.1', os: 'linux', source: 'appimage' })
    check.mockResolvedValue({ version: '1.6.2', download: vi.fn(), install: vi.fn() })
    owedTheQuestion()
    render(<App />)
    expect(await screen.findByTestId('update-notice')).toBeInTheDocument()

    await tickToday()
    await pastTheLeaving()
    expect(question()).not.toBeInTheDocument()

    await userEvent.click(screen.getByTestId('update-notice-later'))
    await pastTheLeaving()
    expect(question()).not.toBeInTheDocument()
  })

  // The other way round: the question put first, the update card found after it waits for
  // the next session, and the gear's dot has it meanwhile.
  it('holds the update card back on a desktop once the question was put', async () => {
    platform.source = null
    platform.format = 'appimage'
    remindersAvailable.mockResolvedValue(false)
    checkinFields.mockResolvedValue({ version: '1.6.1', os: 'linux', source: 'appimage' })
    let found: (value: unknown) => void = () => {}
    check.mockReturnValue(new Promise((resolve) => (found = resolve)))
    owedTheQuestion()
    render(<App />)
    await settle()
    await tickToday()
    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()

    await act(async () => found({ version: '1.6.2', download: vi.fn(), install: vi.fn() }))
    await settle()

    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()
    expect(screen.getAllByTestId('settings-button')[0]).toHaveAccessibleName(
      'Settings, update available'
    )
    expect(useCalendarStore.getState().updateNoticeSeenFor).toBeNull()
  })
})

/** The loose APK's sheet up and closed with Later, the reminder offer owed. */
async function theSheetCameAndWent() {
  platform.published = '1.6.2'
  owedTheReminderOffer()
  render(<App />)
  expect(await screen.findByTestId('update-sheet')).toBeInTheDocument()
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, UPDATE_SHEET_ARMS_AFTER + 50))
  })
  await userEvent.click(screen.getByTestId('update-sheet-later'))
  await pastTheLeaving()
}

// Daylo is left open for days on a desktop and waits in the background on Android. A
// session that lasted as long as the process would let the update card on Monday keep
// everything else down all week.
describe('where a session ends (#326)', BUDGET, () => {
  it('ends when somebody comes back after more than half an hour away', async () => {
    await theSheetCameAndWent()

    await awayFor(31)
    await tickToday()

    expect(await screen.findByText('Remind me each evening?')).toBeInTheDocument()
  })

  // The offer is about the moment somebody has just logged: a tick from before the half
  // hour away does not make it in the new session, the next tick does.
  it('waits for a tick in the new session before the reminder offer', async () => {
    await theSheetCameAndWent()
    await tickToday()
    await pastTheLeaving()
    expect(reminderOffer()).not.toBeInTheDocument()

    await awayFor(31)
    await pastTheLeaving()
    expect(reminderOffer()).not.toBeInTheDocument()

    await tickToday()
    await tickToday()
    expect(await screen.findByText('Remind me each evening?')).toBeInTheDocument()
  })

  it('goes on when somebody comes back within half an hour', async () => {
    await theSheetCameAndWent()

    await awayFor(29)
    await tickToday()
    await pastTheLeaving()

    expect(reminderOffer()).not.toBeInTheDocument()
  })

  // The card that says a write failed held the session as the others do.
  it('lets go of the card that said a write failed once a new session starts', async () => {
    owedTheReminderOffer()
    render(<App />)
    await settle()
    act(() => useSaveNotice.getState().show())
    expect(await screen.findByTestId('save-notice')).toBeInTheDocument()
    act(() => useSaveNotice.getState().close())
    await tickToday()
    await pastTheLeaving()
    expect(reminderOffer()).not.toBeInTheDocument()

    await awayFor(31)
    await tickToday()
    await tickToday()

    expect(await screen.findByText('Remind me each evening?')).toBeInTheDocument()
  })

  // Still on screen when the session ends, it has the next one too: two at once otherwise.
  it('keeps the next session for a card still on screen', async () => {
    platform.source = null
    platform.format = 'appimage'
    remindersAvailable.mockResolvedValue(false)
    checkinFields.mockResolvedValue({ version: '1.6.1', os: 'linux', source: 'appimage' })
    check.mockResolvedValue({ version: '1.6.2', download: vi.fn(), install: vi.fn() })
    owedTheQuestion()
    render(<App />)
    expect(await screen.findByTestId('update-notice')).toBeInTheDocument()

    await awayFor(31)
    await tickToday()
    await pastTheLeaving()

    expect(screen.getByTestId('update-notice')).toBeInTheDocument()
    expect(question()).not.toBeInTheDocument()
  })

  // The offer still open when the session ends has the next one: answered after coming
  // back, it does not let the question with stars come up behind it.
  it('keeps the next session for the reminder offer still open', async () => {
    owedTheReminderOffer()
    owedTheQuestion()
    render(<App />)
    await settle()
    await tickToday()
    expect(await screen.findByText('Remind me each evening?')).toBeInTheDocument()

    await awayFor(31)
    await userEvent.click(screen.getByText('Not now'))
    await pastTheLeaving()
    expect(question()).not.toBeInTheDocument()
    // A sheet opened and closed while the question is owed: its usual moment.
    await act(async () => useCalendarStore.getState().setSelectedDate(day(0)))
    await pastTheLeaving()
    await act(async () => useCalendarStore.getState().setSelectedDate(null))
    await pastTheLeaving()

    expect(question()).not.toBeInTheDocument()
    expect(useCalendarStore.getState()._feedbackAsked).toBe(false)
  })

  // The same for the APK's update sheet, and for the question somebody asked for.
  it('keeps the next session for the update sheet still open', async () => {
    platform.published = '1.6.2'
    render(<App />)
    expect(await screen.findByTestId('update-sheet')).toBeInTheDocument()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, UPDATE_SHEET_ARMS_AFTER + 50))
    })
    await act(async () => owedTheQuestion())
    await tickToday()

    await awayFor(31)
    await userEvent.click(screen.getByTestId('update-sheet-later'))
    await pastTheLeaving()

    expect(question()).not.toBeInTheDocument()
  })

  it('keeps the next session for the question somebody asked for, still open', async () => {
    owedTheReminderOffer()
    render(<App />)
    await settle()
    await openSettings()
    await userEvent.click(await screen.findByTestId('settings-feedback'))
    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()

    await awayFor(31)
    await tickToday()
    await userEvent.click(screen.getByLabelText('Close modal'))
    await pastTheLeaving()
    fireEvent.click(screen.getByTestId('settings-close'))
    await pastTheLeaving()

    expect(reminderOffer()).not.toBeInTheDocument()
  })

  // Nor does the reminder offer come up beside the update card still on screen.
  it('keeps the reminder offer away from the update card still on screen', async () => {
    platform.source = null
    platform.format = 'appimage'
    checkinFields.mockResolvedValue({ version: '1.6.1', os: 'linux', source: 'appimage' })
    check.mockResolvedValue({ version: '1.6.2', download: vi.fn(), install: vi.fn() })
    owedTheReminderOffer()
    render(<App />)
    expect(await screen.findByTestId('update-notice')).toBeInTheDocument()

    await awayFor(31)
    await tickToday()
    await pastTheLeaving()

    expect(screen.getByTestId('update-notice')).toBeInTheDocument()
    expect(reminderOffer()).not.toBeInTheDocument()
  })

  it('keeps the next day for the reminder offer still open when the day changes', async () => {
    owedTheReminderOffer()
    owedTheQuestion()
    vi.useFakeTimers({ toFake: ['Date'] })
    render(<App />)
    await settle()
    await tickToday()
    expect(await screen.findByText('Remind me each evening?')).toBeInTheDocument()

    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    tomorrow.setHours(9, 0, 0, 0)
    vi.setSystemTime(tomorrow)
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    await settle()
    await userEvent.click(screen.getByText('Not now'))
    await pastTheLeaving()

    expect(question()).not.toBeInTheDocument()
    expect(useCalendarStore.getState()._feedbackAsked).toBe(false)
  })

  it('ends when the day changes with the app open', async () => {
    platform.source = null
    platform.format = 'appimage'
    remindersAvailable.mockResolvedValue(false)
    checkinFields.mockResolvedValue({ version: '1.6.1', os: 'linux', source: 'appimage' })
    check.mockResolvedValue({ version: '1.6.2', download: vi.fn(), install: vi.fn() })
    owedTheQuestion()
    vi.useFakeTimers({ toFake: ['Date'] })
    render(<App />)
    expect(await screen.findByTestId('update-notice')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('update-notice-later'))
    await pastTheLeaving()

    // The next morning, noticed the way the app notices it: the window taking the focus.
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    tomorrow.setHours(9, 0, 0, 0)
    vi.setSystemTime(tomorrow)
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    await settle()
    expect(useCalendarStore.getState().selectedDate).toBeNull()
    await tickToday()

    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()
  })
})
