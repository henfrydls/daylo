import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { useCalendarStore } from './store'
import { useOpenDialogs } from './hooks'
import { UPDATE_SHEET_ARMS_AFTER } from './components/updates/UpdateSheet'
import { formatDate } from './lib/dates'

/**
 * At most one notice a session that nobody asked for, and never one while something else
 * is open (#326). The notices: the question with stars, the reminder offer, the loose APK's
 * update sheet, the update card above the calendar on a desktop, and the card that says
 * what changed. A notice somebody opens themselves, the question from "Send feedback", is
 * not that one notice, and closing it does not bring up another.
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
})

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

describe('one notice a session that nobody asked for (#326)', () => {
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
  // the next launch, and the gear's dot has it meanwhile.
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
