import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useDailyReminder } from './useDailyReminder'
import { useCalendarStore } from '../store'

const enableReminder = vi.hoisted(() => vi.fn())
const disableReminder = vi.hoisted(() => vi.fn())
const exactAlarms = vi.hoisted(() => vi.fn())
const askForExactAlarms = vi.hoisted(() => vi.fn())
const notificationPermission = vi.hoisted(() => vi.fn())
const openNotificationSettings = vi.hoisted(() => vi.fn())
const remindersAvailable = vi.hoisted(() => vi.fn())
const reconcileReminder = vi.hoisted(() => vi.fn())

vi.mock('../lib/reminders', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/reminders')>()),
  enableReminder,
  disableReminder,
  exactAlarms,
  askForExactAlarms,
  notificationPermission,
  openNotificationSettings,
  remindersAvailable,
  reconcileReminder,
}))

const showToast = vi.fn()
vi.mock('../components/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/ui')>()),
  useToast: () => ({ showToast }),
}))

const reminder = () => useCalendarStore.getState()

beforeEach(() => {
  enableReminder.mockReset().mockResolvedValue({ outcome: 'on' })
  // The APK on a phone that allows it. The Play build, which does not ask, has tests of
  // its own below.
  exactAlarms.mockReset().mockResolvedValue('exact')
  askForExactAlarms.mockReset().mockResolvedValue(true)
  notificationPermission.mockReset().mockResolvedValue('granted')
  openNotificationSettings.mockReset().mockResolvedValue(true)
  // The Android app, where the permission is read. Where reminders do not exist it is not.
  remindersAvailable.mockReset().mockResolvedValue(true)
  disableReminder.mockReset().mockResolvedValue(undefined)
  reconcileReminder.mockReset().mockResolvedValue(undefined)
  showToast.mockReset()
  useCalendarStore.setState({ reminderEnabled: false, reminderHour: 21, reminderMinute: 0 })
})

afterEach(() => {
  vi.restoreAllMocks()
})

/**
 * What the reminder sheet knew, now that two screens ask for the same reminder.
 *
 * The rule the whole thing hangs on: **the store is written after the platform agrees, and
 * never before**. A switch that wrote first would say a reminder is running on a phone that
 * declined to schedule one, and the person would find out by not being reminded.
 */
describe('turning it on', () => {
  it('schedules at the time it was given, and only then says it is on', async () => {
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOn(8, 30)
    })

    expect(enableReminder).toHaveBeenCalledWith(8, 30)
    expect(reminder().reminderEnabled).toBe(true)
    expect(reminder().reminderHour).toBe(8)
    expect(reminder().reminderMinute).toBe(30)
  })

  /**
   * The rule, watched **while the platform is still thinking** rather than afterwards.
   *
   * Looking only at the end state cannot see this: a hook that wrote `true` first and then
   * corrected itself on a refusal ends up in the same place. What differs is the window in
   * between, where the switch is on and nothing has been scheduled. On a phone that is a
   * switch that flicks on and back off by itself, and on a slow answer it is a switch left
   * claiming a reminder for as long as the wait lasts.
   */
  it('says nothing is on until the platform has said yes', async () => {
    let letItAnswer: (answer: { outcome: string }) => void = () => {}
    enableReminder.mockReturnValue(
      new Promise<{ outcome: string }>((resolve) => {
        letItAnswer = resolve
      })
    )
    const { result } = renderHook(() => useDailyReminder())

    let asking: Promise<boolean> | null = null
    await act(async () => {
      asking = result.current.turnOn(8, 30)
    })

    expect(reminder().reminderEnabled).toBe(false)

    await act(async () => {
      letItAnswer({ outcome: 'on' })
      await asking
    })

    expect(reminder().reminderEnabled).toBe(true)
  })

  it('stays off when the permission is refused, and says why', async () => {
    enableReminder.mockResolvedValue({ outcome: 'permission-denied' })
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOn(8, 30)
    })

    expect(reminder().reminderEnabled).toBe(false)
    expect(showToast).toHaveBeenCalledWith('Daylo needs permission to send notifications', 'error')
  })

  it('stays off, and quotes the phone, when the schedule is refused', async () => {
    enableReminder.mockResolvedValue({ outcome: 'failed', reason: 'exact alarms are off' })
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOn(8, 30)
    })

    expect(reminder().reminderEnabled).toBe(false)
    expect(result.current.failure).toBe('exact alarms are off')
  })

  it('says something even when the phone says nothing', async () => {
    enableReminder.mockResolvedValue({ outcome: 'failed' })
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOn(8, 30)
    })

    expect(result.current.failure).toBe('the phone did not say why')
  })

  it('stops showing an old reason once one is accepted', async () => {
    enableReminder.mockResolvedValueOnce({ outcome: 'failed', reason: 'exact alarms are off' })
    const { result } = renderHook(() => useDailyReminder())
    await act(async () => {
      await result.current.turnOn(8, 30)
    })
    expect(result.current.failure).not.toBeNull()

    enableReminder.mockResolvedValue({ outcome: 'on' })
    await act(async () => {
      await result.current.turnOn(9, 0)
    })

    expect(result.current.failure).toBeNull()
  })

  // A refusal while it was on, a new time picked after the permission was taken away for
  // instance, leaves the switch off, and the alarm already on the phone has to go with it.
  // Left there, the plugin would restore it after every restart and it would ring under a
  // switch that says off.
  it('takes down the alarm already set when the permission is refused', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    enableReminder.mockResolvedValue({ outcome: 'permission-denied' })
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOn(8, 30)
    })

    expect(disableReminder).toHaveBeenCalled()
    expect(reminder().reminderEnabled).toBe(false)
  })

  it('takes down the alarm already set when the schedule is refused', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    enableReminder.mockResolvedValue({ outcome: 'failed', reason: 'the phone said no' })
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOn(8, 30)
    })

    expect(disableReminder).toHaveBeenCalled()
    expect(reminder().reminderEnabled).toBe(false)
  })

  it('still turns the switch off when taking the alarm down fails', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    enableReminder.mockResolvedValue({ outcome: 'failed', reason: 'the phone said no' })
    disableReminder.mockRejectedValue('cancel failed')
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOn(8, 30)
    })

    expect(reminder().reminderEnabled).toBe(false)
  })

  it('cancels nothing when it is accepted', async () => {
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOn(8, 30)
    })

    expect(disableReminder).not.toHaveBeenCalled()
  })

  // The time it refused is still the time that was asked for, so the picker shows what the
  // person chose rather than snapping back to the old one.
  it('keeps the time that was asked for even when it was refused', async () => {
    enableReminder.mockResolvedValue({ outcome: 'permission-denied' })
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOn(8, 30)
    })

    expect(reminder().reminderHour).toBe(8)
    expect(reminder().reminderMinute).toBe(30)
  })
})

