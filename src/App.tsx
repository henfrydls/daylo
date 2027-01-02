import {
  useState,
  useEffect,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  lazy,
  Suspense,
  type ReactNode,
} from 'react'
import { YearView, MonthView } from './components/calendar'
import { ActivityList, QuickLog } from './components/activities'
import { StatsPanel } from './components/stats'
import {
  BottomSheet,
  BellIcon,
  GearIcon,
  MoreIcon,
  RefreshIcon,
  DropdownMenu,
  ErrorBoundary,
  ToastContainer,
  useToast,
} from './components/ui'
import { DIALOG_STAYS_FOR } from './components/ui'
import { DayScope } from './components/DayScope'
import type { DropdownMenuItem } from './components/ui'
import { AppSkeleton } from './components/skeletons'
import { DailyReminder, Settings } from './components/settings'
import { buttonPlace, useCalendarStore } from './store'
import { useRescueStore } from './store/rescue'
import { useSaveNotice } from './store/saveNotice'
import { CouldNotOpen } from './components/data/CouldNotOpen'
import { SaveNotice } from './components/data/SaveNotice'
import {
  useAnimatedPresence,
  useAppVersion,
  useCheckinFields,
  useMediaQuery,
  useOpenDialogs,
  useReminderOfferOwed,
  useReminderOpensToday,
  useRemindersAvailable,
  useUpdates,
  useViewCarousel,
} from './hooks'
import { TravelContext, useTravel } from './lib/travel'
import { onScreen } from './lib/onScreen'
import { onAndroidApp } from './lib/reminders'
import { BesideContext } from './lib/beside'
import { UpdateDot } from './components/updates/UpdateDot'
import { UpdateNotice } from './components/updates/UpdateNotice'
import { isNarration, isOffer, type Offer } from './components/updates/offers'
import { mayPutItself, type Notice } from './lib/notices'
import { UpdateSheet } from './components/updates/UpdateSheet'
import { NoticePill } from './components/updates/NoticePill'
import { WhatsNewSheet } from './components/updates/WhatsNewSheet'
import { useWhatsNew } from './hooks/useWhatsNew'
import { RELEASE_NOTE, THIS_VERSION } from './lib/whatsNew'
import { useLocal } from './whatsNew/useLocal'
import type { NewsTarget } from './whatsNew/types'
import { HeaderStreak } from './components/streak/HeaderStreak'
import { sendComment, sendRating, sendShown } from './lib/feedback'
import { FEEDBACK_MAILTO, openMailto, shouldInviteFeedback } from './lib/feedbackInvite'
import { openLink } from './lib/openLink'

/**
 * The Microsoft Store's own rating page for Daylo, opened by the Store app itself.
 *
 * `ms-windows-store:` is not one of the schemes the opener plugin allows out of the box,
 * which allows only http, https, mailto and tel. It is allowed in
 * capabilities/desktop.json, and without that entry the call is refused by the plugin
 * rather than by Windows, which looks exactly like somebody deciding not to go.
 *
 * What is allowed there is this address and nothing else, which takes one oddity: the
 * scope is matched as a glob, where `?` means any single character, so the query mark is
 * written `[?]` to mean itself. With a bare `?` the entry would also have allowed
 * `ms-windows-store://review/XProductId=...`, and a scope that is wider than the sentence
 * next to it is a sentence that stops being read.
 */
const STORE_REVIEW = 'ms-windows-store://review/?ProductId=9NJM37WMMC5Z'
import { parseDateString } from './lib/dates'
import { completedDates } from './lib/activityYear'
import { currentStreak, longestStreak } from './lib/streaks'
import { onBackAfterAway, useToday } from './lib/today'
import { sendCheckinIfDue, startCheckinOnNewInstall } from './lib/checkin'

// Lazy load modals - they are rarely used
const ExportModal = lazy(() =>
  import('./components/data/ExportModal').then((module) => ({
    default: module.ExportModal,
  }))
)
const ImportModal = lazy(() =>
  import('./components/data/ImportModal').then((module) => ({
    default: module.ImportModal,
  }))
)

// Asked for once, after a week, and never again. Loading it with everything else meant
// every session paid for a dialog almost none of them open, which is what the export and
// import modals are already lazy for.
const FeedbackRating = lazy(() =>
  import('./components/feedback/FeedbackRating').then((module) => ({
    default: module.FeedbackRating,
  }))
)

function ViewToggle() {
  const { currentView, setCurrentView } = useCalendarStore()
  // On the phone this walks the same rail a finger would, so that pressing the toggle and
  // dragging are visibly one journey. Elsewhere it is the plain change it always was.
  const travel = useTravel()
  const go = (view: 'year' | 'month') => {
    if (travel) {
      if (view === 'year') travel.toYear()
      else travel.toMonth()
      return
    }
    setCurrentView(view, view === 'year' ? 'drill-up' : 'drill-down')
  }

  return (
    <div
      className="inline-flex rounded-lg bg-gray-100 p-1"
      role="group"
      aria-label="Calendar view toggle"
    >
      <button
        onClick={() => go('year')}
        className={`
          px-3 py-2 sm:py-1.5 text-sm font-medium rounded-md transition-all duration-150
          focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1
          min-h-[44px] sm:min-h-0 min-w-[44px]
          ${
            currentView === 'year'
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-500 hover:text-gray-700'
          }
        `}
        aria-pressed={currentView === 'year'}
      >
        Year
      </button>
      <button
        onClick={() => go('month')}
        className={`
          px-3 py-2 sm:py-1.5 text-sm font-medium rounded-md transition-all duration-150
          focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1
          min-h-[44px] sm:min-h-0 min-w-[44px]
          ${
            currentView === 'month'
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-500 hover:text-gray-700'
          }
        `}
        aria-pressed={currentView === 'month'}
      >
        Month
      </button>
    </div>
  )
}

