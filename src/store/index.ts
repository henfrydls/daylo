import { create } from 'zustand'
import { persist, createJSONStorage, type StateStorage } from 'zustand/middleware'
import type { Activity, ActivityLog } from '../types'
import type { Notice } from '../lib/notices'
import { countVisit, spendVisits } from '../lib/updatePill'
import {
  closeNews as closeNewsOf,
  countNewsVisit as countVisitOfNews,
  keptNews,
  ownNews,
  seeNews as seeNewsOf,
  startNews as startNewsFor,
} from '../lib/news'
import { THIS_VERSION } from '../lib/whatsNew'
import { formatDate, generateId, parseDateString } from '../lib/dates'
import { DEFAULT_DONE_COLOR, firstFreeColor } from '../lib/colors'
import { activityFault, isPlainObject, isValidDateFormat, logFault } from '../lib/recordShape'
import { earliest, oldestDone } from '../lib/firstDay'
import { mergeData } from '../lib/dataExport'
import { todayShown } from '../lib/today'
import { DEFAULT_WEEK_START, type WeekStart } from '../lib/weekStart'
// Import estatico a proposito: SaveNotice.tsx ya importa este modulo de forma estatica
// (por COULD_NOT_SAVE), asi que un import() dinamico aqui no partiria el bundle -- solo
// retrasaria el aviso.
import { useSaveNotice } from './saveNotice'
import { useRescueStore, whatIsOnDisk } from './rescue'

/**
 * Where everything lives. Named rather than written twice: the rescue path reads the same
 * key straight off the disk, and two spellings of it would mean the screen that hands back
 * your data could hand back somebody else's nothing.
 */
export const STORAGE_KEY = 'simple-calendar-storage'

/**
 * The version of what this build writes. 0, which is also zustand's default.
 *
 * A value stored under any other version, older or newer, is refused by `migrate` below
 * and goes to the rescue screen: this build does not know what it holds, so it neither
 * opens it nor writes over it.
 */
export const PERSIST_VERSION = 0

/**
 * Whether what is on the disk, which did not open as a state, has anything to lose (#221).
 *
 * - Bytes that are not JSON at all: yes. A truncated value can have every day in it.
 * - JSON with a non-empty `activities` or `logs`, at the top or under `state`: yes.
 * - `checkinEnabled: false`, at the top or under `state`: yes. The person turned the
 *   check-in off, and opening this as a new installation would turn it back on against
 *   what they chose.
 * - Anything else, such as `null`, `{}` or `{"state":null}`: no. Opening it as a new
 *   installation loses nothing, and the rescue screen would say there is data where there
 *   is none, on every launch, with no way past it.
 */
export function worthRescuing(raw: string | null): boolean {
  if (raw === null) return false
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return true
  }
  if (typeof value !== 'object' || value === null) return false
  const top = value as Record<string, unknown>
  const state =
    typeof top.state === 'object' && top.state !== null
      ? (top.state as Record<string, unknown>)
      : {}
  const holds = (field: unknown) => Array.isArray(field) && field.length > 0
  if ([top.activities, top.logs, state.activities, state.logs].some(holds)) return true
  return top.checkinEnabled === false || state.checkinEnabled === false
}

/**
 * The looks somebody chooses in Settings: the color of a done day (#207), the place of
 * the activities button (#209) and the day the week starts on (#348). A wrong value in one
 * of these opens as the default instead of the rescue screen (#322), because a preference
 * is not worth keeping somebody from their data. Every other field this build writes is
 * checked by wrongField.
 */
export const LOOKS = ['doneColor', 'activitiesButton', 'weekStart'] as const

/**
 * The first field of a stored state that this build cannot draw, as a path such as
 * `logs[3].date`, or null when every field it reads is fine (#276).
 *
 * Valid JSON with the right keys and the wrong values used to be spread into the store as
 * it was, and the first component to read it drew a blank screen. It is the same case as
 * bytes that will not parse: Daylo cannot open it, so it goes to the rescue screen and the
 * only copy is left alone.
 *
 * It reads only what the app reads, and only what would break it:
 *
 * - `activities` and `logs`, when present, are arrays, and every row passes activityFault
 *   or logFault (src/lib/recordShape.ts), the rules an import shares. Not the import's
 *   extra limits: a copy may hold what Daylo itself wrote and an import would refuse. A
 *   log whose first fault is its date never gets here: merge drops it before asking.
 * - `reminderHour` is a whole hour, 0 to 23, and `reminderMinute` 0 to 59: they go to the
 *   notification plugin as they are.
 * - Every other field this build writes holds the type of its default, or null where
 *   null is what it holds before it is first set; `yearMode` is one of its two modes, and
 *   `checkinLastAttempt` is null or the attempt it records.
 *
 * A field that is missing is not wrong: the default fills it, which is how every older
 * version opens. Fields this build no longer reads (`reminderTickDays`,
 * `checkinNoticeSeen`, the four places) are not looked at; merge drops them. The list
 * below is written out rather than derived from the defaults, because a default of null
 * says nothing about what the field holds once set; hydration-failure.test.ts fails for
 * any field partialize writes that this does not check.
 */
function wrongField(stored: Record<string, unknown>): string | null {
  const rows = (name: string, fault: (row: unknown) => string | null): string | null => {
    const list = stored[name]
    if (list === undefined) return null
    if (!Array.isArray(list)) return name
    for (const [index, row] of list.entries()) {
      const field = fault(row)
      if (field !== null) return field === '' ? `${name}[${index}]` : `${name}[${index}].${field}`
    }
    return null
  }

  const inRows = rows('activities', activityFault) ?? rows('logs', logFault)
  if (inRows !== null) return inRows

  const within = (value: unknown, highest: number) =>
    Number.isInteger(value) && (value as number) >= 0 && (value as number) <= highest
  if (stored.reminderHour !== undefined && !within(stored.reminderHour, 23)) return 'reminderHour'
  if (stored.reminderMinute !== undefined && !within(stored.reminderMinute, 59)) {
    return 'reminderMinute'
  }

  const kinds: Record<string, 'boolean' | 'number' | 'string or null'> = {
    reminderEnabled: 'boolean',
    reminderOffered: 'boolean',
    reminderTimeChosen: 'boolean',
    reminderLastTickDay: 'string or null',
    reminderOfferDismissals: 'number',
    reminderOfferDismissedOn: 'string or null',
    firstOpenedAt: 'string or null',
    firstDayKept: 'string or null',
    feedbackInviteSeen: 'boolean',
    storeReviewOffered: 'boolean',
    checkinEnabled: 'boolean',
    checkinId: 'string or null',
    updateNoticeSeenFor: 'string or null',
    updateNoticeVisits: 'number',
    lastVersionRan: 'string or null',
    updatesEnabled: 'boolean',
  }
  for (const [field, kind] of Object.entries(kinds)) {
    const value = stored[field]
    if (value === undefined) continue
    if (kind === 'string or null') {
      if (value !== null && typeof value !== 'string') return field
    } else if (typeof value !== kind) {
      return field
    }
  }

  if (
    stored.yearMode !== undefined &&
    stored.yearMode !== 'all' &&
    stored.yearMode !== 'byActivity'
  ) {
    return 'yearMode'
  }

  const attempt = stored.checkinLastAttempt
  if (attempt !== undefined && attempt !== null) {
    if (
      !isPlainObject(attempt) ||
      typeof attempt.date !== 'string' ||
      typeof attempt.at !== 'string' ||
      typeof attempt.ok !== 'boolean'
    ) {
      return 'checkinLastAttempt'
    }
  }

  return null
}

