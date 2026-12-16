import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import {
  act,
  configure,
  fireEvent,
  getConfig,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { useCalendarStore } from './store'
import { useOpenDialogs } from './hooks'
import { formatDate } from './lib/dates'

/**
 * What sits on top of today's sheet when the reminder is tapped (#277), and when the
 * invitation with stars may put itself. Mocked at the platform's door as in
 * App.updateSheet.test.tsx, so everything above it decides for real.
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

const anActivity = { id: 'a1', name: 'Read', color: '#10B981', createdAt: NOW, updatedAt: NOW }

beforeEach(() => {
  invoked.mockReset()
  check.mockReset().mockResolvedValue(null)
  platform.source = 'apk'
  platform.format = null
  // Nothing newer: the update sheet stays out of these.
  platform.published = null
  platform.held = null
  remindersAvailable.mockReset().mockResolvedValue(true)
  checkinFields.mockReset().mockResolvedValue({ version: '1.6.1', os: 'android', source: 'apk' })
  useOpenDialogs.setState({ open: 0 })
  useCalendarStore.setState({
    // This version has run here before: the card that says what changed (#194) is
    // App.whatsNew.test.tsx's, and would hold back what these tests are about.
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
  })
})

afterEach(() => {
  vi.restoreAllMocks()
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

const menuButton = () => screen.getAllByRole('button', { name: /^More options/ })[0]

/** The reminder tapped while Daylo is in memory, as useReminderOpensToday hears it. */
const tapTheReminder = () => act(() => useCalendarStore.getState().askToOpenToday())
const daySheet = () => screen.queryByTestId('quicklog-modal')
const question = () => screen.queryByTestId('feedback-rating')
const exportDialog = () => screen.queryByRole('dialog', { name: /export your data/i })
const importDialog = () => screen.queryByRole('dialog', { name: /import/i })

async function openSettings() {
  await userEvent.click(menuButton())
  await userEvent.click(screen.getByRole('menuitem', { name: 'Settings' }))
  return screen.findByTestId('settings')
}

/** Export or Import open on their own, with Settings closed under them. */
async function openFromSettings(which: 'settings-export' | 'settings-import') {
  await openSettings()
  await userEvent.click(screen.getByTestId(which))
  // The dialog is loaded on demand: there before Settings goes, as it would be by hand.
  await screen.findByRole('dialog', {
    name: which === 'settings-import' ? /import/i : /export your data/i,
  })
  // The way back from Settings is under the dialog: pressed directly, as nobody could,
  // to leave the dialog alone on the screen.
  fireEvent.click(screen.getByTestId('settings-close'))
  await pastTheLeaving()
  expect(screen.queryByTestId('settings')).not.toBeInTheDocument()
}

describe('a tap on the reminder with Export or Import open (#277)', BUDGET, () => {
  it("closes Export and opens today's sheet", async () => {
    render(<App />)
    await settle()
    await openFromSettings('settings-export')
    expect(exportDialog()).toBeInTheDocument()

    await tapTheReminder()
    await pastTheLeaving()

    expect(exportDialog()).not.toBeInTheDocument()
    expect(daySheet()).toBeInTheDocument()
    expect(useCalendarStore.getState().selectedDate).toBe(day(0))
  })

  it("closes Import and opens today's sheet", async () => {
    render(<App />)
    await settle()
    await openFromSettings('settings-import')
    expect(importDialog()).toBeInTheDocument()

    await tapTheReminder()
    await pastTheLeaving()

    expect(importDialog()).not.toBeInTheDocument()
    expect(daySheet()).toBeInTheDocument()
  })

  // The replace confirmation follows its own flag, not Import's. Closed from outside
  // without a full close, it stayed open behind today's sheet, and "Replace All" replaced
  // everything from an Import nobody could see.
  it('closes Import completely: the confirmation goes, and Import opens again empty', async () => {
    render(<App />)
    await settle()
    await openFromSettings('settings-import')
    const backup = new File(
      [
        JSON.stringify({
          version: '1.0',
          exportedAt: NOW,
          activities: [
            { id: 'b1', name: 'Walk', color: '#3B82F6', createdAt: NOW, updatedAt: NOW },
          ],
          logs: [],
        }),
      ],
      'daylo-backup.json',
      { type: 'application/json' }
    )
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [backup] },
    })
    await waitFor(() => expect(screen.getByRole('button', { name: /Import Data/ })).toBeEnabled())
    await userEvent.click(screen.getByRole('radio', { name: /Replace all/ }))
    await userEvent.click(screen.getByRole('button', { name: /Import Data/ }))
    expect(await screen.findByText('Replace All Data?')).toBeInTheDocument()

    await tapTheReminder()
    await pastTheLeaving()
    expect(screen.queryByText('Replace All Data?')).not.toBeInTheDocument()
    expect(daySheet()).toBeInTheDocument()

    await act(async () => useCalendarStore.setState({ selectedDate: null }))
    await pastTheLeaving()
    expect(screen.queryByRole('button', { name: 'Replace All' })).not.toBeInTheDocument()
    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['a1'])

    await openFromSettings('settings-import')
    expect(screen.getByRole('button', { name: /Import Data/ })).toBeDisabled()
    expect(screen.queryByText('Replace All Data?')).not.toBeInTheDocument()
  })

  // Something typed or half decided is kept, on purpose, as before.
  // Import opened from the line under the empty month gives the focus back to that line
  // when it closes. Closed by the tap, that line is behind today's sheet.
  it("leaves the focus in today's sheet when Import was opened from the empty month", async () => {
    useCalendarStore.setState({ activities: [] })
    render(<App />)
    await settle()
    const line = screen.getByTestId('month-empty-import')
    await userEvent.click(line.querySelector('button')!)
    await waitFor(() => expect(importDialog()).toBeInTheDocument())

    await tapTheReminder()
    await pastTheLeaving()

    expect(daySheet()).toBeInTheDocument()
    expect(daySheet()!.contains(document.activeElement)).toBe(true)
  })

  it('leaves the activity form open', async () => {
    render(<App />)
    await settle()
    await userEvent.click(screen.getAllByRole('button', { name: /add/i })[0])
    const form = await screen.findByRole('dialog', { name: /new activity|add activity/i })

    await tapTheReminder()
    await pastTheLeaving()

    expect(form).toBeInTheDocument()
  })
})