function App() {
  const hasHydrated = useCalendarStore((state) => state._hasHydrated)
  const couldNotOpen = useRescueStore((state) => state.failure)
  const { selectedDate, currentView, setCurrentView, _viewTransitionDirection } = useCalendarStore()
  const [isExportOpen, setIsExportOpen] = useState(false)
  const [isImportOpen, setIsImportOpen] = useState(false)
  // Whether each one has ever been asked for, which is what decides if it is in the page
  // at all. See where they are rendered for why it is not simply whether it is open.
  const [exportAsked, setExportAsked] = useState(false)
  const [importAsked, setImportAsked] = useState(false)
  // From Settings, and from the card that says a write failed, which opens it directly.
  const openExport = useCallback(() => {
    setExportAsked(true)
    setIsExportOpen(true)
  }, [])
  // The card that says a write failed (#225), and whether it has come up in this session.
  // It goes in front of everything else that interrupts: while it is up nothing else talks
  // over it, and after it nothing comes straight after it in the same session (#300, #326).
  const saveNoticeUp = useSaveNotice((s) => s.up)
  const saveNoticeShown = useSaveNotice((s) => s.shown)
  // The line that opened Import, so focus has somewhere to go back to. Settings passes a
  // click event, not a line, and keeps its own focus.
  const importOpener = useRef<HTMLElement | null>(null)
  // From Settings and from the first day's door, in Month or in Year. One function for the life of the app, so
  // MonthView's memo holds.
  const openImport = useCallback((opener?: unknown) => {
    importOpener.current = opener instanceof HTMLElement ? opener : null
    setImportAsked(true)
    setIsImportOpen(true)
  }, [])
  // When Import closes, focus goes back to the line if it is still there. An import that
  // filled the calendar took the line away, and with it the focus, which fell to the page:
  // the title of the view on screen was there before and is there after, so it goes there
  // instead: the month's, or the year's, which had none to go to. A
  // click that does not focus a button, as in Safari, needs the first half as much.
  useEffect(() => {
    const opener = importOpener.current
    if (isImportOpen || opener === null) return
    importOpener.current = null
    // The title of whichever view is on screen: the month's button, or the year's heading.
    const title = () => onScreen('[data-testid="month-title-button"], [data-testid="year-title"]')
    ;(opener.isConnected ? opener : title())?.focus()
  }, [isImportOpen])
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false)
  // One surface for everything there is to decide, and one flag for it. Reminders first
  // when that is what was asked for, which is the only thing the menu still chooses.
  // Where Settings opens: its top, the reminder (the menu's Daily reminder), or what a
  // version made new (the what's new sheet's Show me).
  const [settings, setSettings] = useState<'closed' | 'open' | 'reminders' | NewsTarget>('closed')
  // Whether somebody went looking for the question, and whether they have closed it. The
  // question's own number lives in the dialog, because it lives exactly as long as the
  // dialog does.
  const [askedFromMenu, setAskedFromMenu] = useState(false)
  const [questionClosed, setQuestionClosed] = useState(false)
  // Which of the header's two streak surfaces is up, if either: the sheet on a phone, or
  // the panel from 640px up. Held here and not in HeaderStreak so that a tap on the daily
  // reminder can close it (#270). One value for both, each told only about its own, because
  // the header mounts both and the hidden one must not open with the other. The feedback
  // question waits for it the way it waits for the day sheet. The reminder's offer does not
  // need this: the sheet counts itself in useOpenDialogs, which is what the offer reads.
  const [streakOpenOn, setStreakOpenOn] = useState<'sheet' | 'panel' | null>(null)
  // The sheets the pills in the header open (#325): a newer version, and what changed.
  // Only ever opened by a press on their pill.
  const [updateSheetOpen, setUpdateSheetOpen] = useState(false)
  const [whatsNewOpen, setWhatsNewOpen] = useState(false)
  // Which news its sheet says: the pill's, or this version's, from Settings' row. The same in
  // every version but one in silence carrying the last news (lib/whatsNew.ts, NEWS): its
  // pill says what 1.6.6 brought and its row what 1.6.7 does.
  const [whatsNewOfThis, setWhatsNewOfThis] = useState(false)
  // Whether DailyReminder has its offer on screen: it decides that itself, and says so.
  const [reminderOfferUp, setReminderOfferUp] = useState(false)
  const streakSheetOpen = streakOpenOn !== null
  const streakOpenChange = useMemo(
    () => ({
      sheet: (open: boolean) => setStreakOpenOn(open ? 'sheet' : null),
      panel: (open: boolean) => setStreakOpenOn(open ? 'panel' : null),
    }),
    []
  )
  // Across 640px the surface that was open is in the row that is no longer drawn: a phone
  // turned on its side, a window made narrower. It closes, rather than stay up unseen and
  // go on counting as an open dialog. Set during the render, so no frame has it.
  const streakWide = useMediaQuery('(min-width: 640px)')
  const [streakWidth, setStreakWidth] = useState(streakWide)
  if (streakWide !== streakWidth) {
    setStreakWidth(streakWide)
    setStreakOpenOn(null)
  }
  const appVersion = useAppVersion()
  // Android only: nowhere else can a notification arrive with the app closed, so nowhere
  // else is there a setting to show.
  const hasReminders = useRemindersAvailable()
  // The corner of the header is the menu on the Android app from the first frame. Waiting
  // for the answer above drew a gear that turned into the menu on every launch (#204). Read
  // once: what the webview says it is does not change while it runs.
  const [androidApp] = useState(onAndroidApp)
  const menuInCorner = androidApp || hasReminders
  // Desktop and Android: everywhere else there is no command to call, and the page's own
  // CSP forbids reaching any host, so there is nothing to show a setting for.
  const checkinFields = useCheckinFields()
  const canCheckIn = checkinFields !== null
  // Only a copy from the Microsoft Store, and only the first time it is asked anything.
  // The word comes from the same place the check-in reads it, so the two cannot disagree
  // about where this copy came from.
  const storeReviewOffered = useCalendarStore((s) => s.storeReviewOffered)
  const markStoreReviewOffered = useCalendarStore((s) => s.markStoreReviewOffered)
  const offerStoreReview = checkinFields?.source === 'store' && !storeReviewOffered
  const logs = useCalendarStore((state) => state.logs)
  // Where the way into the activities is below lg, where there is no sidebar (#209): in
  // the top bar, over no day, or the round button in the corner for whoever wants it where
  // it was. One or the other, so there is one data-testid="fab-button" on the page. And
  // either one is there with no activities too: the row of an activity deleted a moment
  // ago, with its Undo, is in the panel it opens.
  const buttonFloats = useCalendarStore(
    (state) => buttonPlace(state.activitiesButton) === 'floating'
  )

  const firstOpenedAt = useCalendarStore((state) => state.firstOpenedAt)
  const feedbackInviteSeen = useCalendarStore((state) => state.feedbackInviteSeen)
  const loggedThisSession = useCalendarStore((state) => state._loggedThisSession)
  const offerThisSession = useCalendarStore((state) => state._offerThisSession)
  const claimOffer = useCalendarStore((state) => state.claimOffer)
  const checkinEnabled = useCalendarStore((state) => state.checkinEnabled)
  const checkinStart = useCalendarStore((state) => state._checkinStart)
  const markOpened = useCalendarStore((state) => state.markOpened)
  const checkinId = useCalendarStore((state) => state.checkinId)
  const markFeedbackAsked = useCalendarStore((state) => state.markFeedbackAsked)
  // Everything about a newer version: whether this copy can be told about one at all,
  // what the pill and the card say, what Settings says, and the one action behind them.
  const updates = useUpdates()
  // The one notice nobody asked for that this session has had, if any (#326, and see
  // lib/notices.ts for what a session is). The card that says a write failed outranks
  // everything. The rest take the session in the store as they come up. The pills in the
  // header are not among them (#325): they put nothing in front of anybody.
  const noticeThisSession: Notice | null = saveNoticeShown ? 'save' : offerThisSession
  // A new session when somebody comes back after half an hour away. The new day starts
  // one too, in startNewDay. Either way the notice still on screen keeps it, in the same
  // set: each takes the session when it opens, and one already open would not take it
  // again, so closing it would let the next one straight in. What is on screen is worked
  // out further down, once everything it reads is known, and kept here.
  const noticeUpNow = useRef<Notice | null>(null)
  const startNoticeSession = useCalendarStore((state) => state.startNoticeSession)
  useEffect(
    () => onBackAfterAway(() => startNoticeSession(noticeUpNow.current)),
    [startNoticeSession]
  )
  // The pills in the header (#325). One at a time, and what changed first: a newer version
  // found in the visit that says what changed waits for the next visit, with the dot. The
  // update pill is in the header for three visits per version (useUpdates,
  // lib/updatePill.ts); every visit it is in counts, here, once. Not before the first
  // activity, as what changed: the first day has its own door in the calendar, and a visit
  // spent on it would be one of the three gone on a screen with no habit on it.
  const offer = updates.notice !== null && isOffer(updates.notice) ? updates.notice : null
  const hasActivities = useCalendarStore((state) => state.activities.length > 0)
  // What changed, after an update (#194, #325, and the visual what's new): for up to three
  // visits, the first of them only when a newer version is offered too (useWhatsNew).
  // Hidden while an update is being taken, which the card above the calendar narrates.
  const whatsNew = useWhatsNew({
    offer: offer !== null && hasActivities,
    updating: updates.notice !== null && offer === null,
    hasActivities,
  })
  const whatsNewPillUp = whatsNew.up
  // What the drawn news may read of this device: nothing is asked and nothing is sent.
  const local = useLocal()
  const updatePillUp = offer !== null && hasActivities && !whatsNew.thisVisit
  const countUpdateNoticeVisit = useCalendarStore((state) => state.countUpdateNoticeVisit)
  const pillVersion = updatePillUp ? offer.version : null
  // On the visit too: a pill still up when a new visit starts is in that one as well.
  const visit = useCalendarStore((state) => state._visit)
  useEffect(() => {
    if (pillVersion !== null) countUpdateNoticeVisit(pillVersion)
  }, [pillVersion, visit, countUpdateNoticeVisit])
  // What the dot in the corner of the header says, whenever the pill is not saying it. On
  // a desktop, the version waiting: after Later, after its three visits, or behind the pill
  // that says what changed. On the loose APK, the version out from the moment it is known,
  // which the menu entry also says.
  const dotVersion = updatePillUp
    ? null
    : updates.apk
      ? updates.offered
      : (updates.waiting ?? offer?.version ?? null)
  const feedbackAsked = useCalendarStore((state) => state._feedbackAsked)
  const { showToast } = useToast()

  // The same rule DailyReminder opens it by (lib/reminders.ts, reminderOfferOwed). It is
  // owed as soon as the first activity exists, as in 1.5.5, on purpose: a product
  // decision, so the offer reaches somebody on their first day, once the sheet that day
  // was logged in has closed, rather than only those who come back. Somebody who never
  // returns would otherwise never be asked, and the reminder is what brings them back.
  // The invitation to write waits behind it while it is owed; closed without an answer,
  // it is not owed again in that session, nor before a tick on a later day.
  const reminderOfferOwed = useReminderOfferOwed(hasReminders)

  // The day on screen, and what happens when it is no longer today.
  //
  // `shownDay` is the key on everything below that draws a date or a number that depends
  // on one: the month and year views, the sidebar, the phone's sheet of activities and
  // statistics, and the day sheet. When the day changes React takes those down and builds
  // them again, so every useMemo is worked out afresh and every `new Date()` is read
  // again. That is the point of doing it with a key rather than passing today down: a
  // component added later inside those cannot bring the stale day back by forgetting a
  // dependency, whereas a prop has to be remembered in every one of them and fails without
  // a sound the day somebody forgets.
  //
  // The key goes through DayScope, which also marks what it holds, so lib/today.ts can
  // tell words that a new day would take away from words that it would leave alone.
  //
  // The key is not on App itself, on purpose. App holds state that pairs with session
  // flags in the store, and starting App again would split the pair: `questionClosed`
  // would go back to false while `_feedbackAsked` stayed true, and a question already
  // answered would open itself the next morning. Everything in App with an effect stays
  // out for the same reason: the check-in, the update check and a download in progress,
  // the reminder, the first-day mark. So does the calendar's container, which the swipe
  // between views hangs its listeners on.
  //
  // It is a state of its own and not `today` directly so that the new key and the new
  // month arrive in the same render. With the key on `today`, the day sheet would be
  // built again still holding yesterday, and only then be told to close.
  const today = useToday()
  const [shownDay, setShownDay] = useState(today)
  useLayoutEffect(() => {
    if (today === shownDay) return
    // Before the paint, so no frame shows the old month under the new day.
    useCalendarStore.getState().startNewDay(today, noticeUpNow.current)
    /* eslint-disable react-hooks/set-state-in-effect */
    setShownDay(today)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [today, shownDay])

  // A tap on the daily reminder opens today's sheet: the notification asks how today went,
  // and the sheet is where that is answered (#192). What App has open above the calendar
  // goes first, so the sheet is on top and the first back or Escape closes it and not
  // something hiding it (#270): Settings, the activities panel, the streak sheet or panel.
  // Export and Import go too (#277): left open, they sat over today's sheet and the first
  // back closed a sheet nobody saw. Closing them this way is a full close, the same as
  // Cancel: Import drops the chosen file, the replace choice and its confirmation when its
  // prop goes false (ImportModal), so nothing half decided waits behind today's sheet or
  // comes back the next time it opens. Export keeps the format picked, as Cancel does,
  // and an export already under way finishes on its own: the file is saved or not, as the
  // system's dialog was answered. Not the activity form or the delete confirmation the
  // sidebar opens: those hold something typed or a decision half made, and stay where they
  // are. (On a phone the form and the confirmation live in the activities panel, which
  // goes.) What's new and Update, the sheets the pill in the header opens, go as well
  // (#358). What's new as its cross closes it. Update without being put off, unlike its
  // cross or Later: nobody answered it, so the pill goes on offering it.
  const clearTheWayForToday = useCallback(() => {
    setSettings('closed')
    setIsBottomSheetOpen(false)
    setStreakOpenOn(null)
    setIsExportOpen(false)
    setIsImportOpen(false)
    setWhatsNewOpen(false)
    setUpdateSheetOpen(false)
  }, [])
  useReminderOpensToday(shownDay, hasHydrated, clearTheWayForToday)

  // The run the chip says, read the way the rest of the app reads it: a day counts as soon
  // as any one habit is logged, and today not being ticked yet does not end it. Read
  // against the day on screen and not the clock: the chip sits in App, outside the key
  // that rebuilds the views, so with `new Date()` and only `logs` to watch it would go on
  // saying yesterday was ticked the morning after.
  // The best and the days themselves are for the sheet the chip opens, read the same way.
  const streakFacts = useMemo(() => {
    const done = completedDates(logs)
    const now = parseDateString(shownDay)
    return {
      streak: currentStreak(done, now),
      best: longestStreak(done, now),
      todayDone: done.has(shownDay),
      done,
      now,
    }
  }, [logs, shownDay])

  // The first day this installation was opened, written once, as soon as there is a store
  // to write it to. Everything that asks how long somebody has been here reads it.
  useEffect(() => {
    if (hasHydrated) markOpened()
  }, [hasHydrated, markOpened])

  // Asked on every render, and App's own render is outside the ErrorBoundary: anything this
  // throws turns the whole window white, on the tick that opens the gate. It reads what is
  // stored, which may be whatever an older import let in, so a failure here is a question
  // not asked, never a blank app.
  const shouldInvite = useMemo(() => {
    try {
      return shouldInviteFeedback({
        today: shownDay,
        firstOpenedAt,
        logs,
        feedbackInviteSeen,
        loggedThisSession,
        reminderOfferPending: reminderOfferOwed,
      })
    } catch (error) {
      console.error('[Daylo] could not tell whether to ask for feedback', error)
      return false
    }
  }, [shownDay, firstOpenedAt, logs, feedbackInviteSeen, loggedThisSession, reminderOfferOwed])

  // Where there is a platform, the question opens itself. Derived and not set from an
  // effect, and the session flag is why it can be: putting the question spends it, so
  // `shouldInvite` answers no a moment later, and reading only that would close the dialog
  // on the frame after it opened.
  // Not while the day sheet is up. The gate opens on the tick, and the tick happens inside
  // that sheet, so without this the question arrives on top of it: two modals stacked, two
  // focus traps, and Escape closing both, in the one gesture the whole app is for.
  //
  // Until it has been on screen, this defers rather than cancels, which is the part worth
  // being sure about. (Once it has been on screen, a sheet opened over it spends it for the
  // session instead: see `questionUp` below.) The sheet
  // exists only while `selectedDate` is set, closing it clears that, and
  // `_loggedThisSession` stays true for the rest of the session. So the question appears
  // the moment the sheet is out of the way, and somebody who only ever ticks from the
  // sheet is still asked. Losing those people would undo #79, which lowered this gate
  // precisely because almost nobody reached it.
  // It also covers the way in from the menu, which is deliberate. Today it cannot be
  // reached with the sheet up, because the sheet covers the header, so nothing is lost.
  // If that ever changes, "Send feedback" would do nothing and say nothing, and this is
  // the line to come back to.
  // The streak sheet is held to the same rule and for the same reason: the question would
  // open over it. It defers too, until the sheet is closed.
  // Owed, wherever it is: on screen, or waiting for a sheet to get out of its way.
  const questionDue =
    canCheckIn && !questionClosed && (askedFromMenu || shouldInvite || feedbackAsked)
  // And the question waits for the update sheet while it is open, and for the rest of a
  // session another notice has had, so closing one never opens another. Somebody who goes
  // to Settings and asks for it is the exception: that is not an interruption, and "Send
  // feedback" doing nothing would be a button that lies. The pills in the header hold it
  // back from nothing (#325).
  //
  // When it puts itself, with nobody asking, it also waits for every other surface: the
  // activities panel, Settings, Export, Import, and any dialog that counts itself (the
  // activity form, a delete confirmation, the reminder offer). Seen on a Mac with 1.6.1,
  // it opened over Import.
  //
  // Latched once it is up, because its own dialog counts in useOpenDialogs and would
  // otherwise take it down the moment it opened. And once something has hidden it, it does
  // not come back in that session: it used to go when a day sheet opened over it and come
  // back when the sheet closed, a second interruption for one question (see the sync just
  // below, which marks it closed).
  //
  // The card that says a write failed holds it the same way: not while the card is up, nor
  // later in that session. A question already on screen when the card comes up stays where
  // it is, with whatever was typed in it, which is what the latch keeps.
  const otherDialogs = useOpenDialogs((state) => state.open)
  const [questionUp, setQuestionUp] = useState(false)
  // Export, Import and the dialogs count themselves; the panel and Settings do not.
  const nothingElseOpen = !isBottomSheetOpen && settings === 'closed' && otherDialogs === 0
  const questionIsOpen =
    questionDue &&
    selectedDate === null &&
    !streakSheetOpen &&
    !updateSheetOpen &&
    !whatsNewOpen &&
    (askedFromMenu ||
      questionUp ||
      // Nor in a session another notice has had (#326).
      (mayPutItself(noticeThisSession, 'rating') && nothingElseOpen))
  // Up, it has the session, whether it put itself or somebody asked for it: nothing that
  // puts itself follows it. Asked for, it opens whoever has the session (see above), so
  // it is never the one held back.
  useEffect(() => {
    if (questionUp) claimOffer('rating')
  }, [questionUp, claimOffer])
  if (questionIsOpen !== questionUp) {
    setQuestionUp(questionIsOpen)
    // Gone, whether answered, closed or hidden by something opened over it: in all three
    // it is spent for the session. Somebody who asks for it in Settings opens it again.
    if (!questionIsOpen) {
      setQuestionClosed(true)
      setAskedFromMenu(false)
    }
  }

  // Whether it is in the page, which is not the same as whether it is being asked: it goes
  // on standing there with nothing drawn for as long as the leaving takes. See where it is
  // rendered for why this one is not simply mounted and left alone.
  const { shouldRender: questionInThePage } = useAnimatedPresence(
    questionIsOpen,
    DIALOG_STAYS_FOR + 50
  )

  // An open sheet is never closed from under somebody: the pill can go when its visits
  // end, a new day or half an hour away with the sheet open, and the sheet stays until it
  // is closed. The one exception is the version itself no longer being out (a later check
  // that found nothing newer, or a newer one), where what the sheet says is no longer true.
  // What changed stays for the same reason, past the end of its visit.
  // The offer the update sheet says, kept while it is open and while it leaves: Update
  // starts the install, and the offer is gone in the same render that closes the sheet.
  const [sheetOffer, setSheetOffer] = useState<Offer | null>(null)
  if (
    offer !== null &&
    (sheetOffer === null || sheetOffer.version !== offer.version || sheetOffer.kind !== offer.kind)
  ) {
    setSheetOffer(offer)
  }
  if (updateSheetOpen && updates.out !== sheetOffer?.version) setUpdateSheetOpen(false)

  // The notice on screen, for the next session to start with (see noticeUpNow above).
  // The card that says a write failed keeps its own (freeTheSaveNotice in the store).
  const noticeUp: Notice | null = questionUp ? 'rating' : reminderOfferUp ? 'reminder' : null
  useLayoutEffect(() => {
    noticeUpNow.current = noticeUp
  }, [noticeUp])
  const laterForUpdates = updates.later
  const closeUpdateSheet = useCallback(() => {
    setUpdateSheetOpen(false)
    laterForUpdates()
  }, [laterForUpdates])
  // The download from the menu, from Settings and from the sheet, on the loose APK: the
  // file is handed over, and the pill goes for the rest of the visit rather than go on
  // offering what was just downloaded. Only on the APK: on a desktop `later` would also
  // stop the card narrating the install that has just started.
  const actForUpdates = updates.act
  const downloadUpdate = useCallback(() => {
    actForUpdates()
    laterForUpdates()
  }, [actForUpdates, laterForUpdates])

  // Today's check-in, if the switch is on and today has not been tried. Only when somebody
  // has Daylo in front of them: when it opens, and when the window comes back or takes the
  // focus. Never from a timer alone (the one exception is just below). The check-in says
  // "Daylo was opened on this date", and a desktop copy left minimised for a week would
  // otherwise say so every midnight, which is seven people coming back who never did. That is why it does not follow the day on
  // screen, which does change by timer, and why it does not wait for it either: a new day
  // held back by a form being written is still a day Daylo was opened on, and the date
  // sent is the clock's, read by sendCheckinIfDue at that moment. Whichever of these
  // arrives second on the same day does nothing.
  useEffect(() => {
    if (!hasHydrated || !canCheckIn) return

    if (checkinStart === 'new') {
      void startCheckinOnNewInstall()
    } else {
      void sendCheckinIfDue()
    }
    const onBack = () => {
      if (document.visibilityState === 'visible') void sendCheckinIfDue()
    }
    document.addEventListener('visibilitychange', onBack)
    window.addEventListener('focus', onBack)
    return () => {
      document.removeEventListener('visibilitychange', onBack)
      window.removeEventListener('focus', onBack)
    }
  }, [hasHydrated, canCheckIn, checkinStart])

  // The one exception to "never from a timer": the new day arriving while somebody is at
  // the desk with Daylo in front and the focus in it. Nothing went away, so no return
  // comes to say so, and it is still a day Daylo was opened on. Visible and focused is a
  // person; a window minimised, or open behind another one, is a timer, and sends nothing.
  const checkedInFor = useRef(shownDay)
  useEffect(() => {
    if (shownDay === checkedInFor.current) return
    checkedInFor.current = shownDay
    if (!hasHydrated || !canCheckIn) return
    if (document.visibilityState === 'visible' && document.hasFocus()) void sendCheckinIfDue()
  }, [shownDay, hasHydrated, canCheckIn])

  // The carousel is the phone's. On a wide screen there is no finger to follow and the
  // sidebar is there instead, so the views keep changing the way they always did.
  const onPhone = !useMediaQuery('(min-width: 1024px)')
  const headerRef = useRef<HTMLElement>(null)
  const { containerRef, railRef, otherRef, travelTo } = useViewCarousel({
    view: currentView,
    onChange: (view) => setCurrentView(view, view === 'year' ? 'drill-up' : 'drill-down'),
    enabled: onPhone,
    headerRef,
  })

  // Null on the desktop, where every caller falls back to what it did before.
  const travel = useMemo(
    () =>
      onPhone
        ? {
            toYear: () => travelTo('year'),
            toMonth: (pick?: { year: number; month: number }) => {
              if (pick) {
                useCalendarStore.getState().setSelectedYear(pick.year)
                useCalendarStore.getState().setSelectedMonth(pick.month)
              }
              travelTo('month')
            },
          }
        : null,
    [onPhone, travelTo]
  )

  // Before the skeleton, because the skeleton is what this replaces. Hydration throwing
  // leaves _hasHydrated false for ever, and the loading screen it shows has no header, so
  // no Settings, so no Export: a person watching a spinner over data that is on the disk
  // and reachable by nothing. Loading is still loading, and still gets the skeleton.
  if (couldNotOpen !== null) {
    return <CouldNotOpen />
  }

  if (!hasHydrated) {
    return <AppSkeleton />
  }

  /**
   * The question, asked because somebody went looking for it.
   *
   * Kept whole from the menu entry this replaced, including the difference between the
   * application and the web. In the application pressing it **spends** the question: the
   * dialog opening *is* being asked, and asking again later would be asking a favour
   * twice. On the web it spends nothing, and that is not an inconsistency: opening a
   * letter is not writing one, and somebody who backed out of the chooser would otherwise
   * lose an invitation they never saw.
   */
  const askForFeedback = () => {
    // In the app the question is the way in, and somebody who came looking for it is not
    // the same as somebody the app interrupted, which is why the origin travels. In a
    // browser there is no command to send through, and a browser is the one place a
    // mailto: actually opens something, so there the letter stays.
    if (canCheckIn) {
      setAskedFromMenu(true)
      setQuestionClosed(false)
      return
    }
    void openMailto(FEEDBACK_MAILTO).then((result) => {
      if (result === 'failed') {
        showToast('Could not open an email app. You can write to daylo@henfrydls.com.', 'error')
      }
    })
  }

  /**
   * What sits in the corner of the header: a gear, or the menu on the Android app.
   *
   * Not a width: the reminder is the only entry Settings does not swallow, and it exists
   * on Android alone. So everywhere else the menu would be a list of one, which is a button
   * with extra steps, and the gear opens Settings in a single press. On Android the menu is
   * there from the first frame, and stays even in the rare case the answer about reminders
   * comes back no: then it holds Settings alone, which is better than a corner that changes
   * shape in front of the person (#204). The dot for a waiting version rides on whichever
   * of the two is there.
   */
  const headerControl = (pad: string) => {
    const label = dotVersion === null ? 'Settings' : 'Settings, update available'
    // The gear is the control itself where it opens Settings in one press; where it opens a
    // menu it is three dots, because the thing behind it is a choice and not a destination.
    const inside = (icon: ReactNode) => (
      <>
        {dotVersion === null ? null : <UpdateDot className="absolute right-1.5 top-1.5" />}
        {icon}
      </>
    )
    const shape = `relative ${pad} rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center`

    if (!menuInCorner) {
      return (
        <button
          type="button"
          onClick={() => setSettings('open')}
          className={`${shape} focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500`}
          aria-label={label}
          data-testid="settings-button"
        >
          {inside(<GearIcon className="w-5 h-5" aria-hidden="true" />)}
        </button>
      )
    }
    return (
      <DropdownMenu
        trigger={
          <span
            className={shape}
            aria-label={dotVersion === null ? 'More options' : 'More options, update available'}
          >
            {inside(<MoreIcon className="w-5 h-5" aria-hidden="true" />)}
          </span>
        }
        items={menuItems}
        data-testid="more-options"
      />
    )
  }

  // Where the focus goes when a sheet closes and its pill has gone with it: the corner of
  // the header, which holds the offer from then on, the three dots or the gear.
  const cornerOfTheHeader = () =>
    onScreen('[data-testid="more-options"] > button, [data-testid="settings-button"]')

  // What the header says about a version, or nothing (#325): what changed, in the first
  // visit after an update, or a newer version, in the first three visits after it is found.
  // A press opens its sheet. Made for a row: the phone's has to measure whether its word
  // fits beside the run (NoticePill's `fit`).
  const pillFor = (fit: boolean) =>
    whatsNewPillUp ? (
      <NoticePill
        kind="whats-new"
        version={whatsNew.version}
        fit={fit}
        visit={visit}
        // Opened, it has been read: it leaves the header as its sheet comes up.
        onOpen={() => {
          setWhatsNewOfThis(false)
          setWhatsNewOpen(true)
          whatsNew.close()
        }}
      />
    ) : updatePillUp ? (
      <NoticePill
        kind={offer.kind === 'installed' ? 'restart' : 'update'}
        version={offer.version}
        fit={fit}
        onOpen={() => setUpdateSheetOpen(true)}
      />
    ) : null
  const noticePill = pillFor(false)

  const menuItems: DropdownMenuItem[] = [
    // On the loose APK, first and with a line under it, for as long as a newer version is
    // out: where the offer lives once the pill has had its visits. It does what the sheet's
    // Download does. Its name is its text; the dot beside it is decoration.
    ...(updates.offered === null
      ? []
      : ([
          {
            label: `Update to ${updates.offered}`,
            icon: <RefreshIcon className="w-4 h-4" aria-hidden="true" />,
            trailing: <UpdateDot className="ml-auto" />,
            onClick: downloadUpdate,
          },
          { type: 'divider' },
        ] satisfies DropdownMenuItem[])),
    // Settings at the reminder, its switch with the focus: the entry is a way in of its
    // own and not a second Settings (#204). Gone when the answer about reminders says
    // there are none, which leaves the menu and not the gear: see headerControl.
    ...(hasReminders
      ? [
          {
            label: 'Daily reminder',
            icon: <BellIcon className="w-4 h-4" aria-hidden="true" />,
            onClick: () => setSettings('reminders'),
          },
        ]
      : []),
    {
      label: 'Settings',
      icon: <GearIcon className="w-4 h-4" aria-hidden="true" />,
      onClick: () => setSettings('open'),
    },
  ]

  return (
    <ErrorBoundary>
      <TravelContext.Provider value={travel}>
        {/* A column the height of the screen, so the calendar can be told to take what
            is left of it. 100dvh and not 100vh: on a phone the browser's own bars come and
            go, and vh would measure the screen as if they were never there. min-h and not
            h, so a view taller than the screen still makes the page longer and still
            scrolls. The bottom inset is padding here, which keeps the card clear of the
            gesture bar on a phone that has one. */}
        <div className="flex min-h-[100dvh] flex-col bg-gray-50 pb-[var(--inset-bottom)]">
          {/* Skip Link for keyboard users */}
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-emerald-500 focus:text-white focus:rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            Skip to main content
          </a>

          {/* Header */}
          <header
            ref={headerRef}
            className="sticky top-0 z-30 bg-white pt-[var(--inset-top)]"
            data-testid="app-bar"
          >
            <div className="bg-white border-b border-gray-200">
              <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3 sm:py-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div
                    className="flex items-center justify-between sm:justify-start gap-3"
                    data-testid="app-header"
                  >
                    {/* shrink-0: the name stays whole; the pill and then the run give way
                        beside it (NoticePill's and StreakChip's `fit`). */}
                    <div className="flex shrink-0 items-center gap-3">
                      <h1 className="text-lg sm:text-xl font-semibold text-gray-900">
                        Daylo
                        {/* Between 768 and 1024px a pill and the subtitle do not both fit:
                            the subtitle went to a second line and the bar grew 12px. */}
                        <span
                          className={`hidden text-sm font-normal text-gray-400 ml-2 ${noticePill === null ? 'md:inline' : 'lg:inline'}`}
                        >
                          · Simple Activity Tracking
                        </span>
                      </h1>
                    </div>
                    {/* The run, beside the gear, where it is the same two things in the
                        same order at every width. The gap is what keeps a pill and a gear
                        from reading as one control. */}
                    {/* flex-1: its width is the room the title leaves, whatever the pill
                        shows, which the pill measures its word against. */}
                    <div className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:hidden">
                      {pillFor(true)}
                      <HeaderStreak
                        {...streakFacts}
                        surface="sheet"
                        open={streakOpenOn === 'sheet'}
                        onOpenChange={streakOpenChange.sheet}
                      />
                      {/* Menu button visible on mobile next to title */}
                      {headerControl('p-2.5')}
                    </div>
                  </div>
                  {/* flex-wrap: with the phone's text at 200% on a 320px screen, Year,
                      Month and Activities are wider than the row, and Activities was cut at
                      the right edge. Now it goes under them, still at the right. */}
                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
                    {/* Before the toggle, so that nothing in the bar moves when it comes. */}
                    {noticePill === null ? null : (
                      <div className="hidden sm:flex">{noticePill}</div>
                    )}
                    <ViewToggle />
                    {/* #209. In the bar that stays at the top, so it is over no day at any
                        height or scroll. Its name is its text. */}
                    {!buttonFloats && (
                      <button
                        type="button"
                        onClick={() => setIsBottomSheetOpen(true)}
                        className="max-sm:ml-auto lg:hidden inline-flex items-center gap-2 rounded-lg px-3 min-h-[44px] text-sm font-medium transition-colors border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 active:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1"
                        aria-haspopup="dialog"
                        aria-expanded={isBottomSheetOpen}
                        data-testid="fab-button"
                      >
                        <svg
                          className="w-5 h-5 text-emerald-700"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          aria-hidden="true"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
                          />
                        </svg>
                        Activities
                      </button>
                    )}
                    {/* And the same pair up here, because 107 of the 115 copies are
                        desktop and the Statistics tile that used to carry this number is
                        gone in this version. A chip only on the phone would have left the
                        streak nowhere for almost everybody. */}
                    <div className="hidden items-center gap-2 sm:flex">
                      <HeaderStreak
                        {...streakFacts}
                        surface="panel"
                        open={streakOpenOn === 'panel'}
                        onOpenChange={streakOpenChange.panel}
                      />
                      {/* Menu button hidden on mobile, visible on larger screens */}
                      {headerControl('p-2')}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </header>

          {/* Main Content */}
          <main
            id="main-content"
            className="flex w-full max-w-7xl flex-1 flex-col self-center px-3 sm:px-4 py-4 sm:py-6"
            tabIndex={-1}
          >
            {/* The card that says a write failed is drawn at the top of the screen, through
                a portal (see SaveNotice), and not here: nothing under it moves. It covers the
                header while it is up, pills included, and they are still there when it goes.
                Under the header and above the calendar, the card that narrates an update
                somebody asked for, on a desktop: downloading, installing, asking for a
                restart, or saying how it went. It stays under the card that says a write
                failed: "Daylo will close and open again" hidden would be the app restarting
                without a word, losing what Export was there to save. A newer version on
                offer is not here, but in the header (#325). */}
            {saveNoticeUp ? <SaveNotice onExport={openExport} /> : null}
            {updates.notice !== null && isNarration(updates.notice) ? (
              <UpdateNotice state={updates.notice} onAct={updates.act} onLater={updates.later} />
            ) : null}

            {/* flex-1 so the grid takes the rest of the column, and the card inside it
                fills that on a phone. Before this, a short view left grey below the card:
                the gesture does not live there, so dragging in it did nothing, and the
                card jumped to the other view's height the moment a drag revealed it.
                On a wide screen the sidebar sets the height and none of this applies. */}
            <div className="grid flex-1 grid-cols-1 lg:grid-cols-4 gap-6">
              {/* Calendar Section */}
              <div
                ref={containerRef}
                // With the round button in the corner, the card keeps 64px of its own
                // under the view: scrolled to the end, the last row of the calendar is
                // clear of the button. It does nothing for a page that is not scrolled.
                className={`min-h-full lg:min-h-0 lg:col-span-3 bg-white rounded-xl border border-gray-200 overflow-hidden touch-pan-y ${
                  buttonFloats ? 'pb-16 lg:pb-0' : ''
                }`}
                data-testid="calendar-card"
              >
                {onPhone ? (
                  // Both views, side by side, in the order the toggle shows them: Year on the
                  // left, Month on the right. The one that is not in flow sits beside it and
                  // is hidden from everything, eyes and screen readers alike, until a gesture
                  // reveals it. No key on the view here on purpose: changing view remounts
                  // nothing, because a view that remounts cannot be dragged. The only key is
                  // the day's, and it goes inside the rail and not on it: the rail and the
                  // panel beside it are what the gesture moves, and they stay. A new day
                  // remounts the views once, between gestures, never under a finger.
                  <div ref={railRef} className="relative">
                    <DayScope day={shownDay}>
                      {currentView === 'year' ? (
                        <YearView onImport={openImport} />
                      ) : (
                        <MonthView onImport={openImport} />
                      )}
                    </DayScope>
                    <div
                      ref={otherRef}
                      className="absolute w-full"
                      style={{
                        left: currentView === 'year' ? '100%' : '-100%',
                        visibility: 'hidden',
                      }}
                      aria-hidden="true"
                      inert
                    >
                      <BesideContext.Provider value={true}>
                        <DayScope day={shownDay}>
                          {currentView === 'year' ? (
                            <MonthView onImport={openImport} />
                          ) : (
                            <YearView onImport={openImport} />
                          )}
                        </DayScope>
                      </BesideContext.Provider>
                    </div>
                  </div>
                ) : (
                  <div
                    key={currentView}
                    style={{
                      animation:
                        _viewTransitionDirection === 'drill-down'
                          ? 'view-drill-down 250ms var(--ease-emphasized-decel) both'
                          : _viewTransitionDirection === 'drill-up'
                            ? 'view-drill-up 200ms var(--ease-emphasized-decel) both'
                            : 'view-fade 200ms ease both',
                    }}
                  >
                    {/* Inside the view's own key, so a new day does not play the change of
                        view again. */}
                    <DayScope day={shownDay}>
                      {currentView === 'year' ? (
                        <YearView onImport={openImport} />
                      ) : (
                        <MonthView onImport={openImport} />
                      )}
                    </DayScope>
                  </div>
                )}
              </div>

              {/* Sidebar - Hidden on mobile, visible on large screens */}
              <DayScope day={shownDay} className="hidden lg:block space-y-6">
                <ActivityList />
                <StatsPanel />
              </DayScope>
            </div>
          </main>

          {/* The round button, below lg, for whoever chose it in Settings */}
          {buttonFloats && (
            <button
              onClick={() => setIsBottomSheetOpen(true)}
              className="fixed bottom-[calc(1.5rem+var(--inset-bottom))] right-[calc(1.5rem+var(--inset-right))] z-20 lg:hidden w-14 h-14 bg-emerald-500 hover:bg-emerald-600 active:bg-emerald-700 text-white rounded-full shadow-lg flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
              aria-label="Open activities panel"
              data-testid="fab-button"
            >
              <svg
                className="w-6 h-6"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
                />
              </svg>
            </button>
          )}

          {/* Bottom Sheet - Activities + Stats for mobile */}
          <BottomSheet
            isOpen={isBottomSheetOpen}
            onClose={() => setIsBottomSheetOpen(false)}
            // The button that opened it is always on the page. This is for a width that
            // changed under the sheet, past lg, where there is no button at all.
            fallbackFocus={() => onScreen('[data-testid="first-day-door"]')}
            aria-label="Activities and statistics"
          >
            <DayScope day={shownDay} className="space-y-6">
              <ActivityList />
              <StatsPanel />
            </DayScope>
          </BottomSheet>

          {/* Quick Log Modal */}
          {/* Always mounted: it has to be on the page before the day is chosen, or there
              is no frame for it to come up from, and it has to stay there after the day is
              cleared, or it has nowhere to go back to. It renders nothing when closed. */}
          <DayScope day={shownDay} className="contents">
            <QuickLog />
          </DayScope>

          {/* Export and Import, which are loaded the first time they are asked for and
              then stay. Not `{isExportOpen && ...}`: with that, the prop can never be
              false while the component exists, so the dialog is born open and has no frame
              to come up from, and it is taken out of the page the instant it closes, so
              the frames where it goes down never happen. Measured before and after, frame
              by frame, in e2e/dialog.spec.ts.

              Staying costs a dialog that renders null, and keeps the lazy chunk off the
              first paint, which is why it is "has been asked for" and not "always". */}
          <Suspense fallback={null}>
            {exportAsked && (
              <ExportModal isOpen={isExportOpen} onClose={() => setIsExportOpen(false)} />
            )}
          </Suspense>
          <Suspense fallback={null}>
            {importAsked && (
              <ImportModal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} />
            )}
          </Suspense>

          {/* Daily reminder: the one-time offer. The setting itself is in Settings now. */}
          {/* It may ask only with nothing else open: not over the day sheet where the tick
              happens, and not over Settings, the phone's activities sheet, Export, Import
              or the feedback question, which closing the day sheet can lead straight
              into. Any other dialog (the activity form, a delete confirmation) is counted
              by DailyReminder itself through useOpenDialogs. */}
          <DailyReminder
            canAsk={
              selectedDate === null &&
              !isBottomSheetOpen &&
              settings === 'closed' &&
              !isExportOpen &&
              !isImportOpen &&
              !questionIsOpen &&
              // Nor in a session another notice has had (#326).
              mayPutItself(noticeThisSession, 'reminder')
            }
            onOfferUp={setReminderOfferUp}
          />

          {/* What the pills in the header open (#325). The update sheet's button does what
              this copy can do: Download hands the APK over, Update starts the install that
              the card above the calendar then narrates, and Downloads page opens the page
              with the files. */}
          {sheetOffer === null ? null : (
            <UpdateSheet
              isOpen={updateSheetOpen}
              version={sheetOffer.version}
              action={
                sheetOffer.kind === 'download'
                  ? 'Download'
                  : sheetOffer.kind === 'available'
                    ? 'Update'
                    : sheetOffer.kind === 'installed'
                      ? 'Restart'
                      : 'Downloads page'
              }
              onDownload={() => {
                setUpdateSheetOpen(false)
                // An install goes on in the card above the calendar, and a restart ends
                // this copy; a file or a page handed over leaves nothing to narrate, and
                // the version is seen (useUpdates).
                if (sheetOffer.kind === 'available' || sheetOffer.kind === 'installed') {
                  updates.act()
                } else downloadUpdate()
              }}
              onLater={closeUpdateSheet}
              fallbackFocus={cornerOfTheHeader}
            />
          )}
          <WhatsNewSheet
            isOpen={whatsNewOpen}
            version={whatsNewOfThis ? THIS_VERSION : whatsNew.version}
            note={whatsNewOfThis ? RELEASE_NOTE : whatsNew.note}
            local={local}
            onClose={() => setWhatsNewOpen(false)}
            // Show me: Settings, open where the new thing is (Settings' `at`).
            onShowMe={(target) => setSettings(target)}
            fallbackFocus={cornerOfTheHeader}
          />

          {/* The question, wherever it came from. Behind a Suspense with no fallback: it is
            asked for by a gate that has already waited a week, so a few milliseconds more
            while it loads are nothing, and a spinner in its place would announce a question
            nobody asked for yet.

            Still mounted only while it is being asked, unlike Export and Import, and for a
            reason that is not convenience: the number it carries is made on mount and must
            not outlive the dialog, or it stops being one question's number and becomes an
            identifier. onShown is a mount effect for the same reason, and mounting it any
            earlier would spend the invitation on somebody who was never asked.

            What it does now is stay a little past the closing, so that the leaving frames
            happen before it goes. Longer than the dialog takes to leave, because the two
            timers start in the same commit and the one out here must not finish first. A
            question re-opened inside that window reuses the same number, which takes a
            quarter of a second and a menu, and has never happened outside a test. */}
          <Suspense fallback={null}>
            {questionInThePage && (
              <FeedbackRating
                isOpen={questionIsOpen}
                onShown={(answer) => {
                  markFeedbackAsked()
                  void sendShown(answer, askedFromMenu ? 'menu' : 'automatic')
                }}
                onClose={() => {
                  setQuestionClosed(true)
                  setAskedFromMenu(false)
                }}
                onRate={(answer, stars) => {
                  // Marked here because being shown is what spends it, and the line is
                  // shown the moment a score is given. The dialog took its own copy of
                  // the offer, so this cannot take the line away while it is being read.
                  if (offerStoreReview) markStoreReviewOffered()
                  void sendRating(answer, stars)
                }}
                offerStoreReview={offerStoreReview}
                onStoreReview={() => {
                  void openLink(STORE_REVIEW).then((result) => {
                    if (result === 'failed') {
                      showToast('Could not open the Microsoft Store.', 'error')
                    }
                  })
                }}
                onWriteToUs={() => {
                  void openMailto(FEEDBACK_MAILTO).then((result) => {
                    if (result === 'failed') {
                      showToast(
                        'Could not open an email app. You can write to daylo@henfrydls.com.',
                        'error'
                      )
                    }
                  })
                }}
                // The star left the moment it was pressed and needs no receipt. This one was
                // asked for, by somebody who wrote something and pressed a button, and the
                // reason this dialog exists at all is a channel that failed without saying so.
                // The dialog waits on this and says so itself. It used to raise a toast, which
                // the dialog's own portal draws over, so the one message that mattered
                // appeared behind the thing covering it.
                onComment={sendComment}
                withCheckinId={checkinEnabled && checkinId !== null}
              />
            )}
          </Suspense>

          {/* Everything there is to decide. Export and Import still open their own dialogs
              over it, because they were dialogs before this existed and still ask a
              question of their own. */}
          <Settings
            isOpen={settings !== 'closed'}
            at={settings === 'closed' || settings === 'open' ? undefined : settings}
            // Back to the corner that opened it, whichever entry was tapped: the entry the
            // tap focused is gone by the time Settings closes, and without this the focus
            // fell on <body> and a screen reader started again from the top.
            fallbackFocus={() =>
              onScreen('[data-testid="more-options"] > button, [data-testid="settings-button"]')
            }
            onClose={() => setSettings('closed')}
            // About's What's new row opens the same sheet the pill does, over the page.
            onWhatsNew={() => {
              setSettings('closed')
              // The row says this version's news: the pill's are read with it when they are
              // the same, and stay when the pill carries an older version's.
              if (whatsNew.up && whatsNew.version === THIS_VERSION) whatsNew.close()
              setWhatsNewOfThis(true)
              setWhatsNewOpen(true)
            }}
            onExport={openExport}
            onImport={openImport}
            onFeedback={askForFeedback}
            hasReminders={hasReminders}
            canCheckIn={canCheckIn}
            version={appVersion}
            updates={{
              supported: updates.supported,
              status: updates.status,
              check: updates.check,
              // Closing first, because the answer to "Update" is the card's progress and
              // this panel is drawn over it. Nothing is lost: the card is where it happens.
              install: () => {
                setSettings('closed')
                if (updates.apk) downloadUpdate()
                else updates.act()
              },
            }}
          />

          {/* Toast Notifications */}
          <ToastContainer />
        </div>
      </TravelContext.Provider>
    </ErrorBoundary>
  )
}

export default App