/**
 * What Daylo says when the disk refuses a write. Agreed word for word: it is the one
 * moment Daylo knows it is about to lose something and can still prevent it, because what
 * was not written is still in memory and Export still works. Shortened in #323 so the card
 * keeps clear of the Activities button: the card's link, "Export a backup", finishes it.
 */
export const COULD_NOT_SAVE = 'Daylo could not save your last changes.'

/**
 * How long a closed notice about failed writes stays closed while the writes go on failing,
 * counted from when it closed: by the person, or by itself after its ten seconds (#330),
 * which is the same close. Once per tap would bury the screen; never again would leave
 * somebody losing changes all day because one notice closed in the morning.
 */
const SAY_IT_AGAIN_AFTER_MS = 5 * 60_000

type ViewType = 'year' | 'month'
type ViewTransitionDirection = 'drill-down' | 'drill-up' | null

/** Set by the storage adapter below to its own flush, once it exists. */
let flushPending: () => void = () => {}

/**
 * Write now what the store is still holding back, the same flush that runs when the page
 * is hidden or goes. For a copy taken while something is wrong: a day ticked a moment
 * before is in memory for up to a second, and a copy read off the disk alone would miss it.
 */
export function flushPendingWrite(): void {
  flushPending()
}

// Deferred localStorage adapter for optimistic UI
// UI updates immediately, persistence happens during idle time
const createDeferredStorage = (): StateStorage => {
  let pendingWrite: string | null = null
  let pendingKey: string | null = null
  let scheduledWrite: ReturnType<typeof setTimeout> | number | null = null
  let useIdleCallback = false
  // Whether this adapter put the notice about failed writes on the screen and it is still
  // there. The card itself is drawn by App, from useSaveNotice.
  let noticeUp = false
  // When the person closed it, during a run of failures. Null when there is no run: before
  // the first failure, and again after any write that goes through.
  let noticeClosedAt: number | null = null
  let stopWatchingNotice: (() => void) | null = null

  const stopWatching = () => {
    stopWatchingNotice?.()
    stopWatchingNotice = null
  }

  const showNotice = () => {
    noticeClosedAt = null
    noticeUp = true
    useSaveNotice.getState().show()
    // Watched so that the five minutes start when it goes, which is when the person closed
    // it: nothing else takes it down while the writes keep failing.
    stopWatchingNotice = useSaveNotice.subscribe((state) => {
      if (noticeUp && !state.up) {
        noticeUp = false
        noticeClosedAt = Date.now()
        stopWatching()
      }
    })
  }

  // Check if requestIdleCallback is available (browser environment)
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    useIdleCallback = true
  }

  const cancelScheduledWrite = () => {
    if (scheduledWrite !== null) {
      if (useIdleCallback) {
        window.cancelIdleCallback(scheduledWrite as number)
      } else {
        clearTimeout(scheduledWrite as ReturnType<typeof setTimeout>)
      }
      scheduledWrite = null
    }
  }

  // The rescue screen came up: whatever was waiting to be written is dropped, not written
  // later. It was queued before anything knew the disk held something this build could
  // not read, and the flushes on idle, pagehide and visibilitychange would otherwise
  // still put it there.
  useRescueStore.subscribe((state) => {
    if (state.failure !== null) {
      pendingWrite = null
      pendingKey = null
      cancelScheduledWrite()
    }
  })

  const flushWrite = (key: string) => {
    if (useRescueStore.getState().failure !== null) {
      pendingWrite = null
      pendingKey = null
      scheduledWrite = null
      return
    }
    if (pendingWrite !== null) {
      try {
        localStorage.setItem(key, pendingWrite)
        // The pending value is only dropped once it has really been written. If the write
        // fails it is kept, so the next flush tries it again.
        pendingWrite = null
        pendingKey = null
        // The disk works again: a notice still asking for a backup is no longer true, and
        // if it fails after this, that is news, and is said again.
        stopWatching()
        if (noticeUp) useSaveNotice.getState().close()
        noticeUp = false
        noticeClosedAt = null
        // The run is over. A session it was only holding (see freeTheSaveNotice) is free.
        const { failing, heldForFailing, up } = useSaveNotice.getState()
        if (failing) {
          useSaveNotice.setState(
            heldForFailing && !up
              ? { failing: false, heldForFailing: false, shown: false }
              : { failing: false }
          )
        }
      } catch (error) {
        // Not swallowed: losing data without a word is the worst thing an app can do when
        // its whole case is that your data is yours.
        console.error('[Daylo] Could not save changes to localStorage:', error)
        if (!useSaveNotice.getState().failing) useSaveNotice.setState({ failing: true })
        // Once per run of failures, not once per tap: every tap is another write. Never a
        // second copy over one still on the screen. Again if the person closed it and the
        // writes still fail five minutes after they did. A clock put back since then makes
        // the time negative, and that counts as long enough: otherwise the notice would
        // stay quiet for as long as the clock moved.
        const sinceClosed = noticeClosedAt === null ? null : Date.now() - noticeClosedAt
        const closedLongEnough =
          sinceClosed === null || sinceClosed < 0 || sinceClosed >= SAY_IT_AGAIN_AFTER_MS
        if (!noticeUp && closedLongEnough) showNotice()
      }
    }
    scheduledWrite = null
  }

  // Red de seguridad: al ocultarse o cerrarse la app hay que escribir YA, sincronicamente.
  // Sin esto, un cierre dentro de la ventana del idle callback pierde el ultimo cambio, que
  // es justo el flujo principal (abrir, marcar el dia, cerrar). En el WebView de Android
  // 'beforeunload' no es fiable; 'pagehide' y visibilitychange->hidden si llegan.
  if (typeof window !== 'undefined') {
    const flushNow = () => {
      if (pendingWrite !== null && pendingKey !== null) {
        cancelScheduledWrite()
        flushWrite(pendingKey)
      }
    }
    flushPending = flushNow
    window.addEventListener('pagehide', flushNow)
    window.addEventListener('visibilitychange', () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        flushNow()
      }
    })
  }

  return {
    getItem: (name: string): string | null => {
      // If we have a pending write, return that value for consistency
      if (pendingWrite !== null) {
        return pendingWrite
      }
      return localStorage.getItem(name)
    },
    setItem: (name: string, value: string): void => {
      // Nothing is written while the rescue screen is up. Whatever is on the disk is the
      // only copy, and hooks still run behind that screen: the new day at midnight calls
      // set(), and persist turns every set() into a write here. Dropping it at the one
      // door every write goes through covers that and anything added later.
      if (useRescueStore.getState().failure !== null) return
      pendingWrite = value
      pendingKey = name

      // Cancel any existing scheduled write
      cancelScheduledWrite()

      // The deferral coalesces writes to localStorage. Durability does not depend on this
      // window but on the 'pagehide' and visibilitychange flush above, so it can be
      // generous. With a short one every navigation tap (another month, the other view, a
      // day) ends in a write of its own: persist writes on every set(), even one that only
      // changes fields partialize leaves out.
      //
      // Ojo: esto NO ahorra serializacion. createJSONStorage hace el JSON.stringify de
      // forma sincrona en cada set(), antes de llamar a este adaptador; lo que se
      // coalesce es la escritura en disco, nada mas.
      if (useIdleCallback) {
        scheduledWrite = window.requestIdleCallback(() => flushWrite(name), { timeout: 1000 })
      } else {
        // Fallback for browsers without requestIdleCallback or Node.js
        scheduledWrite = setTimeout(() => flushWrite(name), 0)
      }
    },
    removeItem: (name: string): void => {
      if (useRescueStore.getState().failure !== null) return
      pendingWrite = null
      pendingKey = null
      cancelScheduledWrite()
      localStorage.removeItem(name)
    },
  }
}

