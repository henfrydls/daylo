import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { useCalendarStore } from './store'
import { useOpenDialogs } from './hooks'
import { UPDATE_SHEET_ARMS_AFTER } from './components/updates/UpdateSheet'
import { formatDate } from './lib/dates'
import { useSaveNotice } from './store/saveNotice'
import { COULD_NOT_SAVE } from './store'

/**
 * The card that says a write failed, and its place in front of everything else that
 * interrupts (#225). Mocked at the platform's door as in App.updateSheet.test.tsx, so the
 * update sheet, the card above the calendar, the question with stars and the reminder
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
const opened = () =>
  invoked.mock.calls.filter(([command]) => command === 'plugin:opener|open_url').map(([, a]) => a)

const anActivity = { id: 'a1', name: 'Read', color: '#10B981', createdAt: NOW, updatedAt: NOW }

beforeEach(() => {
  invoked.mockReset()
  check.mockReset().mockResolvedValue(null)
  platform.source = 'apk'
  platform.format = null
  platform.published = '1.6.2'
  platform.held = null
  remindersAvailable.mockReset().mockResolvedValue(true)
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
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

/** Long enough for the platform to answer twice: how it was installed, then the manifest. */
async function settle() {
  for (let i = 0; i < 6; i++) await act(async () => {})
}

/** Keeps the manifest from answering until the returned function is called. */
function holdTheManifest(): () => Promise<void> {
  let release = () => {}
  platform.held = new Promise<void>((resolve) => {
    release = resolve
  })
  return async () => {
    release()
    await settle()
  }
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

/** The sheet on screen and past the moment its presses start to count. */
async function sheetUp() {
  const found = await screen.findByTestId('update-sheet')
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, UPDATE_SHEET_ARMS_AFTER + 50))
  })
  return found
}

/** The window coming back once more than an hour has passed, which asks again. */
async function anHourLater(hours: number) {
  const now = Date.now()
  vi.spyOn(Date, 'now').mockReturnValue(now + hours * 60 * 60 * 1000)
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await settle()
}

const sheet = () => screen.queryByTestId('update-sheet')
// Both triggers are in the page at once, one for a phone and one for wider screens; jsdom
// applies no media queries, so the first is as good as the other.
const menuButton = () => screen.getAllByRole('button', { name: /^More options/ })[0]

/** A write failed: the card is up, as the storage adapter puts it up. */
const writeFailed = () => act(() => useSaveNotice.getState().show())
const card = () => screen.queryByTestId('save-notice')

describe('the card that says a write failed', () => {
  beforeEach(() => {
    remindersAvailable.mockResolvedValue(false)
    platform.published = null
  })

  it('says it above the calendar, with Export, and stays until it is closed', async () => {
    render(<App />)
    await settle()
    writeFailed()

    const shown = await screen.findByTestId('save-notice')
    expect(shown).toHaveTextContent(COULD_NOT_SAVE)
    expect(within(shown).getByRole('button', { name: 'Export' })).toBeInTheDocument()

    await userEvent.click(within(shown).getByRole('button', { name: 'Dismiss' }))
    expect(card()).not.toBeInTheDocument()
    expect(useSaveNotice.getState().up).toBe(false)
  })

  it('opens the export dialog straight from Export', async () => {
    render(<App />)
    await settle()
    writeFailed()

    await userEvent.click(
      within(await screen.findByTestId('save-notice')).getByRole('button', { name: 'Export' })
    )

    expect(await screen.findByRole('dialog', { name: /export/i })).toBeInTheDocument()
    expect(screen.queryByTestId('settings')).not.toBeInTheDocument()
  })

  it('comes back after another failure once it was closed', async () => {
    render(<App />)
    await settle()
    writeFailed()
    await userEvent.click(
      within(await screen.findByTestId('save-notice')).getByRole('button', { name: 'Dismiss' })
    )
    expect(card()).not.toBeInTheDocument()

    writeFailed()
    expect(await screen.findByTestId('save-notice')).toBeInTheDocument()
  })
})

describe('in front of everything else that interrupts', () => {
  it('keeps the update sheet down while it is up, and for the rest of the session', async () => {
    const release = holdTheManifest()
    render(<App />)
    await settle()
    writeFailed()
    await release()

    expect(card()).toBeInTheDocument()
    expect(sheet()).not.toBeInTheDocument()

    await userEvent.click(within(card()!).getByRole('button', { name: 'Dismiss' }))
    await pastTheLeaving()

    expect(sheet()).not.toBeInTheDocument()
    expect(menuButton()).toHaveAccessibleName('More options, update available')
    expect(useCalendarStore.getState().updateNoticeSeenFor).toBeNull()
  })

  it('keeps the question with stars from opening, and from following it', async () => {
    platform.published = null
    render(<App />)
    await settle()
    writeFailed()
    await act(async () => {
      useCalendarStore.setState({ _feedbackAsked: true })
    })
    await settle()
    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()

    await userEvent.click(within(card()!).getByRole('button', { name: 'Dismiss' }))
    await pastTheLeaving()

    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()
  })

  it('leaves a question already on screen where it is', async () => {
    platform.published = null
    useCalendarStore.setState({ _feedbackAsked: true })
    render(<App />)
    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()

    writeFailed()
    await pastTheLeaving()

    expect(screen.getByTestId('feedback-rating')).toBeInTheDocument()
  })

  it('still opens the question when somebody asks for it in Settings', async () => {
    platform.published = null
    render(<App />)
    await settle()
    writeFailed()

    await userEvent.click(menuButton())
    await userEvent.click(screen.getByRole('menuitem', { name: 'Settings' }))
    await userEvent.click(await screen.findByTestId('settings-feedback'))

    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()
  })

  it('keeps the reminder offer from asking, and from following it', async () => {
    platform.published = null
    owedTheReminderOffer()
    useCalendarStore.setState({ selectedDate: '2026-11-01' })
    render(<App />)
    await settle()
    writeFailed()

    await act(async () => {
      useCalendarStore.setState({ selectedDate: null })
    })
    await pastTheLeaving()
    expect(screen.queryByText('Remind me each evening?')).not.toBeInTheDocument()

    await userEvent.click(within(card()!).getByRole('button', { name: 'Dismiss' }))
    await pastTheLeaving()

    expect(screen.queryByText('Remind me each evening?')).not.toBeInTheDocument()
  })
})

describe('on a desktop, with the update card up', () => {
  beforeEach(() => {
    platform.source = null
    platform.format = 'appimage'
    remindersAvailable.mockResolvedValue(false)
    check.mockResolvedValue({
      version: '1.6.2',
      download: vi.fn(),
      install: vi.fn(),
    })
  })

  it('takes the place of the update card while it is up, and gives it back when closed', async () => {
    render(<App />)
    await screen.findByTestId('update-notice')
    writeFailed()

    expect(await screen.findByTestId('save-notice')).toBeInTheDocument()
    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()

    await userEvent.click(within(card()!).getByRole('button', { name: 'Dismiss' }))

    expect(await screen.findByTestId('update-notice')).toBeInTheDocument()
  })
})
