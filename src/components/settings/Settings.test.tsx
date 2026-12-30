import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Settings } from './Settings'
import { useCalendarStore } from '../../store'
import type { UpdateStatus } from '../../hooks/useUpdates'
import { tabbable } from '../../lib/tabbable'

vi.mock('../../lib/checkin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/checkin')>()),
  turnOnCheckin: vi.fn().mockResolvedValue(undefined),
  turnOffCheckin: vi.fn().mockResolvedValue('sent'),
}))

/** Whether this is running inside the application or in a browser, per test. */
const inTheApp = vi.hoisted(() => ({ yes: false }))

vi.mock('@tauri-apps/api/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tauri-apps/api/core')>()),
  isTauri: () => inTheApp.yes,
  invoke: vi.fn().mockResolvedValue(undefined),
}))

const enableReminder = vi.hoisted(() => vi.fn())
const disableReminder = vi.hoisted(() => vi.fn())
const exactAlarms = vi.hoisted(() => vi.fn())
const askForExactAlarms = vi.hoisted(() => vi.fn())
const notificationPermission = vi.hoisted(() => vi.fn())
const openNotificationSettings = vi.hoisted(() => vi.fn())
const remindersAvailable = vi.hoisted(() => vi.fn())

vi.mock('../../lib/reminders', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/reminders')>()),
  enableReminder,
  disableReminder,
  exactAlarms,
  askForExactAlarms,
  notificationPermission,
  openNotificationSettings,
  remindersAvailable,
}))

const check = vi.fn()
const install = vi.fn()

/** The heading of the section a row is in, which is the only thing that says where it is. */
const sectionOf = (node: HTMLElement) =>
  node.closest('section')?.querySelector('h3')?.textContent ?? ''

function show({
  status = { kind: 'idle' } as UpdateStatus,
  supported = true,
  hasReminders = false,
  canCheckIn = true,
} = {}) {
  return render(
    <Settings
      isOpen
      onClose={vi.fn()}
      onExport={vi.fn()}
      onImport={vi.fn()}
      onFeedback={vi.fn()}
      hasReminders={hasReminders}
      canCheckIn={canCheckIn}
      version="1.4.2"
      updates={{ supported, status, check, install }}
    />
  )
}

