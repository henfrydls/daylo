import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { useCalendarStore } from './store'
import { useOpenDialogs } from './hooks'
import { useSaveNotice } from './store/saveNotice'

/**
 * A version in silence that carries the last version's news (changelog.d/NEWS-OF): 1.6.7,
 * quiet, carrying what 1.6.6 brought. Somebody who jumps from 1.6.5 is told about 1.6.6,
 * and says so; somebody coming from 1.6.6 is told nothing. The platform is mocked as in
 * App.whatsNew.test.tsx, which holds the rules every version's news follow.
 */

const SIX_NOTE = 'You can now start the week on Monday.'
const SEVEN_NOTE = 'The daily reminder rings every day.'
vi.mock('./lib/whatsNew', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/whatsNew')>()),
  THIS_VERSION: '1.6.7',
  RELEASE_NOTE: 'The daily reminder rings every day.',
  RELEASE_IS_QUIET: true,
  NEWS: { version: '1.6.6', note: 'You can now start the week on Monday.' },
  NEWS_VERSION: '1.6.6',
}))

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
    lastVersionRan: '1.6.5',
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

// The header mounts it twice, one for a phone and one for wider screens; jsdom applies no
// media queries, so the first is as good as the other.
const pill = () => screen.queryAllByTestId('whats-new-pill')[0] ?? null
const sheet = () => screen.queryByTestId('whats-new-sheet')

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
}

const SETTINGS = '[data-testid="settings-button"], [data-testid="more-options"] > button'

async function openSettings() {
  await userEvent.click(document.querySelector<HTMLElement>(SETTINGS)!)
  return screen.findByTestId('settings-whats-new')
}

describe('from 1.6.5 to a 1.6.7 in silence that carries 1.6.6', () => {
  it("tells what 1.6.6 brought, and says it is 1.6.6's", async () => {
    render(<App />)
    await settle()
    expect(pill()).toHaveAccessibleName("See what's new in Daylo 1.6.6")
    expect(useCalendarStore.getState().news).toEqual({
      version: '1.6.6',
      visits: 0,
      done: false,
      seen: [],
    })
    expect(useCalendarStore.getState().lastVersionRan).toBe('1.6.7')

    await userEvent.click(pill()!)
    const opened = await screen.findByRole('dialog', { name: "What's new in 1.6.6" })
    // 1.6.6 draws its week: its scene, not 1.6.7's sentence.
    expect(within(opened).queryByTestId('whats-new-scene')).toBeInTheDocument()
    expect(opened).not.toHaveTextContent(SEVEN_NOTE)

    await userEvent.click(within(opened).getByRole('link', { name: 'All changes' }))
    await waitFor(() =>
      expect(invoked).toHaveBeenCalledWith('plugin:opener|open_url', {
        url: 'https://github.com/henfrydls/daylo/blob/main/CHANGELOG.md#166',
      })
    )
  })

  it('does not tell them again once pressed, not even in the next launch', async () => {
    const { unmount } = render(<App />)
    await settle()
    await userEvent.click(pill()!)
    await userEvent.click(await screen.findByRole('button', { name: 'Got it' }))
    await waitFor(() => expect(sheet()).not.toBeInTheDocument())

    unmount()
    useCalendarStore.setState({ _visit: 0, _newsCountedIn: null })
    render(<App />)
    await settle()
    expect(pill()).not.toBeInTheDocument()
    expect(useCalendarStore.getState().news).toMatchObject({ version: '1.6.6', done: true })
  })

  it('marks the week start New in Settings, which is what 1.6.6 made new', async () => {
    render(<App />)
    await settle()
    await openSettings()
    expect(document.getElementById('week-start-new')).toBeInTheDocument()
  })

  it('tells them to a copy from before versions were written down, as a version with news does', async () => {
    useCalendarStore.setState({ lastVersionRan: null })
    render(<App />)
    await settle()
    expect(pill()).toHaveAccessibleName("See what's new in Daylo 1.6.6")
  })

  it('tells nothing to a new installation', async () => {
    useCalendarStore.setState({ _checkinStart: 'new', lastVersionRan: null })
    render(<App />)
    await settle()
    expect(pill()).not.toBeInTheDocument()
    expect(useCalendarStore.getState().news).toBeNull()
  })
})

describe('from 1.6.6 to a 1.6.7 in silence', () => {
  it('tells nothing, and writes 1.6.7 down', async () => {
    useCalendarStore.setState({ lastVersionRan: '1.6.6' })
    render(<App />)
    await settle()
    expect(pill()).not.toBeInTheDocument()
    expect(useCalendarStore.getState().news).toBeNull()
    expect(useCalendarStore.getState().lastVersionRan).toBe('1.6.7')
  })

  it('closes a pill 1.6.6 left in the header: it was told there', async () => {
    useCalendarStore.setState({
      lastVersionRan: '1.6.6',
      news: { version: '1.6.6', visits: 1, done: false, seen: [] },
    })
    render(<App />)
    await settle()
    expect(pill()).not.toBeInTheDocument()
    expect(useCalendarStore.getState().news).toMatchObject({ version: '1.6.6', done: true })
  })

  it('does not tell them to somebody who saw them in 1.6.6', async () => {
    useCalendarStore.setState({
      lastVersionRan: '1.6.6',
      news: { version: '1.6.6', visits: 1, done: true, seen: ['week-start'] },
    })
    render(<App />)
    await settle()
    expect(pill()).not.toBeInTheDocument()
    expect(useCalendarStore.getState().news).toEqual({
      version: '1.6.6',
      visits: 1,
      done: true,
      seen: ['week-start'],
    })
  })
})

describe("Settings' What's new row, in a version in silence", () => {
  // The row is this version's, as in every version: what it brings, in one line, and its
  // own sheet. The pill is the one that carries 1.6.6.
  it("is 1.6.7's, and opens 1.6.7's sheet with its sentence and its changes", async () => {
    useCalendarStore.setState({ lastVersionRan: '1.6.6' })
    render(<App />)
    await settle()
    const row = await openSettings()
    expect(row).toHaveTextContent("What's new in 1.6.7")
    expect(row).toHaveTextContent(SEVEN_NOTE)

    await userEvent.click(row)
    const opened = await screen.findByRole('dialog', { name: "What's new in 1.6.7" })
    expect(within(opened).getByTestId('whats-new-note')).toHaveTextContent(SEVEN_NOTE)
    expect(opened).not.toHaveTextContent(SIX_NOTE)
    await userEvent.click(within(opened).getByRole('link', { name: 'All changes' }))
    await waitFor(() =>
      expect(invoked).toHaveBeenCalledWith('plugin:opener|open_url', {
        url: 'https://github.com/henfrydls/daylo/blob/main/CHANGELOG.md#167',
      })
    )
  })

  it("leaves 1.6.6's pill where it was when opened from 1.6.5", async () => {
    render(<App />)
    await settle()
    expect(pill()).toBeInTheDocument()
    const row = await openSettings()
    await userEvent.click(row)
    await screen.findByRole('dialog', { name: "What's new in 1.6.7" })
    expect(useCalendarStore.getState().news).toMatchObject({ version: '1.6.6', done: false })
  })
})
