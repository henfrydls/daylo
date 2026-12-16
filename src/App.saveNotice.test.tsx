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
    // What a screen reader hears is the sentence, not the icon: the triangle is decoration,
    // and the colour that sets the card apart says nothing to somebody who cannot see it.
    expect(screen.getByRole('alert', { name: COULD_NOT_SAVE })).toBe(shown)
    expect(shown.querySelectorAll('svg:not([aria-hidden="true"])')).toHaveLength(0)
    expect(within(shown).getByRole('button', { name: 'Export a backup' })).toBeInTheDocument()

    await userEvent.click(within(shown).getByRole('button', { name: 'Dismiss' }))
    expect(card()).not.toBeInTheDocument()
    expect(useSaveNotice.getState().up).toBe(false)
  })

  it('opens the export dialog straight from Export', async () => {
    render(<App />)
    await settle()
    writeFailed()

    await userEvent.click(
      within(await screen.findByTestId('save-notice')).getByRole('button', {
        name: 'Export a backup',
      })
    )

    expect(await screen.findByRole('dialog', { name: /export/i })).toBeInTheDocument()
    expect(screen.queryByTestId('settings')).not.toBeInTheDocument()
  })

  // Export has done the card's job: it goes, so it no longer covers the header or the
  // dialog's own close on a short phone. The same close as the cross, so a later failure
  // brings it back on the same rules.
  it('goes away when Export is pressed, and comes back after another failure', async () => {
    render(<App />)
    await settle()
    writeFailed()

    await userEvent.click(
      within(await screen.findByTestId('save-notice')).getByRole('button', {
        name: 'Export a backup',
      })
    )

    expect(await screen.findByRole('dialog', { name: /export/i })).toBeInTheDocument()
    await waitFor(() => expect(card()).not.toBeInTheDocument())
    expect(useSaveNotice.getState().up).toBe(false)

    writeFailed()
    expect(await screen.findByTestId('save-notice')).toBeInTheDocument()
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

// The card is always at the top of the screen, pinned: it never takes space in the page,
// so nothing moves when it comes or goes, and it is seen over a sheet, a dialog, Settings
// and at any scroll. It is drawn through a portal at the end of the body, outside <main>
// and outside every dialog, so nothing that hides the page from a screen reader while a
// sheet is up hides it. jsdom draws nothing, so where it lands is measured in WebKitGTK
// and Chromium; here it is where it is in the page, and what can be pressed is pressed.
describe('always at the top of the screen', () => {
  beforeEach(() => {
    remindersAvailable.mockResolvedValue(false)
    platform.published = null
  })

  const today = () => day(0)
  /** Outside <main> and outside everything that hides the page or traps the focus. */
  const outOfThePage = (node: HTMLElement) => {
    expect(node.closest('main')).toBeNull()
    expect(node.closest('[aria-hidden="true"]')).toBeNull()
    expect(node.closest('[inert]')).toBeNull()
    expect(node.closest('[aria-modal="true"]')).toBeNull()
    expect(node.closest('[role="dialog"]')).toBeNull()
  }

  it('is drawn outside the page, in a layer of its own at the end of the body', async () => {
    const { container } = render(<App />)
    await settle()
    writeFailed()

    const shown = await screen.findByTestId('save-notice')
    outOfThePage(shown)
    // Not in what App renders into: a portal, a child of the body.
    expect(container.contains(shown)).toBe(false)
    expect(shown.parentElement?.parentElement).toBe(document.body)
    // Read out when it comes: an alert, named by its sentence.
    expect(screen.getByRole('alert', { name: COULD_NOT_SAVE })).toBe(shown)
  })

  it('shows over the day sheet, where Export and the cross can be pressed', async () => {
    render(<App />)
    await settle()
    act(() => useCalendarStore.getState().setSelectedDate(today()))
    expect(await screen.findByTestId('quicklog-modal')).toBeInTheDocument()

    writeFailed()

    const shown = await screen.findByTestId('save-notice')
    outOfThePage(shown)
    // The sheet's dialog is announced as modal, and the alert is not inside it, nor inside
    // anything it hides.
    expect(screen.getByRole('alert', { name: COULD_NOT_SAVE })).toBe(shown)

    await userEvent.click(within(shown).getByRole('button', { name: 'Export a backup' }))
    expect(await screen.findByRole('dialog', { name: /export/i })).toBeInTheDocument()
    // Export opens over the sheet, and the sheet with its ticks is still there under it.
    expect(screen.getByTestId('quicklog-modal')).toBeInTheDocument()
  })

  it('can be closed over the day sheet, and the sheet stays', async () => {
    render(<App />)
    await settle()
    act(() => useCalendarStore.getState().setSelectedDate(today()))
    await screen.findByTestId('quicklog-modal')
    writeFailed()

    await userEvent.click(
      within(await screen.findByTestId('save-notice')).getByRole('button', { name: 'Dismiss' })
    )

    await waitFor(() => expect(card()).not.toBeInTheDocument())
    expect(screen.getByTestId('quicklog-modal')).toBeInTheDocument()
  })

  it('stays where it is when the sheet closes', async () => {
    render(<App />)
    await settle()
    act(() => useCalendarStore.getState().setSelectedDate(today()))
    await screen.findByTestId('quicklog-modal')
    writeFailed()
    const shown = await screen.findByTestId('save-notice')

    act(() => useCalendarStore.getState().setSelectedDate(null))
    await waitFor(() => expect(screen.queryByTestId('quicklog-modal')).not.toBeInTheDocument())

    // The same element, still out of the page: it did not move into the flow.
    expect(card()).toBe(shown)
    outOfThePage(shown)
  })

  it('shows over Settings too', async () => {
    render(<App />)
    await settle()
    await userEvent.click(screen.getAllByTestId('settings-button')[0])
    await screen.findByTestId('settings-surface')

    writeFailed()

    outOfThePage(await screen.findByTestId('save-notice'))
  })
})

// The streak panel closes on a press anywhere outside it. The card is above everything, and
// a press on it is not somebody leaving the panel: it stays.
describe('beside the streak panel', () => {
  beforeEach(() => {
    remindersAvailable.mockResolvedValue(false)
    platform.published = null
    useCalendarStore.setState({
      logs: [
        { id: 'l1', activityId: 'a1', date: day(0), completed: true, createdAt: NOW },
        { id: 'l2', activityId: 'a1', date: day(1), completed: true, createdAt: NOW },
      ],
    })
  })

  /** The desktop's panel: the second chip, in the group shown from 640px up. */
  async function openThePanel() {
    await userEvent.click(screen.getAllByTestId('streak-chip')[1])
    return screen.findByTestId('streak-panel')
  }

  it('leaves the panel open when the card is pressed', async () => {
    render(<App />)
    await settle()
    writeFailed()
    await screen.findByTestId('save-notice')
    await openThePanel()

    await userEvent.click(screen.getByText(COULD_NOT_SAVE))

    expect(screen.getByTestId('streak-panel')).toBeInTheDocument()
  })

  it('leaves the panel open when the card is closed', async () => {
    render(<App />)
    await settle()
    writeFailed()
    await screen.findByTestId('save-notice')
    await openThePanel()

    await userEvent.click(within(card()!).getByRole('button', { name: 'Dismiss' }))

    await waitFor(() => expect(card()).not.toBeInTheDocument())
    expect(screen.getByTestId('streak-panel')).toBeInTheDocument()
  })
})

// Closing the card takes the cross away, and the focus with it. When the focus was in the
// card, or a key closed it, it goes back to where it was before the card took it, if that
// is still on the page and on screen; else to the title of the view, if that is on screen;
// else it stays where it is. Never to something out of view: the card is at the top of the
// screen at any scroll, and the focus going off screen would scroll the page or be lost.
// jsdom lays nothing out, so where things are is told to it.
describe('the focus, when it is closed', () => {
  const where = new Map<Element, 'on' | 'off'>()
  beforeEach(() => {
    remindersAvailable.mockResolvedValue(false)
    platform.published = null
    where.clear()
    // The header is 100px tall; everything is just under it unless told otherwise.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element
    ) {
      const box = (top: number, bottom: number) =>
        ({
          top,
          bottom,
          left: 0,
          right: 100,
          x: 0,
          y: top,
          width: 100,
          height: bottom - top,
        }) as DOMRect
      // Another <header> on the page, before App's: a dialog's, say. Tall enough that,
      // taken for App's, nothing would be in view under it.
      if (this.hasAttribute('data-stray')) return box(0, 900)
      if (this.tagName === 'HEADER') return box(0, 100)
      return where.get(this) === 'off' ? box(-400, -360) : box(200, 240)
    })
  })

  const title = () => screen.getAllByTestId('month-title-button')[0]
  const gear = () => screen.getAllByTestId('settings-button')[0]
  const cross = () => within(card()!).getByRole('button', { name: 'Dismiss' })

  async function cardUp() {
    render(<App />)
    await settle()
    writeFailed()
    await screen.findByTestId('save-notice')
  }

  // Behind a sheet the page is out of reach: the title is in <main>, under the sheet and
  // outside its trap. With nowhere to go back to, the focus goes to the first thing in the
  // sheet in front, and only there.
  it('stays in the sheet in front when where it was is gone', async () => {
    render(<App />)
    await settle()
    act(() => useCalendarStore.getState().setSelectedDate(day(0)))
    const sheet = await screen.findByTestId('quicklog-modal')
    act(() => (document.activeElement as HTMLElement | null)?.blur())
    writeFailed()
    await screen.findByTestId('save-notice')
    act(() => cross().focus())

    await userEvent.keyboard('{Enter}')

    await waitFor(() => expect(card()).not.toBeInTheDocument())
    expect(sheet.contains(document.activeElement)).toBe(true)
  })

  it('does not go back behind the sheet in front, even to where it was', async () => {
    render(<App />)
    await settle()
    act(() => useCalendarStore.getState().setSelectedDate(day(0)))
    const sheet = await screen.findByTestId('quicklog-modal')
    writeFailed()
    await screen.findByTestId('save-notice')
    // The last place the focus was is the gear, behind the sheet and on screen: the sheet
    // opened before the card did and nothing in it has had the focus since.
    act(() => gear().dispatchEvent(new FocusEvent('focusin', { bubbles: true })))
    act(() => cross().focus())

    await userEvent.keyboard('{Enter}')

    await waitFor(() => expect(card()).not.toBeInTheDocument())
    expect(sheet.contains(document.activeElement)).toBe(true)
  })

  it("reads the height of App's header, not of the first <header> on the page", async () => {
    const stray = document.createElement('header')
    stray.setAttribute('data-stray', '')
    document.body.prepend(stray)
    try {
      await cardUp()
      act(() => cross().focus())

      await userEvent.keyboard('{Enter}')

      await waitFor(() => expect(card()).not.toBeInTheDocument())
      expect(document.activeElement).toBe(title())
    } finally {
      stray.remove()
    }
  })

  // Export takes the card away with it, and the focus goes where it would from the cross,
  // so that Export's own dialog gives it back there when it closes.
  it('goes back to where it was when Export closed the card and its dialog is closed', async () => {
    await cardUp()
    act(() => gear().focus())
    act(() => within(card()!).getByRole('button', { name: 'Export a backup' }).focus())

    await userEvent.keyboard('{Enter}')
    const dialog = await screen.findByRole('dialog', { name: /export/i })
    expect(card()).not.toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /export/i })).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(gear()))
  })

  it('goes back to where it was before the card took it', async () => {
    await cardUp()
    act(() => gear().focus())
    act(() => cross().focus())

    await userEvent.keyboard('{Enter}')

    await waitFor(() => expect(card()).not.toBeInTheDocument())
    expect(document.activeElement).toBe(gear())
  })

  it('goes to the title of the view when where it was is out of view', async () => {
    await cardUp()
    act(() => gear().focus())
    where.set(gear(), 'off')
    act(() => cross().focus())

    await userEvent.keyboard('{Enter}')

    await waitFor(() => expect(card()).not.toBeInTheDocument())
    expect(document.activeElement).toBe(title())
  })

  it('goes to the title of the view when nothing had it before', async () => {
    await cardUp()
    act(() => cross().focus())

    await userEvent.keyboard('{Enter}')

    await waitFor(() => expect(card()).not.toBeInTheDocument())
    expect(document.activeElement).toBe(title())
  })

  it('stays where it is when neither is on screen', async () => {
    await cardUp()
    where.set(title(), 'off')
    act(() => cross().focus())

    await userEvent.keyboard('{Enter}')

    await waitFor(() => expect(card()).not.toBeInTheDocument())
    expect(document.activeElement).toBe(document.body)
  })

  it('is not moved when a pointer closes it without it ever having the focus', async () => {
    await cardUp()
    act(() => gear().focus())
    // A press that does not focus the button, as on a Mac: the focus never left the gear.
    // Then the focus is somewhere else on purpose before the card goes.
    act(() => title().focus())
    act(() => cross().dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })))

    await waitFor(() => expect(card()).not.toBeInTheDocument())
    expect(document.activeElement).toBe(title())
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

  // Closing a notice does not bring up another one behind it in the same session: the offer
  // that waited behind the save card stays down until the next launch. Settings still has
  // it. Absence is read only after the card is gone and the leaving is over, so it is not
  // read in the same tick as the click, before anything could have come back.
  it('takes the place of the update card while it is up, and does not give it back in that session', async () => {
    render(<App />)
    await screen.findByTestId('update-notice')
    writeFailed()

    expect(await screen.findByTestId('save-notice')).toBeInTheDocument()
    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()

    await userEvent.click(within(card()!).getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(card()).not.toBeInTheDocument())
    await pastTheLeaving()

    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()
  })

  // A copy the updater will not replace (here a .deb) is offered the downloads page instead.
  // That is an offer too, and waits behind the save card like "Update" does, and does not
  // come back once it is closed.
  it('keeps the offer of the downloads page behind it, and does not give it back in that session', async () => {
    platform.format = 'deb'
    render(<App />)
    expect(await screen.findByTestId('update-notice')).toHaveTextContent(
      'Get it from the downloads page'
    )
    writeFailed()

    expect(await screen.findByTestId('save-notice')).toBeInTheDocument()
    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()

    await userEvent.click(within(card()!).getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(card()).not.toBeInTheDocument())
    await pastTheLeaving()

    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()
  })

  // The other way the card goes: a write that went through takes it down by itself. That
  // is a notice closing too, and the offer stays down the same way.
  it('does not give the offer back when the card goes by itself either', async () => {
    render(<App />)
    await screen.findByTestId('update-notice')
    writeFailed()
    expect(await screen.findByTestId('save-notice')).toBeInTheDocument()

    act(() => useSaveNotice.getState().close())
    await waitFor(() => expect(card()).not.toBeInTheDocument())
    await pastTheLeaving()

    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()
  })

  // What stays down is the card's offer, not the update: Update in Settings still takes it,
  // and the card comes up to say how it goes, because that is narrating, not offering.
  it('still lets the update be taken from Settings once the card is closed', async () => {
    check.mockResolvedValue({
      version: '1.6.2',
      download: (onEvent: (e: unknown) => void) => {
        onEvent({ event: 'Started', data: { contentLength: null } })
        return new Promise<void>(() => {})
      },
      install: vi.fn(),
    })
    render(<App />)
    await screen.findByTestId('update-notice')
    writeFailed()
    await userEvent.click(
      within(await screen.findByTestId('save-notice')).getByRole('button', { name: 'Dismiss' })
    )
    await waitFor(() => expect(card()).not.toBeInTheDocument())
    await pastTheLeaving()
    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument()

    await userEvent.click(screen.getAllByTestId('settings-button')[0])
    await userEvent.click(await screen.findByTestId('settings-update'))

    await waitFor(() =>
      expect(screen.getByTestId('update-notice')).toHaveTextContent('Downloading…')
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