beforeEach(() => {
  // The APK on a phone that allows it. The Play build has tests of its own below.
  exactAlarms.mockReset().mockResolvedValue('exact')
  askForExactAlarms.mockReset().mockResolvedValue(true)
  notificationPermission.mockReset().mockResolvedValue('granted')
  openNotificationSettings.mockReset().mockResolvedValue(true)
  // The Android app, where the permission is read. Where reminders do not exist it is not.
  remindersAvailable.mockReset().mockResolvedValue(true)
  inTheApp.yes = false
  check.mockReset()
  install.mockReset()
  enableReminder.mockReset().mockResolvedValue({ outcome: 'on' })
  disableReminder.mockReset().mockResolvedValue(undefined)
  // Back to a browser between tests. It is a module level flag, so a test that switches
  // to the application and does not switch back hands that to whatever runs next, and the
  // one that breaks is never the one that set it.
  inTheApp.yes = false
  useCalendarStore.setState({
    activities: [],
    logs: [],
    checkinEnabled: false,
    updatesEnabled: true,
    reminderEnabled: false,
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the version row', () => {
  /**
   * A row is wide, it sits in a list somebody scrolls with a thumb, and installing closes
   * Daylo and opens it again. Whichever of the two happens is decided by the control that
   * was pressed, never by what has already been found, because what has been found is
   * exactly what the person pressing cannot see.
   */
  const offers: UpdateStatus[] = [
    { kind: 'available', version: '1.5.0', canInstall: true },
    { kind: 'available', version: '1.5.0', canInstall: false },
    { kind: 'restart' },
  ]
  for (const status of offers) {
    it(`asks, and does not install, with ${JSON.stringify(status)}`, async () => {
      const user = userEvent.setup()
      show({ status })

      await user.click(screen.getByTestId('settings-check'))

      expect(check).toHaveBeenCalledOnce()
      expect(install).not.toHaveBeenCalled()
    })
  }

  it('says which version this copy is, under a label of its own', () => {
    show()

    expect(screen.getByTestId('settings-check')).toHaveAccessibleName(/^Your version\s*1\.4\.2$/)
  })

  // Where there is no updater the number is a fact and not a button: pressing it would ask
  // a question this copy has no way of answering.
  it('cannot be asked where there is no updater', () => {
    show({ supported: false })

    expect(screen.queryByTestId('settings-check')).not.toBeInTheDocument()
    expect(screen.queryByTestId('updates-switch')).not.toBeInTheDocument()
    expect(screen.getByText('Your version')).toBeInTheDocument()
    expect(screen.getByText('1.4.2')).toBeInTheDocument()
  })
})

/**
 * The second row, "New version", and the one button in About that does something. It
 * names the version it fetches, so it cannot be read as being about the number above it.
 */
describe('the new version row', () => {
  const row = () => screen.queryByTestId('settings-new-version')
  const button = () => screen.queryByTestId('settings-update')

  it('says Update to, with the number, where Daylo can replace itself', () => {
    show({ status: { kind: 'available', version: '1.5.0', canInstall: true } })

    expect(row()).toHaveTextContent('New version')
    expect(button()).toHaveAccessibleName('Update to 1.5.0')
  })

  // The phone, and a .deb: pressing it opens a file or a page, and the word is the sheet's.
  it('says Download, with the number, where pressing it fetches a file', () => {
    show({ status: { kind: 'available', version: '1.5.0', canInstall: false } })

    expect(row()).toHaveTextContent('New version')
    expect(button()).toHaveAccessibleName('Download 1.5.0')
  })

  it('installs from the button, and only from the button', async () => {
    const user = userEvent.setup()
    show({ status: { kind: 'available', version: '1.5.0', canInstall: true } })

    await user.click(button()!)

    expect(install).toHaveBeenCalledOnce()
    expect(check).not.toHaveBeenCalled()
  })

  // Settings used to show the button only when `waiting` said so, and `waiting` is null
  // while the pill in the header is up. The row now follows the status alone.
  it('is there whatever the pill in the header is doing', () => {
    show({ status: { kind: 'available', version: '1.5.0', canInstall: true } })

    expect(button()).toBeInTheDocument()
  })

  it('says it is updating, with nothing to press a second time', () => {
    show({ status: { kind: 'working' } })

    expect(row()).toHaveTextContent('New version')
    expect(row()).toHaveTextContent('Updating…')
    expect(button()).not.toBeInTheDocument()
  })

  // Before, "Done. Restart Daylo to finish." had nothing to press here: Restart was only on
  // the card. `install` is the hook's `act`, which restarts in this state.
  it('offers the restart once it is installed', async () => {
    const user = userEvent.setup()
    show({ status: { kind: 'restart' } })

    expect(button()).toHaveAccessibleName('Restart to finish')
    await user.click(button()!)
    expect(install).toHaveBeenCalledOnce()
  })

  const nothingNew: UpdateStatus[] = [
    { kind: 'idle' },
    { kind: 'checking' },
    { kind: 'up-to-date' },
    { kind: 'failed' },
  ]
  for (const status of nothingNew) {
    it(`is not there for ${status.kind}`, () => {
      show({ status })

      expect(row()).not.toBeInTheDocument()
      expect(button()).not.toBeInTheDocument()
    })
  }

  // Microsoft Store, Play and snap: the store does the updating (`whatWeMayDo` is
  // 'silent', so `supported` is false) and About shows the number and nothing else, even
  // if a status somehow said otherwise.
  const anything: UpdateStatus[] = [
    { kind: 'available', version: '1.5.0', canInstall: true },
    { kind: 'available', version: '1.5.0', canInstall: false },
    { kind: 'working' },
    { kind: 'restart' },
    { kind: 'checking' },
    { kind: 'up-to-date' },
    { kind: 'failed' },
  ]
  for (const status of anything) {
    it(`shows nothing but the number in a store copy, with ${JSON.stringify(status)}`, () => {
      show({ supported: false, status })

      expect(row()).not.toBeInTheDocument()
      expect(button()).not.toBeInTheDocument()
      expect(screen.queryByText('New version')).not.toBeInTheDocument()
      expect(screen.queryByTestId('settings-update-status')).not.toBeInTheDocument()
      expect(screen.getByTestId('settings-update-heard')).toHaveTextContent('')
    })
  }

  // The app's green button is white on emerald-500, 2.47:1. This one carries the version,
  // so it is drawn on emerald-700, which is over 4.5:1 for the text.
  it('is dark enough to read', () => {
    show({ status: { kind: 'available', version: '1.5.0', canInstall: false } })

    expect(button()!.className).toMatch(/(^|\s)bg-emerald-700!(\s|$)/)
  })
})

describe('what each platform is shown', () => {
  it('leaves out reminders where a notification cannot arrive', () => {
    show({ hasReminders: false })

    expect(screen.queryByText('Reminders')).not.toBeInTheDocument()
  })

  it('shows them where it can', () => {
    show({ hasReminders: true })

    expect(screen.getByText('Reminders')).toBeInTheDocument()
    expect(screen.getByTestId('reminder-switch')).toBeInTheDocument()
  })

  it('leaves out the check-in where nothing can be sent', () => {
    show({ canCheckIn: false })

    expect(screen.queryByTestId('checkin-switch')).not.toBeInTheDocument()
    // The heading stays: the sentence about feedback under it is still true, and it is the
    // only place that says what a browser does and does not send. It says that outright
    // now, where before it described a Send button this row does not have here.
    expect(screen.getByText('Privacy')).toBeInTheDocument()
    expect(screen.getByText(/Daylo sends nothing itself/)).toBeInTheDocument()
  })
})

describe('what it says about the data', () => {
  it('counts what is held, in words that match the number', () => {
    useCalendarStore.setState({
      activities: [
        {
          id: 'a',
          name: 'Read',
          color: '#10B981',
          createdAt: '2026-01-01',
          updatedAt: '2026-01-01',
        },
      ],
      logs: [
        { id: 'l', activityId: 'a', date: '2026-01-01', completed: true, createdAt: '2026-01-01' },
      ],
    })

    show()

    expect(screen.getByText('1 activity, 1 entry')).toBeInTheDocument()
  })

  it('says none of them in the plural', () => {
    show()

    expect(screen.getByText('0 activities, 0 entries')).toBeInTheDocument()
  })
})

describe('arriving', () => {
  // The panel is put into the page off to the right and travels in. Without a frame at the
  // starting value there is nothing for the transition to travel from, and it is simply
  // there: the same fault the day sheet had, in a different surface.
  it('starts off to the side and then comes in', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      show()

      expect(screen.getByTestId('settings-surface').className).toContain('translate-x-6')

      act(() => {
        vi.advanceTimersByTime(50)
      })

      expect(screen.getByTestId('settings-surface').className).toContain('translate-x-0')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('the switches', () => {
  it('turns the check-in on and off from the surface', async () => {
    const user = userEvent.setup()
    const { turnOnCheckin, turnOffCheckin } = await import('../../lib/checkin')
    show()

    await user.click(screen.getByTestId('checkin-switch'))
    expect(turnOnCheckin).toHaveBeenCalledOnce()

    useCalendarStore.setState({ checkinEnabled: true })
    await user.click(screen.getByTestId('checkin-switch'))
    expect(turnOffCheckin).toHaveBeenCalledOnce()
  })

  it('stops and starts the automatic check for versions', async () => {
    const user = userEvent.setup()
    show()

    await user.click(screen.getByTestId('updates-switch'))

    expect(useCalendarStore.getState().updatesEnabled).toBe(false)
  })

  /**
   * The updater row is its label and its switch, nothing under it: what the check sends is
   * said in the privacy policy, linked at the foot of this screen. The check-in keeps What
   * gets sent directly below, because that one says the whole of it.
   */
  it('leaves the updater row without a line under it', () => {
    show()

    expect(screen.queryByText('Asks GitHub. Nothing about you.')).not.toBeInTheDocument()
    expect(screen.getByText('Check for new versions')).toBeInTheDocument()
    expect(screen.getByTestId('checkin-what-gets-sent')).toBeInTheDocument()
  })
})

describe('what it says about a new version', () => {
  // Short enough to sit under "Your version", the way "Off" sits under "Daily reminder".
  const quiet: [UpdateStatus, string][] = [
    [{ kind: 'checking' }, 'Checking…'],
    [{ kind: 'up-to-date' }, 'Up to date'],
    [{ kind: 'failed' }, 'Could not check just now.'],
    // Once the pill has left the header (#325), this is where a newer version is said,
    // with the button in the row below.
    [{ kind: 'available', version: '1.5.0', canInstall: true }, 'Update available'],
    [{ kind: 'available', version: '1.5.0', canInstall: false }, 'Update available'],
  ]

  for (const [status, words] of quiet) {
    it(`says "${words}" under the label for ${status.kind}`, () => {
      show({ status })

      const line = screen.getByTestId('settings-update-status')
      expect(line).toHaveTextContent(words)
      expect(screen.getByTestId('settings-check')).toContainElement(line)
    })
  }

  // Nothing at all before anybody has asked: a screen that opens knowing nothing should
  // claim nothing, and "up to date" before a check is a claim. And nothing under the label
  // while an update is under way: the second row says that.
  const silent: UpdateStatus[] = [{ kind: 'idle' }, { kind: 'working' }, { kind: 'restart' }]
  for (const status of silent) {
    it(`says nothing under the label for ${status.kind}`, () => {
      show({ status })

      expect(screen.queryByTestId('settings-update-status')).not.toBeInTheDocument()
    })
  }

  // The loose sentences that used to sit under the row are gone, in every state.
  it('leaves none of the old sentences', () => {
    const all: UpdateStatus[] = [
      { kind: 'up-to-date' },
      { kind: 'available', version: '1.5.0', canInstall: true },
      { kind: 'working' },
      { kind: 'restart' },
    ]
    for (const status of all) {
      const { unmount } = show({ status })
      for (const old of [
        'Daylo is up to date.',
        'Daylo 1.5.0 is out.',
        'Daylo is updating itself.',
        'Done. Restart Daylo to finish.',
      ]) {
        expect(screen.queryByText(old)).not.toBeInTheDocument()
      }
      unmount()
    }
  })
})

/**
 * What a screen reader hears. One live region in About, in the page from the first frame,
 * and it is the content itself rather than a copy of it: the New version row lives inside
 * it, and so does the quiet line, as text of its own (the line drawn under the label is
 * hidden from screen readers, so it is not also part of the row's name). Whatever changes
 * is announced once, and reading the page, opened or after a change, finds each thing once.
 */
describe('what a screen reader hears about a new version', () => {
  const settingsWith = (status: UpdateStatus) => (
    <Settings
      isOpen
      onClose={vi.fn()}
      onExport={vi.fn()}
      onImport={vi.fn()}
      onFeedback={vi.fn()}
      hasReminders={false}
      canCheckIn
      version="1.4.2"
      updates={{ supported: true, status, check, install }}
    />
  )

  it('keeps one region in the page and changes only its words', () => {
    const { rerender } = render(settingsWith({ kind: 'idle' }))
    const region = screen.getByTestId('settings-update-heard')
    expect(region).toHaveAttribute('aria-live', 'polite')
    expect(region).toHaveTextContent('')

    const heard: [UpdateStatus, string][] = [
      [{ kind: 'checking' }, 'Checking…'],
      [{ kind: 'up-to-date' }, 'Up to date'],
      [{ kind: 'failed' }, 'Could not check just now.'],
      [{ kind: 'available', version: '1.5.0', canInstall: true }, 'Update available'],
      [{ kind: 'available', version: '1.5.0', canInstall: true }, 'Update to 1.5.0'],
      [{ kind: 'working' }, 'Updating…'],
      [{ kind: 'restart' }, 'Restart to finish'],
    ]
    for (const [status, words] of heard) {
      rerender(settingsWith(status))
      expect(screen.getByTestId('settings-update-heard')).toBe(region)
      expect(region).toHaveTextContent(words)
    }
  })

  /** The text of About a screen reader reads: everything but what is hidden from it. */
  const readOut = () => {
    const about = screen.getByTestId('settings-check').closest('section')!
    const walker = document.createTreeWalker(about, NodeFilter.SHOW_TEXT)
    let text = ''
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node.parentElement?.closest('[aria-hidden="true"]')) continue
      text += ` ${node.textContent}`
    }
    return text
  }
  const times = (text: string, words: string) => text.split(words).length - 1

  const once: [UpdateStatus, string][] = [
    [{ kind: 'checking' }, 'Checking…'],
    [{ kind: 'up-to-date' }, 'Up to date'],
    [{ kind: 'failed' }, 'Could not check just now.'],
    [{ kind: 'available', version: '1.5.0', canInstall: true }, '1.5.0'],
    [{ kind: 'available', version: '1.5.0', canInstall: false }, '1.5.0'],
    [{ kind: 'available', version: '1.5.0', canInstall: true }, 'Update available'],
    [{ kind: 'working' }, 'Updating…'],
    [{ kind: 'restart' }, 'Restart to finish'],
    [{ kind: 'restart' }, 'New version'],
  ]
  for (const [status, words] of once) {
    it(`reads "${words}" once for ${status.kind}, opened that way and changed to it`, () => {
      const { unmount } = render(settingsWith(status))
      expect(times(readOut(), words)).toBe(1)
      unmount()

      const { rerender } = render(settingsWith({ kind: 'idle' }))
      rerender(settingsWith(status))
      expect(times(readOut(), words)).toBe(1)
      // And what is read is inside the region, so the change is announced.
      expect(screen.getByTestId('settings-update-heard')).toHaveTextContent(words)
    })
  }

  // Inside the region the button still has a name of its own.
  it('leaves the button its name', () => {
    render(settingsWith({ kind: 'available', version: '1.5.0', canInstall: false }))

    expect(screen.getByRole('button', { name: 'Download 1.5.0' })).toBeInTheDocument()
  })

  it('has no other live region in About', () => {
    render(settingsWith({ kind: 'checking' }))

    const about = screen.getByTestId('settings-check').closest('section')!
    expect(about.querySelectorAll('[aria-live]')).toHaveLength(1)
  })

  it('does not say the line under the label a second time', () => {
    render(settingsWith({ kind: 'up-to-date' }))

    expect(screen.getByTestId('settings-update-status')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByTestId('settings-check')).toHaveAccessibleName(/^Your version\s*1\.4\.2$/)
  })

  it('is not part of the row that asks', () => {
    render(settingsWith({ kind: 'checking' }))

    expect(screen.getByTestId('settings-check')).not.toContainElement(
      screen.getByTestId('settings-update-heard')
    )
  })
})

describe('the reminder row', () => {
  it('says the time it is set for', async () => {
    useCalendarStore.setState({ reminderEnabled: true, reminderHour: 20, reminderMinute: 0 })

    show({ hasReminders: true })

    expect(screen.getByText('At 8:00 PM')).toBeInTheDocument()
    // The phone's answer about timing lands after the first render; let it, so it lands
    // inside this test and not on top of the next one.
    await screen.findByText('Android may deliver it a few minutes late.')
  })

  it('says it is off when it is', () => {
    useCalendarStore.setState({ reminderEnabled: false })

    show({ hasReminders: true })

    expect(screen.getByText('Off')).toBeInTheDocument()
  })
})

/**
 * Notifications refused for good, or turned off for Daylo in the phone's settings (#192).
 * The switch used to be refused with a toast and nothing else, and Android does not ask
 * again after the second no: a dead end. The row says what is wrong and the switch goes to
 * the one place it can be fixed.
 */
describe('the reminder row, with notifications blocked', () => {
  it('says notifications are off for Daylo', async () => {
    notificationPermission.mockResolvedValue('denied')
    useCalendarStore.setState({ reminderEnabled: false })

    show({ hasReminders: true })

    expect(
      await screen.findByText('Notifications are off for Daylo. Tap to allow them.')
    ).toBeInTheDocument()
    expect(screen.queryByText('Off')).not.toBeInTheDocument()
  })

  it('opens the phone settings for notifications instead of asking again', async () => {
    notificationPermission.mockResolvedValue('denied')
    useCalendarStore.setState({ reminderEnabled: false })
    const user = userEvent.setup()
    show({ hasReminders: true })
    await screen.findByText('Notifications are off for Daylo. Tap to allow them.')

    await user.click(screen.getByTestId('reminder-switch'))

    expect(openNotificationSettings).toHaveBeenCalledTimes(1)
    expect(enableReminder).not.toHaveBeenCalled()
  })

  // Read out with the switch, so somebody who cannot see the line knows what it does.
  it('tells the switch what it does now', async () => {
    notificationPermission.mockResolvedValue('denied')
    show({ hasReminders: true })
    await screen.findByText('Notifications are off for Daylo. Tap to allow them.')

    expect(screen.getByTestId('reminder-switch')).toHaveAccessibleDescription(
      'Notifications are off for Daylo. Tap to allow them.'
    )
  })

  it('goes back to an ordinary switch once they are allowed', async () => {
    notificationPermission.mockResolvedValue('denied')
    useCalendarStore.setState({ reminderEnabled: false })
    const user = userEvent.setup()
    show({ hasReminders: true })
    await screen.findByText('Notifications are off for Daylo. Tap to allow them.')

    notificationPermission.mockResolvedValue('granted')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await screen.findByText('Off')
    await user.click(screen.getByTestId('reminder-switch'))

    expect(enableReminder).toHaveBeenCalledTimes(1)
    expect(openNotificationSettings).not.toHaveBeenCalled()
  })
})

describe('the reminder time, and the switch beside it', () => {
  it('shows the stored time and asks for a new one when it is changed', async () => {
    useCalendarStore.setState({ reminderEnabled: false, reminderHour: 21, reminderMinute: 0 })
    show({ hasReminders: true })
    const field = screen.getByTestId('reminder-time') as HTMLInputElement
    expect(field.value).toBe('21:00')

    fireEvent.change(field, { target: { value: '07:15' } })

    // Off, so there is nothing to reschedule and the time is only remembered.
    expect(useCalendarStore.getState().reminderHour).toBe(7)
    expect(useCalendarStore.getState().reminderMinute).toBe(15)
  })

  it('turns it on at the time that is showing', async () => {
    const user = userEvent.setup()
    useCalendarStore.setState({ reminderEnabled: false, reminderHour: 21, reminderMinute: 0 })
    show({ hasReminders: true })

    await user.click(screen.getByTestId('reminder-switch'))

    await waitFor(() => expect(enableReminder).toHaveBeenCalledWith(21, 0))
  })

  // What the phone said, where the switch is, rather than a toast that has gone by the time
  // somebody looks for a reason.
  it('quotes the phone where it refused', async () => {
    const user = userEvent.setup()
    enableReminder.mockResolvedValue({ outcome: 'failed', reason: 'exact alarms are off' })
    show({ hasReminders: true })

    await user.click(screen.getByTestId('reminder-switch'))

    expect(await screen.findByText(/exact alarms are off/)).toBeInTheDocument()
  })
})

/**
 * What each switch costs, said where the switch is.
 *
 * The sheets this screen replaced warned before turning the check-in off, because turning
 * it off deletes the number and a thing that deletes something should say so before it is
 * pressed and not after. The new design had no room for the warning it used to show, so
 * the warning is a line under the switch instead of being quietly dropped.
 */
describe('what the switches cost', () => {
  /**
   * Still said, and still from the surface the switch is on: it moved one row down, into
   * What gets sent, rather than away. Reached the way a person reaches it, by opening the
   * row, because a line that is only in the file is a line nobody is told.
   */
  it('says the number goes when the check-in is turned off', async () => {
    const user = userEvent.setup()
    show()

    await user.click(screen.getByTestId('checkin-what-gets-sent'))

    expect(screen.getByText('Turning it off deletes the random number.')).toBeInTheDocument()
  })

  it('says the reminder may arrive late, because Android decides when', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    show({ hasReminders: true })

    expect(
      await screen.findByText('Android may deliver it a few minutes late.')
    ).toBeInTheDocument()
  })

  /**
   * The switch shows one line and still says two, which is the whole of this change.
   *
   * The row is a switch and nothing else to look at: everything it does is in What gets
   * sent, one row below. A screen reader has no "one row below" though. It announces the
   * switch and moves on, so the words it used to read out are still named by the switch,
   * out of sight. Not a second version written for machines: the same sentences, from the
   * panel under it.
   */
  it('still reads out what it costs, to somebody who is listening', async () => {
    const user = userEvent.setup()
    show()
    const checkin = screen.getByRole('switch', { name: 'Anonymous check-in' })

    const named = (checkin.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(Boolean)
      .map((id) => document.getElementById(id))
    const said = named.map((node) => node?.textContent ?? '').join(' ')

    expect(said).toContain('still in use')
    expect(said).toContain('deletes the random number')
    // Out of sight, not out of the page: the row shows one line.
    expect(named.every((node) => node?.className.includes('sr-only'))).toBe(true)

    // And the same words are readable by anybody, one row down.
    await user.click(screen.getByTestId('checkin-what-gets-sent'))
    const panel = screen.getByTestId('checkin-what-gets-sent').nextElementSibling

    expect(panel?.textContent).toContain('Nothing about you or what you track')
    expect(panel?.textContent).toContain('deletes the random number')
  })
})

describe('the section about what leaves', () => {
  // Called Privacy, because that is the word somebody looking for this uses. The old
  // heading described the mechanism and you had to already know what you were after.
  it('is called Privacy', () => {
    show()

    expect(screen.getByText('Privacy')).toBeInTheDocument()
    expect(screen.queryByText('What leaves your device')).not.toBeInTheDocument()
  })

  // Among the links at the foot, with the other three things somebody might want to read
  // about Daylo. It had a row of its own in the section, which put the one thing in there
  // that is not a decision beside three that are.
  it('points at the real policy, from the foot', () => {
    show()

    const link = screen.getByTestId('settings-privacy')
    expect(link).toHaveAttribute('href', 'https://daylo.henfrydls.com/privacy/')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(sectionOf(link)).toBe('About')
  })

  /**
   * On the web there is no check-in and no updater, so Privacy would be a heading with
   * nothing under it. Send feedback is in it for that reason among others: the section a
   * person goes looking for when they want to know what Daylo sends should not be the one
   * that disappears on the platform that sends the least.
   */
  it('still has something in it where there is nothing to switch', () => {
    show({ canCheckIn: false, supported: false })

    expect(screen.getByRole('heading', { name: 'Privacy' })).toBeInTheDocument()
    expect(screen.queryByTestId('checkin-switch')).not.toBeInTheDocument()
    expect(screen.queryByTestId('updates-switch')).not.toBeInTheDocument()
    expect(sectionOf(screen.getByTestId('settings-feedback'))).toBe('Privacy')
  })
})

/**
 * The reminder's second half, which only exists once there is a reminder.
 *
 * A row asking when to send something that is not being sent is a question about nothing,
 * and the line about Android's timing is advice nobody needs yet.
 */
describe('the reminder, folded away while it is off', () => {
  const details = () => screen.getByTestId('reminder-details')

  it('keeps the time and the warning out of reach while it is off', () => {
    useCalendarStore.setState({ reminderEnabled: false })

    show({ hasReminders: true })

    expect(details().className).toContain('grid-rows-[0fr]')
    // Out of reach and not merely out of sight: a field folded away must not be something
    // Tab finds, and the line must not be read out as if it applied.
    const inner = details().firstElementChild
    expect(inner).toHaveAttribute('inert')
    expect(inner).toHaveAttribute('aria-hidden', 'true')
  })

  it('opens them out once there is a reminder', async () => {
    useCalendarStore.setState({ reminderEnabled: true, reminderHour: 20, reminderMinute: 0 })

    show({ hasReminders: true })

    expect(details().className).toContain('grid-rows-[1fr]')
    const inner = details().firstElementChild
    expect(inner).not.toHaveAttribute('inert')
    expect(
      await screen.findByText('Android may deliver it a few minutes late.')
    ).toBeInTheDocument()
  })

  // The switch itself never folds: turning it back on has to be possible from where
  // turning it off left you.
  it('leaves the switch where it was', () => {
    useCalendarStore.setState({ reminderEnabled: false })

    show({ hasReminders: true })

    expect(screen.getByTestId('reminder-switch')).toBeInTheDocument()
    expect(screen.getByText('Off')).toBeInTheDocument()
  })
})

/**
 * Send feedback, and who opens the letter.
 *
 * In a browser there is nobody to ask: `openMailto` reports success without doing
 * anything, because its comment says it "lets the anchor's own navigation do the work".
 * There was no anchor. The menu entry this replaced was a button, so on the web the thing
 * did nothing at all and said nothing, for as long as it existed.
 */
describe('send feedback', () => {
  it('is a letter the browser can open by itself', () => {
    show()

    expect(screen.getByTestId('settings-feedback')).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:daylo@henfrydls.com')
    )
  })

  // A row in Privacy, where the sentence about it already was, instead of a word at the
  // foot three sections below the sentence describing it.
  it('is a row in the section that says what it costs', () => {
    show()

    const row = screen.getByTestId('settings-feedback')
    expect(row).toHaveTextContent('Send feedback')
    expect(sectionOf(row)).toBe('Privacy')
  })

  /**
   * The line under the row, which has to be true in two places that do different things.
   *
   * It used to read "Only what you type, and only when you press Send." in both. In a
   * browser that is near enough: the row is a mailto and Daylo sends nothing itself. In
   * the application it was false twice over, and the star is the half that surprises
   * people: there is no draft and no Send for it, the tap is the answer and it leaves at
   * once. A sentence promising otherwise is the app telling somebody their press was
   * private when it was not.
   */
  it('tells the truth about the star inside the application', () => {
    inTheApp.yes = true
    show()

    expect(screen.getByTestId('settings-feedback')).toHaveTextContent(
      'A star is sent the moment you press it. What you write is sent when you press Send.'
    )
  })

  it('says what the same row does in a browser, which is open the mail client', () => {
    inTheApp.yes = false
    show()

    expect(screen.getByTestId('settings-feedback')).toHaveTextContent(
      'This opens your email. Daylo sends nothing itself.'
    )
  })

  // The two are not interchangeable, and a single sentence covering both would have to be
  // vague enough to be useless in each.
  it('does not say the same thing in both', () => {
    inTheApp.yes = true
    const { unmount } = show()
    const inside = screen.getByTestId('settings-feedback').textContent
    unmount()

    inTheApp.yes = false
    show()

    expect(screen.getByTestId('settings-feedback').textContent).not.toBe(inside)
  })

  // No target: a mail client does not want a tab, and a tab it does not use is a blank
  // one left behind on the only platform where this is a navigation at all.
  it('does not open a tab to do it', () => {
    show()

    expect(screen.getByTestId('settings-feedback')).not.toHaveAttribute('target')
  })

  it('lets the browser do it, rather than asking the application', async () => {
    const user = userEvent.setup()
    const onFeedback = vi.fn()
    render(
      <Settings
        isOpen
        onClose={vi.fn()}
        onExport={vi.fn()}
        onImport={vi.fn()}
        onFeedback={onFeedback}
        hasReminders={false}
        canCheckIn
        version="1.4.2"
        updates={{ supported: true, status: { kind: 'idle' }, check, install }}
      />
    )

    await user.click(screen.getByTestId('settings-feedback'))

    // Nothing in the app answers: the anchor is the whole mechanism here.
    expect(onFeedback).not.toHaveBeenCalled()
  })

  // Inside the application the webview must not navigate to a mailto: it would replace
  // Daylo with nothing and leave no way back. The click is taken and the question asked.
  it('is taken by the application when there is one', async () => {
    const user = userEvent.setup()
    inTheApp.yes = true
    const onFeedback = vi.fn()
    render(
      <Settings
        isOpen
        onClose={vi.fn()}
        onExport={vi.fn()}
        onImport={vi.fn()}
        onFeedback={onFeedback}
        hasReminders={false}
        canCheckIn
        version="1.4.2"
        updates={{ supported: true, status: { kind: 'idle' }, check, install }}
      />
    )

    const link = screen.getByTestId('settings-feedback')
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    link.dispatchEvent(click)
    await user.click(document.body)

    expect(onFeedback).toHaveBeenCalledOnce()
    expect(click.defaultPrevented).toBe(true)
  })
})

describe('a reminder that arrives when it was set for', () => {
  // The offer is the only part of this the app can do anything about: the permission is
  // granted on a screen that belongs to the phone. So the row exists exactly when there
  // is something to fix, and pressing it goes there.
  it('offers the phone screen when the reminder would be moved', async () => {
    exactAlarms.mockResolvedValue('denied')
    useCalendarStore.setState({ reminderEnabled: true })
    show({ hasReminders: true })

    const row = await screen.findByTestId('reminder-exact')
    fireEvent.click(row)
    await waitFor(() => expect(askForExactAlarms).toHaveBeenCalled())
  })

  it('offers nothing when the phone already lets it arrive on time', async () => {
    exactAlarms.mockResolvedValue('exact')
    useCalendarStore.setState({ reminderEnabled: true })
    show({ hasReminders: true })

    expect(
      await screen.findByText('Android may deliver it a few minutes late.')
    ).toBeInTheDocument()
    expect(screen.queryByTestId('reminder-exact')).not.toBeInTheDocument()
  })
})

describe('the line about timing, before the phone has answered', () => {
  // The answer comes back after the first render. Drawn as anything until then, the line
  // was swapped for another under the person's eyes: "a few minutes late" once, and
  // "around this time" later, each turning into the warning and a row on a phone that had
  // refused. Nothing is said until there is something true to say.
  const timingLines = () => [
    screen.queryByText('Android may deliver it a few minutes late.'),
    screen.queryByText(/an hour or more late/),
    screen.queryByText(/around this time/),
    screen.queryByTestId('reminder-exact'),
  ]

  it('says nothing about timing until the phone answers, then says what it answered', async () => {
    let answer: (state: string) => void = () => {}
    exactAlarms.mockReturnValue(new Promise<string>((resolve) => (answer = resolve)))
    useCalendarStore.setState({ reminderEnabled: true })
    show({ hasReminders: true })

    expect(timingLines()).toEqual([null, null, null, null])

    await act(async () => answer('denied'))

    expect(screen.getByTestId('reminder-exact')).toBeInTheDocument()
    expect(screen.queryByText(/around this time/)).toBeNull()
  })

  // Coming back to the front asks again. The line already read stays while the new answer
  // is on its way, rather than going blank and coming back.
  it('keeps the line it had while the phone is asked again', async () => {
    exactAlarms.mockResolvedValueOnce('denied')
    useCalendarStore.setState({ reminderEnabled: true })
    show({ hasReminders: true })
    await screen.findByTestId('reminder-exact')

    let answer: (state: string) => void = () => {}
    exactAlarms.mockReturnValueOnce(new Promise<string>((resolve) => (answer = resolve)))
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(exactAlarms).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('reminder-exact')).toBeInTheDocument()
    expect(screen.getByText(/an hour or more late/)).toBeInTheDocument()

    await act(async () => answer('exact'))

    expect(screen.queryByTestId('reminder-exact')).toBeNull()
    expect(screen.getByText('Android may deliver it a few minutes late.')).toBeInTheDocument()
  })
})

describe('a reminder in a build without exact alarms', () => {
  // The Play build. Without the permission in the installed package, Android does not list
  // Daylo on its "Alarms & reminders" screen, so the row would open a screen with nothing
  // on it to switch on.
  beforeEach(() => {
    exactAlarms.mockResolvedValue('inexact')
  })

  it('offers no way to the phone screen', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    show({ hasReminders: true })

    await waitFor(() => expect(exactAlarms).toHaveBeenCalled())
    expect(await screen.findByText(/around this time/i)).toBeInTheDocument()
    expect(screen.queryByTestId('reminder-exact')).not.toBeInTheDocument()
    // Both spellings: the row says "on-time" and the sentence above it "on time", and a
    // pattern for one of them let the row through unseen.
    expect(screen.queryAllByText(/on[- ]time/i)).toHaveLength(0)
    expect(askForExactAlarms).not.toHaveBeenCalled()
  })

  it('does not promise the minute', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    show({ hasReminders: true })

    // Asking is not the same as being answered: the sentence waits for the phone's reply,
    // and that reply can land after the call has been seen.
    await waitFor(() => expect(exactAlarms).toHaveBeenCalled())
    await waitFor(() =>
      expect(screen.getByTestId('reminder-details')).toHaveTextContent(
        'It arrives around this time. Android picks the exact moment.'
      )
    )
  })
})