// The switch is a wish, and the alarm is for when there is something to be reminded about
// (#358): the same rule DailyReminder keeps when the last activity goes.
describe('with no activities', () => {
  it('turns on, and takes down what it scheduled', async () => {
    useCalendarStore.setState({ activities: [] })
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOn(21, 0)
    })

    expect(reminder().reminderEnabled).toBe(true)
    expect(enableReminder).toHaveBeenCalledWith(21, 0)
    expect(reconcileReminder).toHaveBeenCalledWith(0)
  })

  it('leaves the alarm alone when there is an activity', async () => {
    useCalendarStore.setState({
      activities: [{ id: 'a', name: 'A', color: '#3B82F6', createdAt: 'x', updatedAt: 'x' }],
    })
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOn(21, 0)
    })

    expect(reminder().reminderEnabled).toBe(true)
    expect(reconcileReminder).not.toHaveBeenCalled()
  })
})

describe('turning it off', () => {
  // The alarm is still on the phone, so the switch says so, and somebody is told why it
  // did not move (64 in the list after 1.6.7).
  it('stays on, and says so, when the phone will not take it down', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    disableReminder.mockRejectedValue(new Error('cancel refused'))
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOff()
    })

    expect(reminder().reminderEnabled).toBe(true)
    expect(showToast).toHaveBeenCalledWith(
      'Daylo could not turn off the reminder on this phone',
      'error'
    )
    expect(result.current.busy).toBe(false)
  })

  it('cancels it and goes back to off', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOff()
    })

    expect(disableReminder).toHaveBeenCalled()
    expect(reminder().reminderEnabled).toBe(false)
  })
})