describe('the invitation with stars, with something open', BUDGET, () => {
  it('does not put itself over Settings, and comes once it is closed', async () => {
    render(<App />)
    await settle()
    await openSettings()

    await act(async () => owedTheQuestion())
    // Long enough for the lazy dialog to load: without it, "not there" proves nothing.
    await pastTheLeaving()
    expect(question()).not.toBeInTheDocument()

    await userEvent.click(screen.getByTestId('settings-close'))
    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()
  })

  it('does not put itself over Import', async () => {
    render(<App />)
    await settle()
    await openFromSettings('settings-import')

    await act(async () => owedTheQuestion())
    // Long enough for the lazy dialog to load: without it, "not there" proves nothing.
    await pastTheLeaving()

    expect(question()).not.toBeInTheDocument()
  })

  it('does not put itself over Export', async () => {
    render(<App />)
    await settle()
    await openFromSettings('settings-export')

    await act(async () => owedTheQuestion())
    // Long enough for the lazy dialog to load: without it, "not there" proves nothing.
    await pastTheLeaving()

    expect(question()).not.toBeInTheDocument()
  })

  it('does not put itself over the activities sheet', async () => {
    render(<App />)
    await settle()
    await userEvent.click(screen.getByTestId('fab-button'))

    await act(async () => owedTheQuestion())
    // Long enough for the lazy dialog to load: without it, "not there" proves nothing.
    await pastTheLeaving()

    expect(question()).not.toBeInTheDocument()
  })

  it('does not put itself over the activity form', async () => {
    render(<App />)
    await settle()
    await userEvent.click(screen.getAllByRole('button', { name: /add/i })[0])
    await screen.findByRole('dialog', { name: /new activity|add activity/i })

    await act(async () => owedTheQuestion())
    // Long enough for the lazy dialog to load: without it, "not there" proves nothing.
    await pastTheLeaving()

    expect(question()).not.toBeInTheDocument()
  })

  it('does not put itself over the day sheet', async () => {
    useCalendarStore.setState({ selectedDate: day(0) })
    render(<App />)
    await settle()

    await act(async () => owedTheQuestion())
    // Long enough for the lazy dialog to load: without it, "not there" proves nothing.
    await pastTheLeaving()

    expect(question()).not.toBeInTheDocument()
  })

  // Seen on a Mac with 1.6.1: hidden by a day sheet, and back when the sheet closed.
  it('does not come back in the session once something has hidden it', async () => {
    owedTheQuestion()
    render(<App />)
    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()

    await tapTheReminder()
    await pastTheLeaving()
    expect(question()).not.toBeInTheDocument()
    expect(daySheet()).toBeInTheDocument()

    await act(async () => useCalendarStore.setState({ selectedDate: null }))
    await pastTheLeaving()

    expect(question()).not.toBeInTheDocument()
  })

  it('still opens over Settings when somebody asks for it there', async () => {
    render(<App />)
    await settle()
    await openSettings()
    await userEvent.click(await screen.findByTestId('settings-feedback'))

    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()
  })

  it('stays open once it is up, until it is answered or closed', async () => {
    owedTheQuestion()
    render(<App />)
    const shown = await screen.findByTestId('feedback-rating')
    await pastTheLeaving()

    expect(shown).toBeInTheDocument()
    await waitFor(() => expect(question()).toBeInTheDocument())
  })
})