/**
 * Tab with Settings open, from the gear that opened it. Settings does not take the focus as
 * it opens, so it stays on the gear behind the panel, and Tab from there walked the page
 * behind it (#272).
 */
describe('Tab with Settings open', () => {
  function Page({ open, onClose }: { open: boolean; onClose: () => void }) {
    return (
      <>
        <button type="button" data-testid="gear">
          Gear
        </button>
        <button type="button" data-testid="after">
          After
        </button>
        <Settings
          isOpen={open}
          onClose={onClose}
          onExport={vi.fn()}
          onImport={vi.fn()}
          onFeedback={vi.fn()}
          hasReminders={false}
          canCheckIn
          version="1.4.2"
          updates={{ supported: true, status: { kind: 'idle' }, check, install }}
        />
      </>
    )
  }

  function openFromTheGear() {
    const onClose = vi.fn()
    const view = render(<Page open={false} onClose={onClose} />)
    const gear = screen.getByTestId('gear')
    gear.focus()
    view.rerender(<Page open onClose={onClose} />)
    const surface = screen.getByTestId('settings-surface')
    expect(gear).toHaveFocus()
    const close = () => view.rerender(<Page open={false} onClose={onClose} />)
    return { gear, surface, onClose, close }
  }

  it('takes Tab from the gear to the first control in Settings', () => {
    const { gear } = openFromTheGear()

    fireEvent.keyDown(gear, { key: 'Tab' })

    expect(screen.getByTestId('settings-close')).toHaveFocus()
  })

  it('takes Shift+Tab from the gear to the last control in Settings', () => {
    const { gear, surface } = openFromTheGear()

    fireEvent.keyDown(gear, { key: 'Tab', shiftKey: true })

    const controls = tabbable(surface)
    expect(document.activeElement).toBe(controls[controls.length - 1])
    expect(surface).toContainElement(document.activeElement as HTMLElement)
  })

  it('wraps from its last control to its first', () => {
    const { gear, surface } = openFromTheGear()
    fireEvent.keyDown(gear, { key: 'Tab', shiftKey: true })

    fireEvent.keyDown(document.activeElement!, { key: 'Tab' })

    expect(screen.getByTestId('settings-close')).toHaveFocus()
    expect(surface).toContainElement(document.activeElement as HTMLElement)
  })

  it.each([
    ['Tab', false],
    ['Shift+Tab', true],
  ])('moves every %s itself, from a control in the middle', (_, shiftKey) => {
    const { surface } = openFromTheGear()
    const controls = tabbable(surface)
    const middle = Math.floor(controls.length / 2)
    act(() => controls[middle].focus())

    for (let press = 1; press <= controls.length + 2; press++) {
      const went = fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey })
      const want =
        (((middle + (shiftKey ? -press : press)) % controls.length) + controls.length) %
        controls.length
      expect(went).toBe(false)
      expect(document.activeElement).toBe(controls[want])
    }
  })

  it('asks to close on Escape and gives the focus back to the gear', () => {
    const { gear, onClose, close } = openFromTheGear()
    fireEvent.keyDown(gear, { key: 'Tab' })

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
    close()

    expect(gear).toHaveFocus()
  })

  it('gives the focus back to the gear after a tap on the dimmed page beside it', () => {
    const { gear, onClose, close } = openFromTheGear()
    act(() => gear.blur())

    fireEvent.click(screen.getByTestId('settings').querySelector('[data-backdrop]')!)
    expect(onClose).toHaveBeenCalled()
    close()

    expect(gear).toHaveFocus()
  })
})

