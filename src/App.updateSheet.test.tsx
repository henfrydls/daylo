import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { useCalendarStore } from './store'
import { useOpenDialogs } from './hooks'
import { UPDATE_SHEET_ARMS_AFTER } from './components/updates/UpdateSheet'
import { formatDate } from './lib/dates'

/**
 * The sheet that tells the loose APK a newer version is out, and the two things that keep
 * the offer once it is closed: the dot on the three dots and the first entry of the menu.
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

describe('on the loose APK, with a newer version out', () => {
  it('comes up as a sheet, and the card above the calendar is gone', async () => {
    render(<App />)

    const dialog = await screen.findByRole('dialog', { name: 'Daylo 1.6.2 is out' })
    expect(dialog).toHaveAccessibleDescription('Your habits and your days stay as they are.')
    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()
    // Marked by the sheet's useEffect, which React runs in a task of its own after the
    // commit that put the dialog in the page. findByRole returns on that commit, so when
    // React's scheduler yields between the two (a render longer than its 5 ms frame), the
    // test used to read the store first and find null, about one run in ten. Nothing in
    // the app reads it in that gap: in WebKitGTK the version was on disk 70 ms after the
    // sheet entered the page, and the next launch did not show it again.
    await waitFor(() => expect(useCalendarStore.getState().updateNoticeSeenFor).toBe('1.6.2'))
  })

  it('opens that version file on Download, and closes', async () => {
    render(<App />)
    await sheetUp()

    await userEvent.click(screen.getByRole('button', { name: 'Download' }))

    await waitFor(() => expect(opened()).toEqual([{ url: APK_URL }]))
    await waitFor(() => expect(sheet()).not.toBeInTheDocument())
  })

  it('closes on Later and leaves the offer on the three dots', async () => {
    render(<App />)
    await sheetUp()

    await userEvent.click(screen.getByRole('button', { name: 'Later' }))
    await waitFor(() => expect(sheet()).not.toBeInTheDocument())

    expect(menuButton()).toHaveAccessibleName('More options, update available')
    expect(within(menuButton()).getByTestId('update-dot')).toBeInTheDocument()
    expect(opened()).toEqual([])
  })

  it('closes on Escape, and the focus goes to the three dots', async () => {
    render(<App />)
    await sheetUp()
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Later' }))
    )

    await userEvent.keyboard('{Escape}')

    await waitFor(() => expect(sheet()).not.toBeInTheDocument())
    expect(screen.getAllByRole('button', { name: /^More options/ })).toContain(
      document.activeElement
    )
  })

  // While it is up as well, though nobody can reach the menu under it: the dot says the
  // same thing from the moment the version is known, not only once the sheet has gone.
  it('carries the dot on the three dots from the moment the version is known', async () => {
    render(<App />)
    await sheetUp()

    for (const button of screen.getAllByRole('button', {
      name: 'More options, update available',
      hidden: true,
    })) {
      expect(within(button).getByTestId('update-dot')).toBeInTheDocument()
    }
  })

  it('puts "Update to" first in the menu, with a line under it, doing what Download does', async () => {
    render(<App />)
    await sheetUp()
    await userEvent.click(screen.getByRole('button', { name: 'Later' }))
    await waitFor(() => expect(sheet()).not.toBeInTheDocument())

    await userEvent.click(menuButton())
    const menu = screen.getByRole('menu')
    const items = within(menu).getAllByRole('menuitem')
    expect(items[0]).toHaveAccessibleName('Update to 1.6.2')
    expect(within(items[0]).getByTestId('update-dot')).toBeInTheDocument()
    expect(items[0].nextElementSibling).toHaveAttribute('role', 'separator')
    expect(items.map((item) => item.textContent)).toEqual([
      'Update to 1.6.2',
      'Daily reminder',
      'Settings',
    ])

    await userEvent.click(items[0])

    await waitFor(() => expect(opened()).toEqual([{ url: APK_URL }]))
  })

  // Once per version: the memory the card had, not a new one.
  it('does not come up again for a version already shown, and the offer stays', async () => {
    useCalendarStore.setState({ updateNoticeSeenFor: '1.6.2' })
    render(<App />)
    await settle()

    expect(sheet()).not.toBeInTheDocument()
    expect(menuButton()).toHaveAccessibleName('More options, update available')
    await userEvent.click(menuButton())
    expect(screen.getByRole('menuitem', { name: 'Update to 1.6.2' })).toBeInTheDocument()
  })

  it('comes up once more for a newer version than the one shown', async () => {
    useCalendarStore.setState({ updateNoticeSeenFor: '1.6.1' })
    render(<App />)

    expect(await screen.findByRole('dialog', { name: 'Daylo 1.6.2 is out' })).toBeInTheDocument()
  })

  it('says nothing anywhere with the check turned off', async () => {
    useCalendarStore.setState({ updatesEnabled: false })
    render(<App />)
    await settle()

    expect(sheet()).not.toBeInTheDocument()
    expect(menuButton()).toHaveAccessibleName('More options')
    expect(screen.queryAllByTestId('update-dot')).toEqual([])
    await userEvent.click(menuButton())
    expect(screen.queryByRole('menuitem', { name: /Update to/ })).not.toBeInTheDocument()
  })

  it('says nothing when there is nothing newer', async () => {
    platform.published = '1.6.1'
    render(<App />)
    await settle()

    expect(sheet()).not.toBeInTheDocument()
    expect(menuButton()).toHaveAccessibleName('More options')
  })
})

/**
 * The rule: it comes up only when nothing else is in front of the person and nothing else
 * is about to be. Not over a sheet or a dialog, not with the question with stars open,
 * leaving or owed, not in a session in which that question was already put, not while the
 * reminder offer is owed with a tick behind it, not over an open menu, and not before the
 * first habit exists. It waits rather than gives up: the version stays unseen until it
 * actually comes up.
 */