/**
 * What a tick tells the reminder offer: this session has one, and today, by the phone and
 * not by the log's date, is the last day with one.
 */
const aTickToday = (): Partial<CalendarState> => ({
  _tickedThisSession: true,
  reminderLastTickDay: formatDate(new Date()),
})

export type ButtonPlace = 'top' | 'floating'

/** The place the stored word names, or the top for a word this build does not know. */
export function buttonPlace(stored: string): ButtonPlace {
  return stored === 'floating' ? 'floating' : 'top'
}

interface CalendarState {
  activities: Activity[]
  logs: ActivityLog[]
  selectedYear: number
  selectedDate: string | null
  currentView: ViewType
  /**
   * How the year reads: everything in one heatmap, or a row per activity. Persisted,
   * because somebody who prefers one should not have to say so after every reload.
   */
  yearMode: 'all' | 'byActivity'
  /**
   * What a completed day is filled with in the month (#207): an id from DONE_COLORS, one
   * of which is 'none'. A string and not the union, because a copy written by a later
   * build may hold an id this one does not know, and doneColor() draws that as green.
   */
  doneColor: string
  setDoneColor: (id: string) => void
  /**
   * Where the button that opens the activities is on a screen with no sidebar (#209):
   * 'top', in the bar beside Year and Month, or 'floating', the round one in the corner.
   * A string and not the union, because a copy written by a later build may hold a place
   * this one does not know, and buttonPlace() reads that as the top.
   */
  activitiesButton: string
  setActivitiesButton: (place: ButtonPlace) => void
  /**
   * The day the week starts on (#348): 'sunday' or 'monday'. A string and not the union,
   * for the same reason as the two above: weekStartsOn() reads a word it does not know as
   * Sunday, and the word stays until somebody chooses.
   */
  weekStart: string
  setWeekStart: (day: WeekStart) => void
  selectedMonth: number
  _hasHydrated: boolean
  _viewTransitionDirection: ViewTransitionDirection

  /**
   * The daily reminder. Off until asked for, and only ever on Android: the setting is
   * hidden everywhere else. reminderOffered records that the one-time question has been
   * put, so that saying "not now" is not re-asked on the next activity, or the one after.
   */
  reminderEnabled: boolean
  reminderHour: number
  reminderMinute: number
  reminderOffered: boolean
  /**
   * The last day, by the phone's calendar, somebody ticked something on (1.6). Recorded
   * when the tick happens, not read from the logs: a log's date is the day it is for, so
   * filling in yesterday, or importing a year, would otherwise look like coming back.
   * Unticking does not count. A close of the reminder offer without an answer is put off
   * until this is a later day.
   *
   * There used to be a count of such days beside it, `reminderTickDays`, for an offer that
   * waited for the second one. The offer no longer waits, and the count went. No released
   * version stored it; a copy that did loses it on the way in, in merge.
   */
  reminderLastTickDay: string | null
  /**
   * How many times the offer was closed without an answer (tapping beside it, or back),
   * and the day of the last time. Closing it puts it off until a later day with a tick;
   * the third time counts as an answer.
   */
  reminderOfferDismissals: number
  reminderOfferDismissedOn: string | null
  /**
   * Whether the time came from the person rather than from us.
   *
   * The offer proposes the next hour on the hour, which is right for somebody who has
   * never thought about it and wrong for somebody who went into Settings and picked one
   * before the offer was ever put. This is how those two are told apart.
   */
  reminderTimeChosen: boolean

  /**
   * The first day this installation was opened, local, `YYYY-MM-DD`. Written once and
   * never again, so it says how long the app has been on this device rather than how
   * recently it was used. Somebody updating from 1.2 gets the day they updated, which is
   * the earliest thing that can honestly be said about them.
   *
   * It answers two different questions and on purpose: for the check-in it is about this
   * installation, and for the invitation it is one half of "how long has this person
   * lived with Daylo", the other half being the oldest record they hold.
   */
  firstOpenedAt: string | null
  /**
   * The earliest day done, `YYYY-MM-DD`, among records this installation has let go of:
   * those of a deleted activity, and everything an import replaced. Null until that has
   * happened.
   *
   * The person's first day (lib/firstDay, personFirstDay) is the earliest of
   * firstOpenedAt, the days done in the records held, and this. Without it, deleting the
   * activity that held the oldest record moved the first day forward, and a month that
   * history had not touched became a partial one, its figure jumping. Records coming in,
   * ticked or imported, are read where they are, so this is only ever lowered when records
   * go.
   *
   * Unticking is not records going and does not write this: it is the person saying the
   * day was not done, so unticking the oldest day done DOES move the first day forward.
   *
   * Never cleared. An old tick by mistake on an activity since deleted, or a wrong backup
   * that was then replaced, keeps the first day back for good. Accepted: erring towards a
   * whole month, which is what every month was before, beats old figures changing.
   *
   * Not in a backup, like firstOpenedAt: it describes this installation. Not read by the
   * check-in or the invitation either, so neither changes.
   */
  firstDayKept: string | null
  /** Whether the invitation to write has been put. One invitation, not one drawing. */
  feedbackInviteSeen: boolean
  /**
   * Whether this copy has already been pointed at the Microsoft Store's own rating.
   * Once per installation: a second ask is nagging, and the first one was either taken
   * or deliberately ignored.
   */
  storeReviewOffered: boolean