describe('what is new in this version (#194)', () => {
  it('says the version and its note in About, and leads to the whole list of changes', async () => {
    const { RELEASE_NOTE, THIS_VERSION, changesUrlFor } = await import('../../lib/whatsNew')
    show({})
    const row = screen.getByTestId('settings-whats-new')
    expect(row).toHaveTextContent(`What's new in ${THIS_VERSION}`)
    expect(row).toHaveTextContent(RELEASE_NOTE)
    expect(row).toHaveAttribute('href', changesUrlFor(THIS_VERSION))
    expect(row).toHaveAttribute('target', '_blank')
  })
})

describe('the color of a completed day (#207)', () => {
  beforeEach(() => {
    useCalendarStore.setState({ doneColor: 'green' })
  })

  it('is a section of its own, Calendar, with six choices named on the screen', () => {
    show({})
    const group = screen.getByRole('group', { name: 'Completed days' })
    expect(sectionOf(group)).toBe('Calendar')
    const radios = within(group).getAllByRole('radio')
    expect(radios.map((r) => r.closest('label')!.textContent)).toEqual([
      'None',
      'Green',
      'Blue',
      'Purple',
      'Pink',
      'Yellow',
    ])
    expect(group).toHaveAccessibleDescription(
      'The color of a day in the month once something is done. The year stays green.'
    )
  })

  it('has green chosen for somebody who never chose', () => {
    show({})
    expect(screen.getByRole('radio', { name: 'Green' })).toBeChecked()
  })

  it('keeps a choice the moment it is pressed, with nothing to save', async () => {
    show({})
    await userEvent.click(screen.getByRole('radio', { name: 'Pink' }))
    expect(useCalendarStore.getState().doneColor).toBe('pink')
    expect(screen.getByRole('radio', { name: 'Pink' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'None' }))
    expect(useCalendarStore.getState().doneColor).toBe('none')
  })

  it('draws None apart from the colors, as no color at all', () => {
    show({})
    expect(screen.getByTestId('done-color-none')).toHaveClass('done-swatch-none')
    expect(screen.getByTestId('done-color-green')).not.toHaveClass('done-swatch-none')
  })

  // An id from a later build is drawn green, so Green is what shows as chosen, and pressing
  // it makes the choice this build's own (#322).
  it('makes an id from a later build green when Green is pressed', async () => {
    useCalendarStore.setState({ doneColor: 'teal' })
    show({})
    expect(screen.getByRole('radio', { name: 'Green' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'Green' }))
    expect(useCalendarStore.getState().doneColor).toBe('green')
  })

  it('shows a week in the chosen color, with nothing done on two of its days', async () => {
    show({})
    await userEvent.click(screen.getByRole('radio', { name: 'Blue' }))
    const days = Array.from(screen.getByTestId('done-color-sample').children) as HTMLElement[]
    const fills = days.map((d) => d.style.backgroundColor)
    expect(fills.filter((f) => f === 'rgb(240, 249, 255)')).toHaveLength(5)
    expect(fills.filter((f) => f === 'rgb(255, 255, 255)')).toHaveLength(2)
  })
})