describe('when it waits', () => {
  it('waits for the day sheet to close', async () => {
    useCalendarStore.setState({ selectedDate: '2026-11-01' })
    render(<App />)
    await settle()
    expect(sheet()).not.toBeInTheDocument()
    expect(useCalendarStore.getState().updateNoticeSeenFor).toBeNull()

    await act(async () => {
      useCalendarStore.setState({ selectedDate: null })
    })

    expect(await screen.findByTestId('update-sheet')).toBeInTheDocument()
  })

  // Any dialog counted where it is drawn: the activity form, a delete confirmation,
  // Export, Import, the streak sheet, the reminder offer.
  it('waits while any other dialog is open', async () => {
    useOpenDialogs.setState({ open: 1 })
    render(<App />)
    await settle()
    expect(sheet()).not.toBeInTheDocument()

    await act(async () => {
      useOpenDialogs.setState({ open: 0 })
    })

    expect(await screen.findByTestId('update-sheet')).toBeInTheDocument()
  })

  it('waits for the activities panel to close', async () => {
    const answer = holdTheManifest()
    render(<App />)
    await settle()
    await userEvent.click(screen.getByTestId('fab-button'))

    await answer()
    expect(sheet()).not.toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    expect(await screen.findByTestId('update-sheet')).toBeInTheDocument()
  })

  it('waits for Settings to close', async () => {
    const answer = holdTheManifest()
    render(<App />)
    await settle()
    await userEvent.click(menuButton())
    await userEvent.click(screen.getByRole('menuitem', { name: 'Settings' }))
    await screen.findByTestId('settings')

    await answer()
    expect(sheet()).not.toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    expect(await screen.findByTestId('update-sheet')).toBeInTheDocument()
  })

  it('waits for an open menu to close', async () => {
    const answer = holdTheManifest()
    render(<App />)
    await settle()
    await userEvent.click(menuButton())

    await answer()
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(sheet()).not.toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    expect(await screen.findByTestId('update-sheet')).toBeInTheDocument()
  })

  // The question with stars is the other thing that interrupts. Never both on screen, and
  // never one straight after the other: in a session where the question was put, the
  // version waits for the next time Daylo is opened. The dot and the entry are there all
  // the same.
  it('does not come up beside the question with stars, nor after it in that session', async () => {
    useCalendarStore.setState({ _feedbackAsked: true })
    render(<App />)

    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()
    await settle()
    expect(sheet()).not.toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument())
    await pastTheLeaving()

    expect(sheet()).not.toBeInTheDocument()
    expect(menuButton()).toHaveAccessibleName('More options, update available')
    expect(useCalendarStore.getState().updateNoticeSeenFor).toBeNull()
  })

  // Both owed, both waiting for the day sheet: when it closes they would be free in the
  // same render, before the question has been marked as put.
  it('does not come up with the question with stars when both were waiting', async () => {
    owedTheQuestion()
    useCalendarStore.setState({ selectedDate: '2026-11-01' })
    render(<App />)
    await settle()
    expect(sheet()).not.toBeInTheDocument()

    await act(async () => {
      useCalendarStore.setState({ selectedDate: null })
    })

    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()
    await settle()
    expect(sheet()).not.toBeInTheDocument()
  })

  // Owed after a tick, which is the moment the reminder offer is for: that one goes, and
  // this one waits for another launch rather than queue behind it.
  it('does not come up with the reminder offer when both were waiting', async () => {
    owedTheReminderOffer()
    useCalendarStore.setState({ selectedDate: '2026-11-01' })
    render(<App />)
    await settle()
    expect(sheet()).not.toBeInTheDocument()

    await act(async () => {
      useCalendarStore.setState({ selectedDate: null })
    })

    expect(await screen.findByText('Remind me each evening?')).toBeInTheDocument()
    await settle()
    expect(sheet()).not.toBeInTheDocument()
  })

  it('does not come up straight after the reminder offer is answered', async () => {
    owedTheReminderOffer()
    render(<App />)
    expect(await screen.findByText('Remind me each evening?')).toBeInTheDocument()

    await userEvent.click(screen.getByText('Not now'))
    await pastTheLeaving()

    expect(screen.queryByText('Remind me each evening?')).not.toBeInTheDocument()
    expect(sheet()).not.toBeInTheDocument()
    expect(menuButton()).toHaveAccessibleName('More options, update available')
  })

  // The first day has its own door in the calendar, and a sheet over it on the first
  // launch would be the first thing Daylo ever says. The dot keeps it for later.
  it('does not come up before the first habit exists', async () => {
    useCalendarStore.setState({ activities: [] })
    render(<App />)
    await settle()

    expect(sheet()).not.toBeInTheDocument()
    expect(menuButton()).toHaveAccessibleName('More options, update available')
  })

  it('keeps the question with stars from opening over it', async () => {
    render(<App />)
    await sheetUp()

    await act(async () => {
      useCalendarStore.setState({ _feedbackAsked: true })
    })
    await settle()

    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()
  })
})