  /**
   * Whether the check-in is on. On from the first launch of a new installation, off for
   * anybody updating from a version that promised the app sent nothing.
   */
  checkinEnabled: boolean
  /**
   * The random number this installation uses, made here and tied to nothing. It exists
   * only while the check-in is on: turning it off deletes it, and turning it on again
   * makes a new one, so the two seasons cannot be joined by anyone, us included.
   */
  checkinId: string | null
  /**
   * The last time Daylo tried to send, whether or not it arrived. It is what keeps
   * "once a day at most" true across launches, and what the settings sheet reports.
   * There is no queue behind it: a try is recorded and the day is spent.
   */
  checkinLastAttempt: { date: string; at: string; ok: boolean } | null

  /**
   * Whether anything was ticked or unticked in this session. Not persisted: it exists so
   * the invitation can appear while the day sheet still covers the screen, and a session
   * that has not touched a day has not opened that sheet. It lasts the whole process on
   * purpose and does not follow the session of notices: the gate was lowered in #79.
   */
  _loggedThisSession: boolean
  /**
   * Whether something was ticked, not unticked, in this session of notices: a new day or
   * coming back after half an hour away starts it again (lib/notices.ts). The reminder
   * offer waits for it: the question is about the moment somebody has just logged.
   */
  _tickedThisSession: boolean
  /** The reminder offer was closed in this session, answered or not. Not persisted. */
  _reminderOfferClosed: boolean
  /**
   * The daily reminder was tapped and today's sheet has not been opened for it yet. Not
   * persisted: a tap is answered in the session it happened in. See useReminderOpensToday.
   */
  _openTodayAsked: boolean
  /**
   * The notice that has had this session, of the ones that take it here (lib/notices.ts),
   * or null. Not persisted. Once one has it, nothing else puts itself until the next
   * session: a new day, or coming back after half an hour away (#326).
   */
  _offerThisSession: Notice | null
  /**
   * Which visit of this launch it is, counted from 0: a new day or coming back after half
   * an hour away starts the next one, the same moments that start a session of notices.
   * Not persisted, because a launch is a new visit. What the update pill and the pill
   * that says what changed count their visits by (#325).
   */
  _visit: number
  /**
   * The visit the update pill's count last went up in, or null. Not persisted: see
   * lib/updatePill.ts.
   */
  _updateNoticeCountedIn: number | null
  /**
   * The visit the what's new pill's count last went up in, or null. Not persisted: see
   * lib/news.ts.
   */
  _newsCountedIn: number | null
  /**
   * What the stored state says about the check-in, decided once while hydrating and not
   * persisted:
   *
   *   'new'      nothing was stored at all, so this is a new installation
   *   'update'   something was stored, from before the check-in existed
   *   'decided'  something was stored and it carries a decision to respect
   *
   * The difference matters because the default is not the same for everybody. A new
   * installation starts with the check-in on. Somebody updating installed Daylo under "it
   * sends nothing anywhere", and that promise is not withdrawn behind their back: they
   * stay off. Either way the switch, and what it sends, are in the menu.
   */
  _checkinStart: 'new' | 'update' | 'decided'
  /**
   * Whether the question has been put in this session. Not persisted, and it is here
   * because putting the question is what spends it, so the condition that opened it
   * answers no a moment later and would close it again.
   */
  _feedbackAsked: boolean
  /**
   * The version the update pill in the header has been said for, or null (#325). Persisted,
   * and by version: the pill is in the header for three visits per version, so a newer
   * version starts again at the first. See lib/updatePill.ts.
   */
  updateNoticeSeenFor: string | null
  /** The visits the pill has been in the header for that version. Persisted. */
  updateNoticeVisits: number
  /**
   * The version of Daylo that last ran here, or null for a copy that has only ever run
   * versions from before this was kept (1.6.2 and older). Persisted. It is what tells a
   * copy that has just been updated from one that is simply being opened again (#194).
   */
  lastVersionRan: string | null
  /**
   * What the visual what's new keeps here (lib/news.ts): the version it counts, the visits
   * its pill has had, whether that pill is closed, and the marks in place already seen.
   * Persisted. Typed as unknown on purpose: news from a newer version than this one is kept
   * and written back as it is, whatever it holds. Read it through ownNews(). Never sent.
   */
  news: unknown
  /**
   * Whether Daylo asks GitHub about newer versions. On by default, and that default is
   * the decision: the alternative needed a line offering to turn it on, which is the kind
   * of line this app was told not to have.
   */
  updatesEnabled: boolean

  // Activity actions
  /**
   * Without a color, the activity gets the first one nobody wears yet, the same one the
   * forms offer. The rule lives here so that any way of making an activity follows it.
   */
  addActivity: (name: string, color?: string) => void
  updateActivity: (id: string, updates: Partial<Pick<Activity, 'name' | 'color'>>) => void
  deleteActivity: (id: string) => void
  /**
   * Puts back an activity deleted a moment ago, with its days, where it was in the list.
   * Does nothing if an activity with that id is there again. See undoDelete.
   *
   * The first day moves from `firstDay.from` to `firstDay.to`, which undoDelete works out
   * from every deletion still standing: with two waiting, the one put back is not the only
   * one that kept a day. Left alone if it is no longer `from`, because then something else
   * (an import) has moved it since, and that is not this Undo's to take back.
   */
  restoreActivity: (
    removed: RemovedActivity,
    firstDay: { from: string | null; to: string | null }
  ) => void
  /**
   * Import's "replace": these activities and records instead of all of them. Keeps the
   * earliest day done of what it replaces in firstDayKept.
   */
  replaceRecords: (activities: Activity[], logs: ActivityLog[]) => void
  /**
   * Import's "merge" (mergeData: nothing already there is added twice). Nothing goes, so
   * firstDayKept is not touched; it is here so every import goes through the store.
   */
  mergeRecords: (activities: Activity[], logs: ActivityLog[]) => void

  // Log actions
  toggleLog: (activityId: string, date: string) => void
  updateLogNotes: (logId: string, notes: string) => void

  // Navigation
  setSelectedYear: (year: number) => void
  setSelectedDate: (date: string | null) => void
  /** The reminder was tapped: today's sheet is owed. */
  askToOpenToday: () => void
  /** Open the sheet for `day`, with its month behind it, and mark the tap answered. */
  openToday: (day: string) => void
  setCurrentView: (view: ViewType, direction?: ViewTransitionDirection) => void
  setYearMode: (mode: 'all' | 'byActivity') => void
  setSelectedMonth: (month: number) => void
  navigateToMonth: (year: number, month: number) => void
  /**
   * The day changed with the app open: Month, on the month that holds it, with no sheet.
   * Given the day that was applied, `YYYY-MM-DD`, so there is one answer to what it is,
   * and the notice still on screen, which keeps the new session of notices (#326).
   */
  startNewDay: (day: string, stillUp?: Notice | null) => void