// Two different things, depending on whether there is anything running to reschedule.
describe('the time', () => {
  it('reschedules at once while the reminder is on', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      result.current.changeTime(7, 15)
    })

    expect(enableReminder).toHaveBeenCalledWith(7, 15)
    expect(reminder().reminderHour).toBe(7)
  })

  // A phone slow to say whether notifications are allowed (67 in the list after 1.6.7).
  // Nothing was scheduled at the new time, and the reminder at the old one is still on the
  // phone: it is not cancelled, the switch stays on, and the time stays the old one.
  it('leaves the reminder at its old time when the phone does not answer', async () => {
    useCalendarStore.setState({ reminderEnabled: true, reminderHour: 21, reminderMinute: 0 })
    enableReminder.mockResolvedValue({ outcome: 'unanswered' })
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      result.current.changeTime(20, 30)
    })

    await waitFor(() => expect(showToast).toHaveBeenCalled())
    expect(showToast).toHaveBeenCalledWith(
      'Daylo could not change the time. Your reminder is still at 9:00 PM.',
      'error'
    )
    expect(disableReminder).not.toHaveBeenCalled()
    expect(reminder().reminderEnabled).toBe(true)
    expect(reminder().reminderHour).toBe(21)
    expect(reminder().reminderMinute).toBe(0)
    expect(result.current.failure).toBeNull()
  })

  it('is only remembered while the reminder is off', async () => {
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      result.current.changeTime(7, 15)
    })

    // Nothing to reschedule, so nothing is asked of the platform.
    expect(enableReminder).not.toHaveBeenCalled()
    expect(reminder().reminderHour).toBe(7)
    expect(reminder().reminderEnabled).toBe(false)
  })
})

describe('what it says', () => {
  it('says the time the way somebody would', () => {
    useCalendarStore.setState({ reminderHour: 20, reminderMinute: 0 })
    const { result } = renderHook(() => useDailyReminder())

    expect(result.current.at).toBe('8:00 PM')
  })
})

describe('whether it will arrive on time', () => {
  it('asks the phone when the reminder is already on', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    exactAlarms.mockResolvedValue('denied')

    const { result } = renderHook(() => useDailyReminder())
    await waitFor(() => expect(result.current.punctuality).toBe('denied'))
  })

  it('says nothing about a reminder nobody has set', async () => {
    useCalendarStore.setState({ reminderEnabled: false })

    renderHook(() => useDailyReminder())
    await waitFor(() => expect(enableReminder).not.toHaveBeenCalled())
    expect(exactAlarms).not.toHaveBeenCalled()
  })

  // The permission is granted on a screen that belongs to the phone, not to Daylo, so
  // coming back is the only moment the app can learn the answer changed. Without this the
  // sheet would keep offering a fix for something already fixed.
  it('asks again when the app comes back to the front', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    exactAlarms.mockResolvedValue('denied')
    const { result } = renderHook(() => useDailyReminder())
    await waitFor(() => expect(result.current.punctuality).toBe('denied'))

    exactAlarms.mockResolvedValue('exact')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    await waitFor(() => expect(result.current.punctuality).toBe('exact'))
  })

  it('asks again after the reminder is turned on', async () => {
    exactAlarms.mockResolvedValue('denied')
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOn(21, 0)
    })

    await waitFor(() => expect(result.current.punctuality).toBe('denied'))
  })

  // Measured on a real phone on 2026-10-13: after granting the permission, `dumpsys alarm`
  // still showed the alarm set before it, RTC_WAKEUP with window=+1h, inexact. It only
  // became window=0 after the switch was turned off and on by hand. So the person grants
  // the permission and that night's reminder can still arrive an hour late, which is the
  // one thing granting it was supposed to prevent.
  it('sets the reminder again when the permission has just been granted', async () => {
    useCalendarStore.setState({ reminderEnabled: true, reminderHour: 21, reminderMinute: 0 })
    exactAlarms.mockResolvedValue('denied')
    const { result } = renderHook(() => useDailyReminder())
    await waitFor(() => expect(result.current.punctuality).toBe('denied'))
    enableReminder.mockClear()

    exactAlarms.mockResolvedValue('exact')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    await waitFor(() => expect(enableReminder).toHaveBeenCalledWith(21, 0))
  })

  // The first answer is not a change. Nothing was known before it, and the reminder was
  // already set when it was turned on, so setting it again would only replace the alarm
  // that was just made.
  it('leaves the reminder alone when the first answer is already allowed', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    exactAlarms.mockResolvedValue('exact')
    const { result } = renderHook(() => useDailyReminder())

    await waitFor(() => expect(result.current.punctuality).toBe('exact'))

    expect(enableReminder).not.toHaveBeenCalled()
  })

  // The other direction, which is the one that would make this expensive: coming back to
  // the front is an ordinary thing a person does many times a day, and rescheduling on
  // each of them would replace a pending alarm for no reason.
  it('leaves the reminder alone when the answer has not changed', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    exactAlarms.mockResolvedValue('exact')
    const { result } = renderHook(() => useDailyReminder())
    await waitFor(() => expect(result.current.punctuality).toBe('exact'))
    enableReminder.mockClear()

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => expect(exactAlarms).toHaveBeenCalledTimes(2))

    expect(enableReminder).not.toHaveBeenCalled()
  })

  it('opens the phone screen where it is granted', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    exactAlarms.mockResolvedValue('denied')
    const { result } = renderHook(() => useDailyReminder())
    await waitFor(() => expect(result.current.punctuality).toBe('denied'))

    await act(async () => {
      await result.current.askForTime()
    })

    expect(askForExactAlarms).toHaveBeenCalled()
  })
})