describe('on a desktop, nothing changes', () => {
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

  it('keeps the card above the calendar, and no sheet', async () => {
    render(<App />)

    const card = await screen.findByTestId('update-notice')
    expect(card).toHaveTextContent('Daylo 1.6.2 is out.')
    expect(within(card).getByTestId('update-notice-action')).toHaveTextContent('Update')
    await settle()
    expect(sheet()).not.toBeInTheDocument()
  })

  // The sheet's rule is the APK's alone. A desktop with a newer version found must not be
  // holding a sheet that is never drawn, which would keep the question with stars waiting
  // for ever. The card itself is a notice, and has the session when it comes up (#326):
  // here it was shown on an earlier launch, so only the dot says the version.
  it('leaves the question with stars free with a version found and no card', async () => {
    checkinFields.mockResolvedValue({ version: '1.6.1', os: 'linux', source: 'appimage' })
    useCalendarStore.setState({ updateNoticeSeenFor: '1.6.2' })
    render(<App />)
    await settle()
    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()
    expect(screen.getAllByTestId('settings-button')[0]).toHaveAccessibleName(
      'Settings, update available'
    )

    await act(async () => {
      useCalendarStore.setState({ _feedbackAsked: true })
    })

    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()
  })

  // The card is a notice, and one nobody closes keeps every session it is up in (#326):
  // the question owed beside it waits, after the card too, and comes in the next session.
  it('keeps the question with stars away while the card is up, and after it, until the next session', async () => {
    checkinFields.mockResolvedValue({ version: '1.6.1', os: 'linux', source: 'appimage' })
    render(<App />)
    expect(await screen.findByTestId('update-notice')).toBeInTheDocument()

    await act(async () => {
      useCalendarStore.setState({ _feedbackAsked: true })
    })
    await pastTheLeaving()
    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()

    await userEvent.click(screen.getByTestId('update-notice-later'))
    await pastTheLeaving()
    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()

    // Back after more than half an hour away: a new session.
    const visibility = (state: 'visible' | 'hidden') =>
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
    visibility('hidden')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 31 * 60 * 1000)
    visibility('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()
  })

  it('moves the offer to the dot on the gear once the card is closed', async () => {
    render(<App />)
    await screen.findByTestId('update-notice')
    expect(screen.getAllByTestId('settings-button')[0]).toHaveAccessibleName('Settings')

    await userEvent.click(screen.getByTestId('update-notice-later'))

    expect(screen.getAllByTestId('settings-button')[0]).toHaveAccessibleName(
      'Settings, update available'
    )
  })

  // With the card still up the hook's `waiting` is null, and Settings used to offer
  // nothing but a sentence. It has the button now, and pressing it takes the update the
  // card is offering.
  it('offers the update in Settings while the card is still up', async () => {
    const download = vi.fn()
    check.mockResolvedValue({ version: '1.6.2', download, install: vi.fn() })
    render(<App />)
    await screen.findByTestId('update-notice')

    await userEvent.click(screen.getAllByTestId('settings-button')[0])
    await screen.findByTestId('settings')

    const update = screen.getByTestId('settings-update')
    expect(update).toHaveAccessibleName('Update to 1.6.2')
    await userEvent.click(update)
    await waitFor(() => expect(download).toHaveBeenCalledOnce())
  })
})