  // Reminder
  setReminder: (enabled: boolean, hour?: number, minute?: number) => void
  markReminderOffered: () => void
  /** Closed without an answer on `day`: put off, and spent the third time. */
  dismissReminderOffer: (day: string) => void
  /** Closed after an answer: gone for this session, and the answer is recorded elsewhere. */
  closeReminderOffer: () => void
  markReminderTimeChosen: () => void
  /** Records the first day, once. Called when the store finishes hydrating. */
  markOpened: () => void
  markFeedbackInviteSeen: () => void
  markStoreReviewOffered: () => void
  /** The question was put. Spends it for good and keeps it open for this session. */
  markFeedbackAsked: () => void
  /** The update pill for this version is in the header in this visit (#325). */
  countUpdateNoticeVisit: (version: string) => void
  /** This version was taken from here: the pill does not come back for it (#325). */
  spendUpdateNotice: (version: string) => void
  /** This version has run here (#194). */
  markVersionRan: (version: string) => void
  /** The first launch after an update: this version's news start, unless they have. */
  startNews: () => void
  /** The what's new pill was in the header, and counted, in this visit. */
  countNewsVisit: () => void
  /** The what's new pill is closed for good in this version. */
  closeNews: () => void
  /** A mark in place was seen or used: it does not come back in this version. */
  seeNews: (id: string) => void
  setUpdatesEnabled: (enabled: boolean) => void
  /** Takes this session's notice, if nobody has taken it. */
  claimOffer: (kind: Notice) => void
  /**
   * A new session of notices: the day changed, or somebody came back after half an hour
   * away (lib/notices.ts). It belongs to the notice still on screen, if one is; whatever
   * else had the last one gives it up. The reminder offer waits for a tick in this one.
   */
  startNoticeSession: (stillUp?: Notice | null) => void

  // Check-in
  /** The switch and the number together, because they are one fact. */
  setCheckin: (enabled: boolean, id: string | null) => void
  recordCheckinAttempt: (date: string, at: string, ok: boolean) => void

  // Hydration
  setHasHydrated: (value: boolean) => void

  // Helpers
  getLogsForDate: (date: string) => ActivityLog[]
  getLogsForActivity: (activityId: string) => ActivityLog[]
}

/** What a deletion took, kept in memory for as long as Undo is offered (see undoDelete). */
export interface RemovedActivity {
  activity: Activity
  /**
   * The ids around it in the list when it went, nearest first. Its place is found from its
   * neighbours rather than from a number: with two deletions waiting, each number counts a
   * list without the other, and putting one back moves the other's place.
   */
  after: string[]
  before: string[]
  logs: ActivityLog[]
}

/**
 * Where a removed activity goes back among these ids: just before the nearest one that came
 * after it and is still there, or else just after the nearest one that came before it, or
 * else first.
 */
export function placeFor(removed: RemovedActivity, ids: string[]): number {
  for (const id of removed.after) {
    const at = ids.indexOf(id)
    if (at !== -1) return at
  }
  for (const id of removed.before) {
    const at = ids.indexOf(id)
    if (at !== -1) return at + 1
  }
  return 0
}

const OPENED_AT = new Date()

/**
 * Where somebody is, as opposed to what they have. None of these is written to disk, and
 * merge drops each of them on the way in, because every copy installed before 1.5.3 has
 * them stored. One list for both halves, so the next place added to the store cannot be
 * left out of one of them; `src/store/open-on-today.test.ts` checks both against it.
 */
export const WHERE_SOMEBODY_IS = [
  'selectedDate',
  'selectedMonth',
  'selectedYear',
  'currentView',
] as const satisfies readonly (keyof CalendarState)[]

/**
 * What a new session of notices starts from (lib/notices.ts, #326): it belongs to the
 * notice still on screen, if one is, in the same set, and nothing has been ticked in it,
 * so the reminder offer waits for the next tick.
 */
const aNewSessionOfNotices = (
  stillUp: Notice | null,
  state: CalendarState
): Partial<CalendarState> => ({
  _offerThisSession: stillUp,
  _tickedThisSession: false,
  _visit: state._visit + 1,
})

/**
 * The card that says a write failed holds the session for as long as it has been up in it
 * (#225, #326). A new session lets go of it, unless it is still on screen or the writes
 * still fail: closed, it comes back five minutes later while they do, and the session stays
 * its own until then rather than going to a notice it would then talk over. Held for that
 * alone, it is given back by the first write that goes through.
 */
function freeTheSaveNotice() {
  const { up, failing, shown } = useSaveNotice.getState()
  if (up) return
  // Held only for the run: the write that ends it lets go, even if that write comes after
  // the session started, as the one queued by the session's own change does.
  if (failing) useSaveNotice.setState({ heldForFailing: shown })
  else useSaveNotice.setState({ shown: false, heldForFailing: false })
}