describe('before the phone has answered', () => {
  const pending = () => {
    let answer: (state: string) => void = () => {}
    exactAlarms.mockReturnValueOnce(new Promise<string>((resolve) => (answer = resolve)))
    return (state: string) => act(async () => answer(state))
  }

  // Nothing is said until there is something true to say. A line drawn now would be
  // swapped for another a moment later, in front of the person: "around this time" turning
  // into the warning and a button, on an APK the phone has refused.
  it('does not know yet, and says so rather than guessing', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    const answer = pending()
    const { result } = renderHook(() => useDailyReminder())

    expect(result.current.punctuality).toBe('unknown')

    await answer('denied')
    expect(result.current.punctuality).toBe('denied')
  })

  it('does not open the phone screen before it knows the build is on it', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    pending()
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.askForTime()
    })

    expect(askForExactAlarms).not.toHaveBeenCalled()
  })

  it('goes back to not knowing when the reminder is turned off and on again', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    const first = pending()
    const { result } = renderHook(() => useDailyReminder())
    await first('exact')
    expect(result.current.punctuality).toBe('exact')

    act(() => useCalendarStore.setState({ reminderEnabled: false }))
    expect(result.current.punctuality).toBe('unknown')

    const second = pending()
    act(() => useCalendarStore.setState({ reminderEnabled: true }))
    expect(result.current.punctuality).toBe('unknown')

    await second('denied')
    expect(result.current.punctuality).toBe('denied')
  })

  // Coming back to the front asks again, and the line from before stays up while the new
  // answer is on its way: the person already read it, and blanking it for a moment is a
  // flicker on every return to the app.
  it('keeps the last answer while the next one is on its way', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    exactAlarms.mockResolvedValueOnce('denied')
    const { result } = renderHook(() => useDailyReminder())
    await waitFor(() => expect(result.current.punctuality).toBe('denied'))

    const next = pending()
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(exactAlarms).toHaveBeenCalledTimes(2)
    expect(result.current.punctuality).toBe('denied')

    await next('exact')
    expect(result.current.punctuality).toBe('exact')
  })
})

// The Google Play build, which does not ask for the permission. Android will not list Daylo
// on its "Alarms & reminders" screen then, so offering the way there is a button that opens
// a screen Daylo is not on. What the build asks for is read from the installed package, so
// the same code is the APK on one phone and the Play build on another.
describe('when the installed build does not ask for exact alarms', () => {
  beforeEach(() => {
    exactAlarms.mockResolvedValue('inexact')
  })

  it('says it arrives around the time, with the reminder on', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    const { result } = renderHook(() => useDailyReminder())

    await waitFor(() => expect(result.current.punctuality).toBe('inexact'))
  })

  it('does not open the phone screen it would not be on', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    const { result } = renderHook(() => useDailyReminder())
    await waitFor(() => expect(exactAlarms).toHaveBeenCalled())
    // Past the answer, so this is the build that said it does not ask, and not one that
    // has not answered yet.
    await act(async () => {})

    await act(async () => {
      await result.current.askForTime()
    })

    expect(askForExactAlarms).not.toHaveBeenCalled()
  })

  // Coming back to the front asks again, and the answer is the same: nothing to set again.
  it('leaves the reminder alone when the app comes back to the front', async () => {
    useCalendarStore.setState({ reminderEnabled: true })
    renderHook(() => useDailyReminder())
    await waitFor(() => expect(exactAlarms).toHaveBeenCalledTimes(1))

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => expect(exactAlarms).toHaveBeenCalledTimes(2))

    expect(enableReminder).not.toHaveBeenCalled()
  })
})

/**
 * A permission that was refused is not a dead end (#192).
 *
 * Android stops asking after the second no, and below Android 13 it never asks: the only
 * way back is the phone's notification settings. The screen offers them, and finds out
 * what was decided there when the app comes back to the front, without being restarted.
 */
