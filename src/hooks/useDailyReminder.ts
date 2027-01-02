import { useCallback, useEffect, useRef, useState } from 'react'
import { useCalendarStore } from '../store'
import {
  askForExactAlarms,
  disableReminder,
  enableReminder,
  exactAlarms,
  type ExactAlarms,
  formatReminderTime,
  notificationPermission,
  type NotificationPermission,
  openNotificationSettings,
  reconcileReminder,
} from '../lib/reminders'
import { useToast } from '../components/ui'
import { useRemindersAvailable } from './useRemindersAvailable'

/**
 * How close to its time the reminder will arrive, which is the one thing the screen needs
 * to know to decide what to say under it. The three answers are ExactAlarms, in
 * src/lib/reminders.ts, and a fourth for not knowing:
 *
 * - `unknown`: the phone has not answered yet, or the reminder is off and nothing has been
 *   asked. The screen says nothing about timing rather than guess. A guess of `exact` once
 *   showed "a few minutes late" to a phone that had refused, and a guess of `inexact`
 *   showed "around this time"; each was swapped for the warning and a button a moment
 *   later, in front of the person.
 *
 * Coming back to the front asks again but keeps the answer it had until the new one comes,
 * so a line already read does not blank out on every return to the app.
 */
export type Punctuality = ExactAlarms | 'unknown'

interface DailyReminder {
  enabled: boolean
  hour: number
  minute: number
  /** The time as somebody would say it, for the line under the switch. */
  at: string
  /** True while the platform is being asked, so nothing is pressed twice. */
  busy: boolean
  /** What the phone said when it refused, when it said anything. */
  failure: string | null
  /** How close to its time it will arrive. One answer, so the screen decides nothing. */
  punctuality: Punctuality
  /**
   * Open the phone's own screen where arriving on time is allowed. Does nothing until the
   * phone has said the installed build asks for exact alarms: a build that does not, the
   * Google Play one, is not on that screen.
   */
  askForTime: () => Promise<void>
  /**
   * Android will not ask about notifications any more, after the second no, or they were
   * turned off for Daylo in the phone's settings. Only the settings can change it, so the
   * screen offers them instead of a switch that would be refused without a word.
   */
  notificationsBlocked: boolean
  /**
   * Open the phone's notification settings for Daylo. Coming back with notifications
   * allowed turns the reminder on, because that is what the trip was for.
   */
  allowNotifications: () => Promise<void>
  turnOn: (hour: number, minute: number) => Promise<boolean>
  turnOff: () => Promise<void>
  changeTime: (hour: number, minute: number) => void
}

/**
 * The daily reminder, as the one place that knows how to turn it on.
 *
 * It lives here because it is now asked for from two screens: the settings, where the
 * switch is, and the sheet that the first-time offer opens. Writing it twice would be
 * writing the refusals twice, and a refusal handled in one place and not the other is a
 * switch that says a reminder is running when the phone declined to schedule it.
 *
 * The store is written **after** the platform agrees, never before. That ordering is the
 * whole safety of this: a refusal leaves the switch where it was.
 */
