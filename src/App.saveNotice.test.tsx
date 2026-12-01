import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { useCalendarStore } from './store'
import { useOpenDialogs } from './hooks'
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

  // A copy the updater will not replace (here a .deb) is offered the downloads page instead.
  // That is an offer too, and waits behind the save card like "Update" does.
  it('keeps the offer of the downloads page behind it, and gives it back when closed', async () => {
    platform.format = 'deb'
    render(<App />)
    expect(await screen.findByTestId('update-notice')).toHaveTextContent(
      'Get it from the downloads page'
    )
    writeFailed()

    expect(await screen.findByTestId('save-notice')).toBeInTheDocument()
    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()

    await userEvent.click(within(card()!).getByRole('button', { name: 'Dismiss' }))

    expect(await screen.findByTestId('update-notice')).toHaveTextContent(
      'Get it from the downloads page'
    )
  })

  // Only the offer waits behind it. Once an update is being taken the card is narrating
  // something that is happening, and "Daylo will close and open again" hidden behind it
  // would be the app restarting without a word, losing what Export was there to save.
  it('stands beside the update card while the update downloads, installs and asks to restart', async () => {
    let downloaded = () => {}
    let installed = () => {}
    check.mockResolvedValue({
      version: '1.6.2',
      download: (onEvent: (e: unknown) => void) => {
        onEvent({ event: 'Started', data: { contentLength: null } })
        return new Promise<void>((resolve) => (downloaded = resolve))
      },
      install: () => new Promise<void>((resolve) => (installed = resolve)),
    })
    render(<App />)
    await screen.findByTestId('update-notice')
    writeFailed()
    expect(await screen.findByTestId('save-notice')).toBeInTheDocument()
    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()

    // The card's Update is behind the save card, so it is taken from Settings, which
    // closes to show the progress.
    await userEvent.click(screen.getAllByTestId('settings-button')[0])
    await userEvent.click(await screen.findByTestId('settings-update'))

    // The card is already there when each step begins, so finding it says nothing about
    // its words. They are waited for: Restart comes only after the relaunch has been tried
    // and refused, and that goes through an import that can take longer than a few ticks.
    const both = async (text: string) => {
      await waitFor(() => expect(screen.getByTestId('update-notice')).toHaveTextContent(text))
      expect(screen.getByTestId('save-notice')).toBeInTheDocument()
    }
    await both('Downloading…')

    await act(async () => downloaded())
    await both('Installing. Daylo will close and open again.')

    await act(async () => installed())
    await settle()
    await both('Done. Restart Daylo to finish.')
  })
})