/** What review found on the first version of this change. */
describe('after the first answer', () => {
  // A later check that finds nothing newer takes the sheet out of the page. Its flag must
  // go with it, or the next version's sheet would be up the moment it is found, over the
  // day sheet or anything else.
  it('lets go when the version is gone, so the next one waits its turn', async () => {
    render(<App />)
    await sheetUp()

    platform.published = '1.6.1'
    await anHourLater(2)
    expect(sheet()).not.toBeInTheDocument()

    await act(async () => {
      useCalendarStore.setState({ selectedDate: day(0) })
    })
    platform.published = '1.6.3'
    await anHourLater(4)

    // Found, and waiting for the day sheet like any first arrival.
    expect(
      screen.getAllByRole('button', { name: 'More options, update available', hidden: true })
    ).not.toEqual([])
    expect(sheet()).not.toBeInTheDocument()
  })

  // The sheet had the session: a newer version found later in it brings it back, even with
  // the question or the reminder offer owed, since neither may put itself in that session.
  it('comes back for a newer version with the question owed and held back', async () => {
    render(<App />)
    await sheetUp()
    await act(async () => owedTheQuestion())
    await userEvent.click(screen.getByRole('button', { name: 'Later' }))
    await pastTheLeaving()
    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()

    platform.published = '1.6.3'
    await anHourLater(2)

    expect(await screen.findByRole('dialog', { name: 'Daylo 1.6.3 is out' })).toBeInTheDocument()
    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()
  })

  it('comes back for a newer version with the reminder offer owed and held back', async () => {
    remindersAvailable.mockResolvedValue(true)
    render(<App />)
    await sheetUp()
    await act(async () => owedTheReminderOffer())
    await userEvent.click(screen.getByRole('button', { name: 'Later' }))
    await pastTheLeaving()
    expect(screen.queryByText('Remind me each evening?')).not.toBeInTheDocument()

    platform.published = '1.6.3'
    await anHourLater(2)

    expect(await screen.findByRole('dialog', { name: 'Daylo 1.6.3 is out' })).toBeInTheDocument()
    expect(screen.queryByText('Remind me each evening?')).not.toBeInTheDocument()
  })

  it('does not offer what was just downloaded from the menu', async () => {
    const answer = holdTheManifest()
    render(<App />)
    await settle()
    await userEvent.click(menuButton())
    await answer()

    await userEvent.click(screen.getByRole('menuitem', { name: 'Update to 1.6.2' }))
    await waitFor(() => expect(opened()).toEqual([{ url: APK_URL }]))
    await settle()

    expect(sheet()).not.toBeInTheDocument()
    expect(useCalendarStore.getState().updateNoticeSeenFor).toBe('1.6.2')
  })

  // While the sheet waits for Settings to close, Settings has the offer as the dot does,
  // and taking it there counts as the sheet's answer too.
  it('offers the download in Settings while the sheet waits, and not again after it', async () => {
    const answer = holdTheManifest()
    render(<App />)
    await settle()
    await userEvent.click(menuButton())
    await userEvent.click(screen.getByRole('menuitem', { name: 'Settings' }))
    await screen.findByTestId('settings')
    await answer()

    const download = screen.getByTestId('settings-update')
    expect(download).toHaveTextContent('Download')
    await userEvent.click(download)
    await waitFor(() => expect(opened()).toEqual([{ url: APK_URL }]))
    await pastTheLeaving()

    expect(sheet()).not.toBeInTheDocument()
    expect(useCalendarStore.getState().updateNoticeSeenFor).toBe('1.6.2')
  })

  // Owed while the sheet was up: it does not open the moment Later is pressed, nor later
  // in that session. The next session asks it.
  it('does not let the question with stars follow it in the same session', async () => {
    render(<App />)
    await sheetUp()
    await act(async () => {
      useCalendarStore.setState({ _feedbackAsked: true })
    })

    await userEvent.click(screen.getByRole('button', { name: 'Later' }))
    await pastTheLeaving()

    expect(sheet()).not.toBeInTheDocument()
    expect(screen.queryByTestId('feedback-rating')).not.toBeInTheDocument()
  })

  it('still opens the question when somebody asks for it in Settings', async () => {
    render(<App />)
    await sheetUp()
    await userEvent.click(screen.getByRole('button', { name: 'Later' }))
    await pastTheLeaving()

    await userEvent.click(menuButton())
    await userEvent.click(screen.getByRole('menuitem', { name: 'Settings' }))
    await userEvent.click(await screen.findByTestId('settings-feedback'))

    expect(await screen.findByTestId('feedback-rating')).toBeInTheDocument()
  })
})