export function useDailyReminder(): DailyReminder {
  const enabled = useCalendarStore((s) => s.reminderEnabled)
  const hour = useCalendarStore((s) => s.reminderHour)
  const minute = useCalendarStore((s) => s.reminderMinute)
  const setReminder = useCalendarStore((s) => s.setReminder)
  const markChosen = useCalendarStore((s) => s.markReminderTimeChosen)
  // Turning it on here answers the question the one-time offer asks, and so does turning
  // it off. Marked, so that the offer is not made later to somebody who already decided:
  // with only the switch to go by, it was owed again the moment the switch went off, by
  // hand or because the phone took the permission away.
  const markOffered = useCalendarStore((s) => s.markReminderOffered)
  const { showToast } = useToast()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  // The phone's last answer, or null while there is none: before the first answer comes
  // back, and while the reminder is off.
  const [answer, setAnswer] = useState<ExactAlarms | null>(null)

  // Only while the reminder is on: there is nothing to say about the punctuality of a
  // reminder nobody has set, and turning it on re-runs this because `enabled` changes.
  //
  // Asked again whenever the app comes back to the front, because the permission is
  // granted on a screen that belongs to the phone and not to Daylo. Coming back is the
  // only moment the app can learn the answer changed, and without it the sheet would go
  // on offering a fix for something already fixed.
  //
  // The same question in the Google Play build, which does not ask for the permission:
  // there the answer is `inexact` from Android 12 up and `exact` below it, and nothing is
  // ever offered.
  useEffect(() => {
    if (!enabled) return
    let listening = true
    // The answer before this one, for this run of the effect only. The state holds the
    // same thing for the screen, but this callback would read the state of the render it
    // was made in, so the comparison keeps its own copy. Starting empty on every run means
    // the first answer after turning the reminder on is never taken for a change: turning
    // it on has just scheduled it.
    let previous: ExactAlarms | null = null
    const ask = () => {
      void exactAlarms().then((state) => {
        if (!listening) return
        // Granting the permission does not touch an alarm that is already pending.
        // Measured on a phone on 2026-10-13: after the permission was given, the alarm
        // set before it was still RTC_WAKEUP with a window of about an hour, and only
        // became exact when the switch was turned off and on by hand. So the one night
        // the person went to the trouble of fixing this was still the night it could
        // arrive late. Setting it again here is what makes the permission take effect
        // when it is given rather than the next time something else reschedules.
        //
        // Only on the change, and only in that direction. Coming back to the front is an
        // ordinary thing that happens many times a day, and replacing a pending alarm on
        // each of them would be churn for nothing.
        const justGranted = previous === 'denied' && state === 'exact'
        previous = state
        setAnswer(state)
        if (justGranted) {
          // From the store rather than from this closure, which belongs to the render
          // where the effect was set up and would hold the time as it was then.
          const { reminderHour, reminderMinute } = useCalendarStore.getState()
          void enableReminder(reminderHour, reminderMinute)
        }
      })
    }
    ask()
    const onReturn = () => {
      if (document.visibilityState === 'visible') ask()
    }
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      listening = false
      document.removeEventListener('visibilitychange', onReturn)
      // Turned off, or gone: the next time it is on, nothing is known until it is asked.
      setAnswer(null)
    }
  }, [enabled])

  // Whether Daylo may send notifications, as the phone has it now (#192). Read when the
  // screen starts and every time the app comes back to the front, switch on or off, because
  // the place it changes is the phone's settings, and the switch has to work the moment
  // somebody comes back from allowing it there, without Daylo being restarted. Only a
  // `denied` is acted on; not knowing leaves things as they were.
  const [permission, setPermission] = useState<NotificationPermission>('unknown')
  // Set when this screen sent somebody to the settings, and spent on the first return that
  // finds notifications allowed: that return turns the reminder on.
  const wentToSettings = useRef(false)
  // Only where reminders exist. Everywhere else this screen has nothing to say about
  // notifications, and every return to the front would be a question to a bridge that is
  // not there.
  const available = useRemindersAvailable()
  const readPermission = useCallback(async (): Promise<NotificationPermission> => {
    const now = await notificationPermission()
    setPermission(now)
    return now
  }, [])

  // Changes take effect as they are made, the way a phone's own settings behave.
  const turnOn = async (nextHour: number, nextMinute: number): Promise<boolean> => {
    setBusy(true)
    // Read now and not from the render: a new time picked while it is on is this same call.
    const {
      reminderEnabled: wasOn,
      reminderHour: oldHour,
      reminderMinute: oldMinute,
    } = useCalendarStore.getState()
    try {
      const { outcome, reason } = await enableReminder(nextHour, nextMinute)
      if (outcome === 'on') {
        setFailure(null)
        setReminder(true, nextHour, nextMinute)
        markOffered()
        // With nothing to be reminded about, the switch is a wish and no alarm is left on
        // the phone (#358), the rule DailyReminder keeps when the last activity goes. The
        // permission was asked all the same, so the first activity arms it without asking.
        if (useCalendarStore.getState().activities.length === 0) await reconcileReminder(0)
        return true
      }
      // A new time, on a phone slow to say whether notifications are allowed. Nothing was
      // scheduled, and the reminder at the old time is still on the phone: it stays, the
      // switch says so, and somebody is told which time it is (67 in the list after 1.6.7).
      if (outcome === 'unanswered' && wasOn) {
        showToast(
          `Daylo could not change the time. Your reminder is still at ${formatReminderTime(oldHour, oldMinute)}.`,
          'error'
        )
        return false
      }
      if (outcome === 'permission-denied') {
        showToast('Daylo needs permission to send notifications', 'error')
        // After the second no Android stops asking, and the plugin starts saying `denied`:
        // read now, so the screen offers the settings from this refusal on.
        void readPermission()
      }
      if (outcome === 'failed') {
        showToast('Daylo could not set the reminder on this phone', 'error')
        setFailure(reason ?? 'the phone did not say why')
      }
      if (outcome === 'unanswered') {
        showToast('Daylo could not set the reminder on this phone', 'error')
        setFailure('the phone did not say whether Daylo may send notifications')
      }
      // A refusal can come while it was on, with a new time picked after the permission
      // was taken away. The switch goes off, and the alarm already on the phone goes with
      // it: the plugin restores what it scheduled after a restart, so one left behind would
      // ring under a switch that says off. A cancel that fails is not a reason to leave the
      // switch on.
      await disableReminder().catch(() => {})
      setReminder(false, nextHour, nextMinute)
      return false
    } finally {
      setBusy(false)
    }
  }

  // The latest turnOn, for the listener below, which is set up once and would otherwise
  // call the one from the render it was made in, with that render's time.
  const turnOnNow = useRef(turnOn)
  turnOnNow.current = turnOn

  useEffect(() => {
    if (!available) return
    let listening = true
    const read = () => {
      void readPermission().then((now) => {
        if (!listening || now !== 'granted' || !wentToSettings.current) return
        wentToSettings.current = false
        const { reminderEnabled, reminderHour, reminderMinute } = useCalendarStore.getState()
        if (!reminderEnabled) void turnOnNow.current(reminderHour, reminderMinute)
      })
    }
    read()
    const onReturn = () => {
      if (document.visibilityState === 'visible') read()
    }
    // Both, because coming back from the phone's settings is not announced the same way
    // everywhere: visibilitychange is the one Android's WebView sends, focus covers a
    // window that was never hidden.
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('focus', onReturn)
    return () => {
      listening = false
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('focus', onReturn)
    }
  }, [available, readPermission])

  const allowNotifications = async (): Promise<void> => {
    wentToSettings.current = await openNotificationSettings()
  }

  const turnOff = async (): Promise<void> => {
    setBusy(true)
    try {
      // The alarm is still on the phone if this fails, so the switch stays on and says why
      // it did not move (64 in the list after 1.6.7).
      try {
        await disableReminder()
      } catch {
        showToast('Daylo could not turn off the reminder on this phone', 'error')
        return
      }
      setFailure(null)
      setReminder(false, hour, minute)
      // Already marked when it was turned on here, except on a copy that turned it on
      // before that was kept.
      markOffered()
    } finally {
      setBusy(false)
    }
  }

  // While it is on, a new time is scheduled the moment it is picked: the time picker's own
  // OK is the confirmation, and there is nothing left to press. While it is off, the time
  // is only remembered, because there is nothing to reschedule.
  const changeTime = (nextHour: number, nextMinute: number): void => {
    // Said out loud, because the offer needs to know: a time somebody picked is not the
    // time we would have suggested, and proposing our own over theirs would be asking a
    // question they have already answered.
    markChosen()
    if (enabled) {
      void turnOn(nextHour, nextMinute)
      return
    }
    setReminder(false, nextHour, nextMinute)
  }

  // Nothing is awaited beyond the screen opening, and nothing is re-asked here: whatever
  // the person decides over there arrives through the effect above when they come back.
  const askForTime = async (): Promise<void> => {
    // The screen it opens does not list a build that does not ask for the permission, and
    // until the phone has answered there is no knowing which build this is.
    if (answer !== 'denied' && answer !== 'exact') return
    await askForExactAlarms()
  }

  return {
    enabled,
    hour,
    minute,
    at: formatReminderTime(hour, minute),
    busy,
    failure,
    punctuality: answer ?? 'unknown',
    askForTime,
    notificationsBlocked: permission === 'denied',
    allowNotifications,
    turnOn,
    turnOff,
    changeTime,
  }
}