describe('notifications blocked on the phone', () => {
  const comeBack = async () => {
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
  }

  it('says so once the phone has said so', async () => {
    notificationPermission.mockResolvedValue('denied')
    const { result } = renderHook(() => useDailyReminder())

    await waitFor(() => expect(result.current.notificationsBlocked).toBe(true))
  })

  // Not asked yet, or refused once: Android would still ask, so the switch asks.
  it('is not blocked while Android would still ask', async () => {
    notificationPermission.mockResolvedValue('prompt')
    const { result } = renderHook(() => useDailyReminder())
    await act(async () => {})

    expect(result.current.notificationsBlocked).toBe(false)
  })

  // Not knowing is not blocked: the way to the settings is for a no, not for a slow answer.
  it('is not blocked when the phone did not say', async () => {
    notificationPermission.mockResolvedValue('unknown')
    const { result } = renderHook(() => useDailyReminder())
    await act(async () => {})

    expect(result.current.notificationsBlocked).toBe(false)
  })

  it('asks again when the app comes back to the front', async () => {
    notificationPermission.mockResolvedValue('denied')
    const { result } = renderHook(() => useDailyReminder())
    await waitFor(() => expect(result.current.notificationsBlocked).toBe(true))

    notificationPermission.mockResolvedValue('granted')
    await comeBack()

    await waitFor(() => expect(result.current.notificationsBlocked).toBe(false))
  })

  it('opens the phone settings for notifications', async () => {
    notificationPermission.mockResolvedValue('denied')
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.allowNotifications()
    })

    expect(openNotificationSettings).toHaveBeenCalledTimes(1)
  })

  // Somebody who pressed the reminder's switch, was sent to the settings and allowed
  // notifications there came back to turn the reminder on. It is on.
  it('turns the reminder on when they come back having allowed notifications', async () => {
    useCalendarStore.setState({ reminderEnabled: false, reminderHour: 20, reminderMinute: 15 })
    notificationPermission.mockResolvedValue('denied')
    const { result } = renderHook(() => useDailyReminder())
    await waitFor(() => expect(result.current.notificationsBlocked).toBe(true))

    await act(async () => {
      await result.current.allowNotifications()
    })
    notificationPermission.mockResolvedValue('granted')
    await comeBack()

    await waitFor(() => expect(reminder().reminderEnabled).toBe(true))
    expect(enableReminder).toHaveBeenCalledWith(20, 15)
  })

  it('turns nothing on when they come back without allowing them', async () => {
    notificationPermission.mockResolvedValue('denied')
    const { result } = renderHook(() => useDailyReminder())
    await act(async () => {
      await result.current.allowNotifications()
    })

    await comeBack()
    await act(async () => {})

    expect(enableReminder).not.toHaveBeenCalled()
    expect(result.current.notificationsBlocked).toBe(true)
  })

  // Coming back to the front is an ordinary thing. Only a return from the settings this
  // screen sent somebody to turns anything on.
  it('turns nothing on for an ordinary return to the front', async () => {
    notificationPermission.mockResolvedValue('granted')
    renderHook(() => useDailyReminder())
    await act(async () => {})

    await comeBack()
    await act(async () => {})

    expect(enableReminder).not.toHaveBeenCalled()
  })

  // Once: a second return later in the day is not a second request.
  it('turns it on once for one trip to the settings', async () => {
    notificationPermission.mockResolvedValue('denied')
    const { result } = renderHook(() => useDailyReminder())
    await act(async () => {
      await result.current.allowNotifications()
    })
    notificationPermission.mockResolvedValue('granted')
    await comeBack()
    await waitFor(() => expect(enableReminder).toHaveBeenCalledTimes(1))

    await act(async () => {
      await result.current.turnOff()
    })
    await comeBack()
    await act(async () => {})

    expect(enableReminder).toHaveBeenCalledTimes(1)
  })

  // The second no is the one after which Android stops asking. The screen learns it by
  // asking again after the refusal, and offers the settings from then on.
  it('reads the permission again after a refusal', async () => {
    notificationPermission.mockResolvedValue('prompt')
    enableReminder.mockResolvedValue({ outcome: 'permission-denied' })
    const { result } = renderHook(() => useDailyReminder())
    await act(async () => {})

    notificationPermission.mockResolvedValue('denied')
    await act(async () => {
      await result.current.turnOn(21, 0)
    })

    await waitFor(() => expect(result.current.notificationsBlocked).toBe(true))
  })

  it('stays off, and says the phone did not answer, when the permission is unknown', async () => {
    enableReminder.mockResolvedValue({ outcome: 'unanswered' })
    const { result } = renderHook(() => useDailyReminder())

    await act(async () => {
      await result.current.turnOn(21, 0)
    })

    expect(reminder().reminderEnabled).toBe(false)
    expect(showToast).toHaveBeenCalledWith(
      'Daylo could not set the reminder on this phone',
      'error'
    )
    expect(result.current.failure).toBe(
      'the phone did not say whether Daylo may send notifications'
    )
  })
})