export const useCalendarStore = create<CalendarState>()(
  persist(
    (set, get) => ({
      activities: [],
      logs: [],
      // One reading of the clock for both, so a store built in the last instant of
      // December cannot come up with this year's December's month and next year's year.
      selectedYear: OPENED_AT.getFullYear(),
      selectedDate: null,
      // Month, everywhere. The year view answers "how did the year go"; the month view is
      // where a person ticks today off, which is what they open the app to do. This used
      // to depend on the window being narrower than 640px, so the same person got a
      // different first screen on their phone and on their laptop.
      //
      // And every launch sees it, not only a fresh install. The view used to be kept, on
      // the grounds that some people chose the year on purpose; what it did in practice was
      // bring back to the year anybody who had tapped Year once, or swiped sideways on a
      // phone without meaning to, where there is no Today bar and no obvious way to tick
      // today off. The year is one tap away for whoever wants it.
      currentView: 'month' as ViewType,
      yearMode: 'all' as const,
      doneColor: DEFAULT_DONE_COLOR,
      activitiesButton: 'top',
      weekStart: DEFAULT_WEEK_START,
      selectedMonth: OPENED_AT.getMonth(),
      _hasHydrated: false,
      _viewTransitionDirection: null as ViewTransitionDirection,

      reminderEnabled: false,
      // Nine in the evening: late enough that the day has happened, early enough not to
      // land after somebody has gone to sleep.
      reminderHour: 21,
      reminderMinute: 0,
      reminderOffered: false,
      reminderTimeChosen: false,
      reminderLastTickDay: null,
      reminderOfferDismissals: 0,
      reminderOfferDismissedOn: null,

      firstOpenedAt: null,
      firstDayKept: null,
      feedbackInviteSeen: false,
      storeReviewOffered: false,
      checkinEnabled: false,
      checkinId: null,
      checkinLastAttempt: null,
      _loggedThisSession: false,
      _tickedThisSession: false,
      _reminderOfferClosed: false,
      _openTodayAsked: false,
      _offerThisSession: null,
      _visit: 0,
      _updateNoticeCountedIn: null,
      _newsCountedIn: null,
      // Nothing stored is what a new installation looks like: merge is only called when
      // there is something to merge.
      _checkinStart: 'new',
      _feedbackAsked: false,
      updateNoticeSeenFor: null,
      updateNoticeVisits: 0,
      lastVersionRan: null,
      news: null,
      updatesEnabled: true,

      setReminder: (enabled, hour, minute) =>
        set((state) => ({
          reminderEnabled: enabled,
          reminderHour: hour ?? state.reminderHour,
          reminderMinute: minute ?? state.reminderMinute,
        })),

      markReminderOffered: () => set({ reminderOffered: true }),
      dismissReminderOffer: (day) =>
        set((state) => {
          const dismissals = state.reminderOfferDismissals + 1
          return {
            reminderOfferDismissals: dismissals,
            reminderOfferDismissedOn: day,
            _reminderOfferClosed: true,
            ...(dismissals >= 3 ? { reminderOffered: true } : {}),
          }
        }),
      closeReminderOffer: () => set({ _reminderOfferClosed: true }),

      markReminderTimeChosen: () => set({ reminderTimeChosen: true }),

      // Once, and never again: the second call has to be a no-op or the field would mean
      // "the last day the app was opened", which is a different fact and not the one
      // anything here asks for.
      markOpened: () =>
        set((state) =>
          state.firstOpenedAt === null ? { firstOpenedAt: formatDate(new Date()) } : {}
        ),

      markFeedbackInviteSeen: () => set({ feedbackInviteSeen: true }),

      markStoreReviewOffered: () => set({ storeReviewOffered: true }),

      markFeedbackAsked: () => set({ feedbackInviteSeen: true, _feedbackAsked: true }),

      countUpdateNoticeVisit: (version) => set((state) => countVisit(version, state)),

      spendUpdateNotice: (version) => set(spendVisits(version)),
      markVersionRan: (version) => set({ lastVersionRan: version }),

      startNews: () =>
        set((state) => {
          const news = startNewsFor(state.news, THIS_VERSION)
          return news === state.news ? {} : { news }
        }),

      countNewsVisit: () =>
        set((state) => {
          const own = ownNews(state.news, THIS_VERSION)
          const counted = own && countVisitOfNews(own, state._newsCountedIn, state._visit)
          return counted ? { news: counted.news, _newsCountedIn: counted.countedIn } : {}
        }),

      closeNews: () =>
        set((state) => {
          const own = ownNews(state.news, THIS_VERSION)
          return own && !own.done ? { news: closeNewsOf(own) } : {}
        }),

      seeNews: (id) =>
        set((state) => {
          const own = ownNews(state.news, THIS_VERSION)
          if (!own) return {}
          const seen = seeNewsOf(own, id)
          return seen === own ? {} : { news: seen }
        }),

      setUpdatesEnabled: (enabled) => set({ updatesEnabled: enabled }),

      claimOffer: (kind) =>
        set((state) => (state._offerThisSession === null ? { _offerThisSession: kind } : {})),

      startNoticeSession: (stillUp = null) => {
        set((state) => aNewSessionOfNotices(stillUp, state))
        freeTheSaveNotice()
      },

      // Off clears everything the season produced, in the same set as the switch itself:
      // there is no instant in which the check-in is off and the number it was using is
      // still on disk, and none in which Daylo remembers when it last spoke to a server
      // it is no longer speaking to.
      setCheckin: (enabled, id) =>
        set(
          enabled
            ? { checkinEnabled: true, checkinId: id }
            : { checkinEnabled: false, checkinId: null, checkinLastAttempt: null }
        ),

      recordCheckinAttempt: (date, at, ok) => set({ checkinLastAttempt: { date, at, ok } }),

      setHasHydrated: (value: boolean) => set({ _hasHydrated: value }),

      addActivity: (name, color) => {
        const now = new Date().toISOString()
        const newActivity: Activity = {
          id: generateId(),
          name,
          color: color ?? firstFreeColor(get().activities.map((a) => a.color)),
          createdAt: now,
          updatedAt: now,
        }
        set((state) => ({
          activities: [...state.activities, newActivity],
        }))
      },

      updateActivity: (id, updates) => {
        set((state) => ({
          activities: state.activities.map((activity) =>
            activity.id === id
              ? { ...activity, ...updates, updatedAt: new Date().toISOString() }
              : activity
          ),
        }))
      },

      deleteActivity: (id) => {
        set((state) => ({
          activities: state.activities.filter((a) => a.id !== id),
          logs: state.logs.filter((l) => l.activityId !== id),
          // Before they go: see firstDayKept.
          firstDayKept: earliest(
            state.firstDayKept,
            oldestDone(state.logs.filter((l) => l.activityId === id))
          ),
        }))
      },

      restoreActivity: (removed, firstDay) => {
        set((state) => {
          if (state.activities.some((a) => a.id === removed.activity.id)) return state
          const activities = [...state.activities]
          activities.splice(
            placeFor(
              removed,
              activities.map((a) => a.id)
            ),
            0,
            removed.activity
          )
          return {
            activities,
            logs: [...state.logs, ...removed.logs],
            firstDayKept: state.firstDayKept === firstDay.from ? firstDay.to : state.firstDayKept,
          }
        })
      },

      replaceRecords: (activities, logs) => {
        set((state) => ({
          activities,
          logs,
          firstDayKept: earliest(state.firstDayKept, oldestDone(state.logs)),
        }))
      },

      mergeRecords: (activities, logs) => {
        set((state) => {
          // Only the records: the count of activities joined by name is for the confirmation.
          const merged = mergeData(state.activities, state.logs, activities, logs)
          return { activities: merged.activities, logs: merged.logs }
        })
      },

      toggleLog: (activityId, date) => {
        // A day after today is left exactly as it is, whoever asks (#211): it cannot be
        // ticked, since it has not happened, and a tick an earlier version let somebody put
        // there is not taken off either, as on its sheet, where it is shown and not
        // editable. Nothing else happens: no day touched, no tick. Today is the screen's
        // (todayShown), the same day the sheet and the form decide on: the clock alone can
        // go back while the screen keeps its day, and a tick there would be dropped after
        // its box had moved. Compared as text: both are YYYY-MM-DD. Imports do not come
        // through here and keep such ticks.
        if (date > todayShown()) return
        // Nor anything that is not a day Daylo can draw: an empty date field, a year typed
        // as 26 or with five digits. Written, it stopped Daylo from opening its data the
        // next time, because the same rule (isValidDateFormat) is what a stored log is
        // read with.
        if (!isValidDateFormat(date)) return

        // Whatever else this does, the session has now touched a day, and the invitation
        // needs that. Unticking counts too: the app was used either way.
        //
        // This used to say the invitation "mounts behind the day sheet", which was true
        // of the band and stopped being true in 1.4 when the band became a dialog: a
        // dialog is drawn above the sheet, not behind it. The sentence outlived what it
        // described. App.tsx is where that is handled now, by waiting for the sheet to
        // close rather than by drawing underneath it.
        set({ _loggedThisSession: true })
        const existingLog = get().logs.find((l) => l.activityId === activityId && l.date === date)

        if (existingLog) {
          // Se opera sobre TODOS los registros de ese dia y actividad, no solo sobre el
          // que devolvio find: un dispositivo puede arrastrar duplicados de un import
          // hecho antes de que mergeData deduplicara por actividad y dia, y si el clic
          // solo tocara uno, el dia se quedaria verde despues de desmarcarlo.
          const esDeEsteDia = (l: ActivityLog) => l.activityId === activityId && l.date === date

          if (existingLog.completed) {
            // Al desmarcar, los registros sin notas se borran en vez de guardarse con
            // completed:false. Un dia desmarcado y sin contenido del usuario no
            // representa nada que quiera conservar, y cada registro cuenta contra la
            // cuota de localStorage. Los que tengan notas se conservan desmarcados: la
            // nota si es contenido suyo.
            set((state) => ({
              logs: state.logs
                .filter((l) => !(esDeEsteDia(l) && !l.notes?.trim()))
                .map((l) => (esDeEsteDia(l) ? { ...l, completed: false } : l)),
            }))
            return
          }

          // Al marcar se COLAPSA en vez de propagar. Poner completed:true en todos los
          // registros del dia haria que el heatmap contara el dia dos veces y pintara un
          // nivel que no corresponde -- el mismo defecto que este cambio arregla, pero al
          // marcar. Se marca solo el registro encontrado y se descartan los duplicados
          // sin notas; los que tengan notas se conservan como esten, porque la nota es
          // contenido del usuario.
          set((state) => ({
            logs: state.logs
              .filter((l) => !(esDeEsteDia(l) && l.id !== existingLog.id && !l.notes?.trim()))
              .map((l) => (l.id === existingLog.id ? { ...l, completed: true } : l)),
            ...aTickToday(),
          }))
        } else {
          const newLog: ActivityLog = {
            id: generateId(),
            activityId,
            date,
            completed: true,
            createdAt: new Date().toISOString(),
          }
          set((state) => ({
            logs: [...state.logs, newLog],
            ...aTickToday(),
          }))
        }
      },

      updateLogNotes: (logId, notes) => {
        set((state) => ({
          logs: state.logs.map((l) => (l.id === logId ? { ...l, notes } : l)),
        }))
      },

      setSelectedYear: (year) => set({ selectedYear: year }),
      setSelectedDate: (date) => set({ selectedDate: date }),
      askToOpenToday: () => set({ _openTodayAsked: true }),
      openToday: (day) => {
        const date = parseDateString(day)
        set({
          selectedDate: day,
          selectedYear: date.getFullYear(),
          selectedMonth: date.getMonth(),
          _openTodayAsked: false,
        })
      },
      setCurrentView: (view, direction) =>
        set({ currentView: view, _viewTransitionDirection: direction ?? null }),
      setYearMode: (mode) => set({ yearMode: mode }),
      setActivitiesButton: (place) => set({ activitiesButton: place }),
      setWeekStart: (day) => set({ weekStart: day }),
      setDoneColor: (id) => set({ doneColor: id }),

      setSelectedMonth: (month) => set({ selectedMonth: month }),
      navigateToMonth: (year, month) =>
        set({
          selectedYear: year,
          selectedMonth: month,
          currentView: 'month',
          _viewTransitionDirection: 'drill-down',
        }),

      // Where somebody was yesterday is not where they want to be today, and yesterday's
      // sheet left open would let them tick yesterday believing it was today. The new day
      // starts where opening the app starts: Month, on the month that holds today, with no
      // sheet. An app that stays alive overnight, in the background on Android or open on a
      // desktop, is not treated differently from one opened this morning. With no drill
      // animation: nobody drilled anywhere. The session flags are not touched, they pair
      // with state in App that does not start again with the day, except the ones below,
      // which pair with nothing.
      startNewDay: (day, stillUp = null) => {
        const date = parseDateString(day)
        set((state) => ({
          selectedYear: date.getFullYear(),
          selectedMonth: date.getMonth(),
          selectedDate: null,
          currentView: 'month',
          _viewTransitionDirection: null,
          // On Android the process can live for days. A reminder offer closed yesterday
          // may be asked again after a tick today; when it was closed without an answer,
          // reminderOfferDismissedOn still keeps it off for the rest of that day.
          _reminderOfferClosed: false,
          // A new day is a new session of notices (lib/notices.ts, #326).
          ...aNewSessionOfNotices(stillUp, state),
        }))
        freeTheSaveNotice()
      },

      getLogsForDate: (date) => {
        return get().logs.filter((l) => l.date === date && l.completed)
      },

      getLogsForActivity: (activityId) => {
        return get().logs.filter((l) => l.activityId === activityId && l.completed)
      },
    }),
    {
      name: STORAGE_KEY,
      version: PERSIST_VERSION,
      // Called only for a value stored under a version other than this one, older or
      // newer. There is no translation for any of them, so it refuses, and the refusal
      // reaches onRehydrateStorage with the error: the rescue screen, the bytes untouched.
      // Without a migrate zustand logs and hands merge undefined, which looks like an
      // empty storage. A version bump has to replace this with a real migration.
      migrate: (_persisted, version) => {
        throw new Error(
          `What is stored under ${STORAGE_KEY} is version ${version}, and this build reads ${PERSIST_VERSION}`
        )
      },
      storage: createJSONStorage(() => createDeferredStorage()),
      // Where somebody was is not kept, and the four missing names are the whole of this
      // decision: `selectedDate`, `selectedMonth`, `selectedYear` and `currentView`.
      //
      // Daylo is for today, and it used to open wherever it was left. Somebody who looked
      // at March in March came back in November and was shown March, with today a swipe
      // away and nothing on the screen saying so; the day sheet came back open too, over a
      // day that had stopped being the day. The view was the same kind of thing: one tap on
      // Year, or one sideways swipe on a phone, and every launch after that opened on
      // twelve cards with no Today bar. The defaults are today's month, so leaving these
      // out is the whole of the fix.
      //
      // What is kept is what is a preference rather than a place: how somebody likes the
      // year read.
      partialize: (state) => ({
        activities: state.activities,
        logs: state.logs,
        yearMode: state.yearMode,
        doneColor: state.doneColor,
        activitiesButton: state.activitiesButton,
        weekStart: state.weekStart,
        reminderEnabled: state.reminderEnabled,
        reminderHour: state.reminderHour,
        reminderTimeChosen: state.reminderTimeChosen,
        reminderMinute: state.reminderMinute,
        reminderOffered: state.reminderOffered,
        reminderLastTickDay: state.reminderLastTickDay,
        reminderOfferDismissals: state.reminderOfferDismissals,
        reminderOfferDismissedOn: state.reminderOfferDismissedOn,
        firstOpenedAt: state.firstOpenedAt,
        firstDayKept: state.firstDayKept,
        feedbackInviteSeen: state.feedbackInviteSeen,
        storeReviewOffered: state.storeReviewOffered,
        checkinEnabled: state.checkinEnabled,
        checkinId: state.checkinId,
        checkinLastAttempt: state.checkinLastAttempt,
        updateNoticeSeenFor: state.updateNoticeSeenFor,
        updateNoticeVisits: state.updateNoticeVisits,
        lastVersionRan: state.lastVersionRan,
        news: state.news,
        updatesEnabled: state.updatesEnabled,
      }),
      // The default merge would do, except that it cannot say whether a field was absent
      // or merely false: by the time anything else can look, the default has filled the
      // gap. This runs with the stored object in hand, before that happens, and it is the
      // only moment at which "this install has never been asked" is a fact rather than a
      // guess.
      //
      // It is called even when there is nothing stored, with undefined, which is not what
      // the name suggests and is worth knowing: zustand's hydrate resolves to
      // `[false, void 0]` for an empty storage and calls merge with that anyway
      // (zustand/middleware.js). Reading undefined as "stored but undecided" told a phone
      // with a freshly cleared app that it was updating, so it stayed off and said the
      // wrong line. Nothing at all is a new installation; an object without the switch is
      // an update.
      //
      // Except that undefined does not only mean nothing at all (#221). zustand also hands
      // it over for a value that parses but has no `state`. Read as a new installation,
      // that opened an empty app, and the first write of the launch put the empty state
      // over the only copy. So the disk is asked, and if what is there has anything to
      // lose (worthRescuing, above), this is "I could not read it", not "there is
      // nothing". An empty `state`, and a `state` that is not an object at all (a string,
      // a number), are read the same way: neither carries anything to merge, and the
      // second, merged as it was, became an update whose first write replaced the
      // activities and logs. A stored version this build does not know never gets here:
      // migrate refuses it first. Throwing hands it to the same path
      // as a value that will not parse: zustand calls onRehydrateStorage with the error,
      // the rescue screen comes up with the bytes untouched, and nothing is written,
      // because merge throwing means zustand never sets the state it would have saved.
      merge: (persisted, current) => {
        const empty = !isPlainObject(persisted) || Object.keys(persisted).length === 0
        if (empty) {
          const onDisk = whatIsOnDisk(() => localStorage.getItem(STORAGE_KEY))
          if (worthRescuing(onDisk.raw)) {
            throw new Error(`What is stored under ${STORAGE_KEY} does not open as a state`)
          }
          return { ...current, _checkinStart: 'new' }
        }

        // Where somebody was is dropped on the way in, not only left out on the way out.
        // Every copy already installed has these four on disk from before this change, and
        // partialize only decides what is written: without this, the first launch after
        // updating would still open on March, or on the year, and the second one would be
        // the fixed one. The fix that works on the next launch and not on this one is the
        // fix nobody sees.
        const stored = { ...(persisted as Partial<CalendarState>) }
        for (const place of WHERE_SOMEBODY_IS) delete stored[place]
        // The reminder offer's old count of days (see reminderLastTickDay). Nothing reads
        // it, and dropped here it is not written back either.
        delete (stored as Record<string, unknown>).reminderTickDays
        // Whether the line about the check-in had been shown, from when there was one
        // (1.3.0 to 1.5.x). Nothing reads it, and it never decided whether the check-in is on:
        // that is the presence of checkinEnabled, read just below.
        delete (stored as Record<string, unknown>).checkinNoticeSeen
        // The looks somebody chooses in Settings (#207, #209, #348). Any string is kept: an id
        // from a later build is drawn as the default and left as it was. Anything else is
        // dropped, so the default comes in from current (#322): a color or the place of a
        // button is not a reason to keep somebody from their data.
        // Dropped on purpose, not refused: see LOOKS.
        for (const look of LOOKS) {
          if (look in stored && typeof stored[look] !== 'string') delete stored[look]
        }
        // A log on something that is not a day: an empty date, a year typed as 26 or with
        // five digits. The form let these through from 1.6.0 to 1.6.5 (Also log for a date,
        // with the field emptied or mistyped), and one of them used to send everything to the
        // rescue screen. It is a tick on no day: nothing can be drawn for it and nothing says
        // which day it was meant for. So that one log is dropped and everything else opens;
        // the next write leaves it off the disk. Only a fault in the date: a log wrong
        // anywhere before it (id, activityId) or with a good date and something else wrong
        // is still refused below.
        if (Array.isArray(stored.logs)) {
          const onNoDay = stored.logs.flatMap((row, index) =>
            logFault(row) === 'date' ? [index] : []
          )
          if (onNoDay.length > 0) {
            console.warn(
              `[Daylo] left out ${onNoDay.length} stored log(s) on no day: logs[${onNoDay.join('], logs[')}]`
            )
            stored.logs = stored.logs.filter((_, index) => !onNoDay.includes(index))
          }
        }
        // The right keys holding values this build cannot draw (#276). Thrown for the same reason as
        // above: the rescue screen comes up, and nothing is set, so nothing is written.
        const wrong = wrongField(stored as Record<string, unknown>)
        if (wrong !== null) {
          // The one line that says why somebody is looking at the rescue screen.
          console.warn(`[Daylo] could not open the stored data: ${wrong} is not what it should be`)
          throw new Error(`What is stored under ${STORAGE_KEY} cannot be read at ${wrong}`)
        }
        // The what's new kept here (lib/news.ts): a value this build cannot read opens as no
        // news, never as the rescue screen, and one from a newer version is kept as it is.
        if ('news' in stored) {
          stored.news = keptNews(stored.news, THIS_VERSION)
        }
        return {
          ...current,
          ...stored,
          _checkinStart: 'checkinEnabled' in stored ? 'decided' : 'update',
        }
      },
      /**
       * The second argument is the one that was being dropped, and dropping it was the
       * whole of the bug.
       *
       * zustand calls this with `(undefined, error)` when hydration throws, which a
       * truncated or otherwise unparseable value in storage does, and a browser with site
       * data blocked does too. The old body was `state?.setHasHydrated(true)`: the `?.`
       * quietly swallowed exactly that case, `_hasHydrated` stayed false, and App returned
       * the loading skeleton for ever. No header, no Settings, no Export, over data still
       * sitting on the disk.
       *
       * Nothing here may touch `useCalendarStore`. This runs from inside `create()`, so
       * that const is still in its temporal dead zone and naming it would throw from the
       * handler for a failure. The rescue store is separate for that reason among others.
       *
       * And nothing here writes. A device that could not be read is the last device that
       * should be written to: whatever is there is the only copy, and the screen this
       * raises exists to get it off intact.
       */
      onRehydrateStorage: () => (state, error) => {
        if (error) {
          useRescueStore
            .getState()
            .couldNotOpen(whatIsOnDisk(() => localStorage.getItem(STORAGE_KEY)))
          return
        }
        state?.setHasHydrated(true)
      },
    }
  )
)