describe('the place of the activities button (#209)', () => {
  beforeEach(() => {
    useCalendarStore.setState({ activitiesButton: 'top' })
  })

  /** A window as wide as a desktop one, where the sidebar holds the activities. */
  const wide = () =>
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query === '(min-width: 1024px)',
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList
    )

  it('is a row of Calendar, under Completed days, with two places named on the screen', () => {
    show({})
    const group = screen.getByRole('group', { name: 'Activities button' })
    expect(sectionOf(group)).toBe('Calendar')
    const colors = screen.getByRole('group', { name: 'Completed days' })
    expect(colors.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const radios = within(group).getAllByRole('radio')
    expect(radios.map((r) => r.closest('label')!.textContent)).toEqual([
      'At the top',
      'Bottom corner',
    ])
    expect(group).toHaveAccessibleDescription('In the corner it can cover a day.')
  })

  it('has the top chosen for somebody who never chose', () => {
    show({})
    expect(screen.getByRole('radio', { name: 'At the top' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Bottom corner' })).not.toBeChecked()
  })

  it('keeps a choice the moment it is pressed, both ways, with nothing to save', async () => {
    show({})
    await userEvent.click(screen.getByRole('radio', { name: 'Bottom corner' }))
    expect(useCalendarStore.getState().activitiesButton).toBe('floating')
    expect(screen.getByRole('radio', { name: 'Bottom corner' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'At the top' }))
    expect(useCalendarStore.getState().activitiesButton).toBe('top')
    expect(screen.getByRole('radio', { name: 'At the top' })).toBeChecked()
  })

  it('shows a place from a later build as the top, and keeps the top once it is pressed', async () => {
    useCalendarStore.setState({ activitiesButton: 'sidebar' })
    show({})
    expect(screen.getByRole('radio', { name: 'At the top' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'At the top' }))
    expect(useCalendarStore.getState().activitiesButton).toBe('top')
  })

  // At 1024 and wider the sidebar holds the activities and there is no button to place.
  it('is not there beside the sidebar', () => {
    wide()
    show({})
    expect(screen.getByRole('group', { name: 'Completed days' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Activities button' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('activities-button-place')).not.toBeInTheDocument()
  })
})

describe('the day the week starts on (#348)', () => {
  beforeEach(() => {
    useCalendarStore.setState({ weekStart: 'sunday', activitiesButton: 'top' })
  })

  it('is a row of Calendar, between Completed days and Activities button', () => {
    show({})
    const group = screen.getByRole('group', { name: 'Week starts on' })
    expect(sectionOf(group)).toBe('Calendar')
    const colors = screen.getByRole('group', { name: 'Completed days' })
    const button = screen.getByRole('group', { name: 'Activities button' })
    expect(colors.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(group.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('offers Sunday and Monday by those names alone, with no line under it', () => {
    show({})
    const group = screen.getByRole('group', { name: 'Week starts on' })
    const radios = within(group).getAllByRole('radio')
    expect(radios).toHaveLength(2)
    expect(radios[0]).toHaveAccessibleName('Sunday')
    expect(radios[1]).toHaveAccessibleName('Monday')
    expect(radios.every((r) => r.getAttribute('name') === 'week-start')).toBe(true)
    expect(group).not.toHaveAttribute('aria-describedby')
    expect(group).toHaveTextContent(/^Week starts on/)
  })

  // The seven letters in each card are a picture of the choice, not part of its name.
  it('draws the week in the order each choice gives it, hidden from a screen reader', () => {
    show({})
    const letters = (name: string) => {
      const row = screen
        .getByRole('radio', { name })
        .closest('label')!
        .querySelector('[aria-hidden="true"]')!
      return Array.from(row.children).map((letter) => letter.textContent)
    }
    expect(letters('Sunday')).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S'])
    expect(letters('Monday')).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S'])
  })

  it('has Sunday chosen for somebody who never chose', () => {
    show({})
    expect(screen.getByRole('radio', { name: 'Sunday' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Monday' })).not.toBeChecked()
  })

  it('keeps a choice the moment it is pressed, both ways, with nothing to save', async () => {
    show({})
    await userEvent.click(screen.getByRole('radio', { name: 'Monday' }))
    expect(useCalendarStore.getState().weekStart).toBe('monday')
    expect(screen.getByRole('radio', { name: 'Monday' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'Sunday' }))
    expect(useCalendarStore.getState().weekStart).toBe('sunday')
  })

  it('is one stop for Tab, and the arrows choose', async () => {
    show({})
    const sunday = screen.getByRole('radio', { name: 'Sunday' })
    act(() => sunday.focus())
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: 'Monday' })).toHaveFocus()
    expect(useCalendarStore.getState().weekStart).toBe('monday')
  })

  it('shows a day from a later build as Sunday, and keeps Sunday once it is pressed', async () => {
    useCalendarStore.setState({ weekStart: 'saturday' })
    show({})
    expect(screen.getByRole('radio', { name: 'Sunday' })).toBeChecked()
    expect(useCalendarStore.getState().weekStart).toBe('saturday')
    await userEvent.click(screen.getByRole('radio', { name: 'Sunday' }))
    expect(useCalendarStore.getState().weekStart).toBe('sunday')
  })
})
