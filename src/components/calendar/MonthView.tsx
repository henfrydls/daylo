import { useMemo, useCallback, memo, useState, useRef, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { useCalendarStore } from '../../store'
import { useTravel } from '../../lib/travel'
import { formatDate, formatMonthYear } from '../../lib/dates'
import { useTodayDate } from '../../lib/today'
import { completedDates } from '../../lib/activityYear'
import { isSecondDay, yesterdayStillOpen } from '../../lib/streaks'
import { format, subDays } from 'date-fns'
import type { Activity, ActivityLog } from '../../types'
import { useShallow } from 'zustand/react/shallow'
import { count, plural } from '../../lib/plural'
import { DAY_CIRCLE, TODAY_RING, YESTERDAY_RING } from './rings'
import { YesterdayRow } from './YesterdayRow'
import { FirstDayDoor } from './FirstDayDoor'
import { TodayBarShell } from './TodayBarShell'
import { giveFocusBack } from '../../lib/quietFocus'
import { monthCompletion, type MonthCompletion } from '../../lib/monthCompletion'
import { useFirstDay } from '../../hooks/useFirstDay'
import { doneColor } from '../../lib/colors'
import { daysBefore, inWeekOrder, weekStartsOn, type WeekStartsOn } from '../../lib/weekStart'

/**
 * The day that is open, on top of whatever its fill says (#207).
 *
 * It used to be emerald-50 with an emerald-500 ring. That fill is now what a done day
 * looks like, in green; it is the wrong color in the other four, and a fill where None
 * asks for no fill. And the ring is only ever seen through the day sheet's veil (black at
 * 50%), where emerald-500 on a done day is 1.89:1. emerald-900 there is 3.72 on the pink
 * and the purple, 3.93 on the yellow and 4.01 on the white of None and of a day with
 * nothing in it, measured on the pixels. emerald-700, the green of today's number, stays
 * under 3 on four of the five colors.
 */
const SELECTED = 'ring-2 ring-inset ring-emerald-900'

/** From Sunday; drawn from the day the week starts on with inWeekOrder (#348). */
const DAYS_OF_WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAYS_OF_WEEK_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

interface DayInfo {
  date: Date
  dateStr: string
  isCurrentMonth: boolean
  isToday: boolean
  logs: ActivityLog[]
}

function getMonthDays(
  year: number,
  month: number,
  today: string,
  startsOn: WeekStartsOn
): DayInfo[] {
  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)
  // `|| 7`, because a 1st in the first column answers 0 and the loop below then prepends
  // nothing at all. With the week on Sunday, a month that began on a Sunday showed not one
  // day of the month before it; with the week on Monday (#348), a month that begins on a
  // Monday would do the same. Either is 13 months in every 96, and it is the worst case
  // rather than a corner. The 2nd of such a month puts the whole of somebody's run on the
  // screen they are not looking at, so the arrival screen of a person who has turned up
  // four days running is an empty grid with one dot in it.
  //
  // Seven is the most this can prepend, and 7 + 31 is 38, so it is still 42 cells and six
  // rows for every month. Checked from 2024 to 2031.
  const startDayOfWeek = daysBefore(firstDay, startsOn) || 7
  const daysInMonth = lastDay.getDate()

  const days: DayInfo[] = []

  // Previous month days
  const prevMonthLastDay = new Date(year, month, 0).getDate()
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const date = new Date(year, month - 1, prevMonthLastDay - i)
    days.push({
      date,
      dateStr: formatDate(date),
      isCurrentMonth: false,
      isToday: formatDate(date) === today,
      logs: [],
    })
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(year, month, d)
    days.push({
      date,
      dateStr: formatDate(date),
      isCurrentMonth: true,
      isToday: formatDate(date) === today,
      logs: [],
    })
  }

  // Next month days to fill the grid (6 rows * 7 days = 42)
  const remainingDays = 42 - days.length
  for (let d = 1; d <= remainingDays; d++) {
    const date = new Date(year, month + 1, d)
    days.push({
      date,
      dateStr: formatDate(date),
      isCurrentMonth: false,
      isToday: formatDate(date) === today,
      logs: [],
    })
  }

  return days
}

/**
 * What a day's number looks like, as one decision rather than four conditions.
 *
 * Four conditions pasted one under another can match twice: a ringed yesterday on the 1st
 * of a month is in the month before, so it took `text-gray-900` from the ring and
 * `text-gray-400` from being outside the month, and which one won was the order the rules
 * happened to be written in. They could also match none: an ordinary yesterday was excluded
 * from the plain branch along with the ringed one, so it inherited whatever colour it
 * landed on.
 *
 * Returning one string from one branch makes both of those impossible to write.
 */
function tone(day: DayInfo, yesterdayStr: string, yesterdayIsOpen: boolean): string {
  if (day.isToday && day.logs.length > 0) return 'bg-emerald-700 text-white'
  if (day.isToday) return TODAY_RING
  // The same shape as today's and not the same ring, so that today stays the only green
  // ring on the screen. See rings.ts for why it differs in weight as well as colour.
  if (day.dateStr === yesterdayStr && yesterdayIsOpen) return YESTERDAY_RING

  return day.isCurrentMonth ? 'text-gray-900' : 'text-gray-400'
}

/**
 * The month's figure in words: "17 of 25 days so far" in the month we are in, "20 of 31
 * days" in one already over. The days of the month gone by, and no percentage: the two
 * numbers already say it. Small, like "1/4 activities" in the Today bar.
 */
function MonthSoFar({ figure, running }: { figure: MonthCompletion; running: boolean }) {
  return (
    <span
      className="whitespace-nowrap text-xs text-gray-500 sm:text-sm"
      data-testid="month-progress"
    >
      <span className="font-semibold text-gray-700">{figure.daysDone}</span> of {figure.daysCounted}{' '}
      {plural(figure.daysCounted, 'day', 'days')}
      {running ? ' so far' : ''}
    </span>
  )
}

interface MonthViewProps {
  /**
   * Opens Import, given the link that asked, so focus can go back to it. Without it the
   * empty month offers no backup, because nothing could open one.
   */
  onImport?: (opener: HTMLElement) => void
}

export const MonthView = memo(function MonthView({ onImport }: MonthViewProps) {
  // Use individual selectors to prevent over-subscription
  const selectedYear = useCalendarStore((state) => state.selectedYear)
  const selectedMonth = useCalendarStore((state) => state.selectedMonth)
  const setSelectedMonth = useCalendarStore((state) => state.setSelectedMonth)
  const setSelectedYear = useCalendarStore((state) => state.setSelectedYear)
  const selectedDate = useCalendarStore((state) => state.selectedDate)
  const done = doneColor(useCalendarStore((state) => state.doneColor))
  const setSelectedDate = useCalendarStore((state) => state.setSelectedDate)
  const setCurrentView = useCalendarStore((state) => state.setCurrentView)
  // On the phone the title walks the rail back to Year, the same way the finger does.
  const travel = useTravel()
  const activities = useCalendarStore(useShallow((state) => state.activities))
  const logs = useCalendarStore(useShallow((state) => state.logs))
  const firstDay = useFirstDay()

  const [slideDirection, setSlideDirection] = useState<'left' | 'right' | null>(null)

  // The app's day and not the clock's: while a new day waits for somebody to finish, the
  // clock has moved on and the rest of the screen has not, and the bar and the grid would
  // each say a different day was today.
  const today = useTodayDate()
  const todayStr = formatDate(today)

  const startsOn = weekStartsOn(useCalendarStore((state) => state.weekStart))
  const monthDays = useMemo(
    () => getMonthDays(selectedYear, selectedMonth, todayStr, startsOn),
    [selectedYear, selectedMonth, todayStr, startsOn]
  )
  const header = useMemo(
    () =>
      inWeekOrder(
        DAYS_OF_WEEK.map((day, index) => ({ day, short: DAYS_OF_WEEK_SHORT[index] })),
        startsOn
      ),
    [startsOn]
  )

  // Create a map of date -> completed logs
  const logsMap = useMemo(() => {
    const map = new Map<string, ActivityLog[]>()
    logs
      .filter((log) => log.completed)
      .forEach((log) => {
        const existing = map.get(log.date) || []
        existing.push(log)
        map.set(log.date, existing)
      })
    return map
  }, [logs])

  // Enrich days with their logs
  const enrichedDays = useMemo(
    () =>
      monthDays.map((day) => ({
        ...day,
        logs: logsMap.get(day.dateStr) || [],
      })),
    [monthDays, logsMap]
  )

  // Create activity lookup map for colors
  const activityMap = useMemo(() => {
    const map = new Map<string, Activity>()
    activities.forEach((activity) => map.set(activity.id, activity))
    return map
  }, [activities])

  const handlePrevMonth = useCallback((): void => {
    setSlideDirection('right')
    if (selectedMonth === 0) {
      setSelectedYear(selectedYear - 1)
      setSelectedMonth(11)
    } else {
      setSelectedMonth(selectedMonth - 1)
    }
  }, [selectedMonth, selectedYear, setSelectedMonth, setSelectedYear])

  const handleNextMonth = useCallback((): void => {
    setSlideDirection('left')
    if (selectedMonth === 11) {
      setSelectedYear(selectedYear + 1)
      setSelectedMonth(0)
    } else {
      setSelectedMonth(selectedMonth + 1)
    }
  }, [selectedMonth, selectedYear, setSelectedMonth, setSelectedYear])

  const handleToday = useCallback((): void => {
    setSlideDirection(null)
    setSelectedYear(today.getFullYear())
    setSelectedMonth(today.getMonth())
  }, [today, setSelectedYear, setSelectedMonth])

  const handleDayClick = useCallback(
    (dateStr: string): void => {
      setSelectedDate(dateStr)
    },
    [setSelectedDate]
  )

  const displayDate = new Date(selectedYear, selectedMonth, 1)

  // Log Today bar data
  const isCurrentMonth = selectedYear === today.getFullYear() && selectedMonth === today.getMonth()
  const todayCompletedCount = logsMap.get(todayStr)?.length ?? 0

  const todayInWords = format(today, 'EEEE, MMMM d')

  // The quiet bar that brings today's month back goes away with the arrival, and the focus
  // would fall to the page. It is handed to what takes its place, in the same spot: the
  // Today bar, or the first day's door. With its ring after a key, without one after a tap
  // (see `giveFocusBack`). The month is changed and drawn right here, inside the press, so
  // nothing is left owed: a press that does not arrive gives the focus to nobody, now or
  // later.
  const todayBarRef = useRef<HTMLButtonElement>(null)
  const doorRef = useRef<HTMLButtonElement>(null)
  const backToToday = useCallback((): void => {
    flushSync(handleToday)
    const arrived = todayBarRef.current ?? doorRef.current
    if (arrived) giveFocusBack(arrived)
  }, [handleToday])

  /**
   * What logging yesterday would make, on a morning when yesterday is still open, and
   * `null` on every other morning. The rule and why it has two halves are in
   * `yesterdayStillOpen`. Read against the app's day, so the row and the grey ring go the
   * moment a new day comes in, with the window left open.
   */
  const rescue = useMemo(() => yesterdayStillOpen(completedDates(logs), today), [logs, today])
  const yesterdayIsOpen = rescue !== null

  const yesterdayStr = formatDate(subDays(today, 1))

  // The morning after the first day ever logged, the bar's second line says what today
  // would make rather than "0/1 activity". See `isSecondDay`: logging today ends it.
  const secondDay = useMemo(() => isSecondDay(completedDates(logs), today), [logs, today])

  /**
   * How the month on screen stands, by the rule every month figure follows (see
   * monthCompletion), so it agrees with "This Month" and the month cards in Year. Said only
   * once the month has a day done in it: "0 of 20 days so far" is the one form of it that
   * scolds, and the empty grid has already said it. That also keeps it off a month still to
   * come, a month before the person started and the first day before anything is done.
   */
  const soFar = useMemo((): MonthCompletion | null => {
    if (activities.length === 0) return null
    const figure = monthCompletion(
      selectedYear,
      selectedMonth,
      (date) => logsMap.has(date),
      today,
      firstDay
    )
    return figure !== null && figure.daysDone > 0 ? figure : null
  }, [activities.length, selectedYear, selectedMonth, logsMap, today, firstDay])

  return (
    <div className="p-3 sm:p-4 md:p-6">
      {/* Month Navigation. There is no Today button here: in the month of today it did
          nothing, and in another month the way back is the bar below. So the arrows sit
          beside the title at every width. */}
      <div
        className="flex flex-row items-center justify-between gap-3 sm:gap-4 mb-4 sm:mb-6"
        data-testid="month-nav"
      >
        {/* The title's box is a column of its own, so a short line can go under the title
            on the phone, and beside it from 640px, without moving the arrows.

            It takes the room the arrows leave and is measured as a container, so the title
            can follow the size of the phone's text: with large text a row holds fewer
            letters, and the title steps down a size, then another, before it has to break.
            "September 2026", the longest, is 9.6 times the body's text size across in
            text-xl and 8.6 in text-lg, so each step comes just before its size stops
            fitting, and a month at normal size on a 320px phone keeps text-xl. When even
            the smallest step breaks, its lines start at the left, under the line below
            the title, and not centered over it. */}
        <div
          className="@container flex min-w-0 flex-1 flex-col items-start sm:flex-row sm:items-baseline sm:gap-4"
          data-testid="month-title-box"
        >
          <button
            onClick={() => (travel ? travel.toYear() : setCurrentView('year', 'drill-up'))}
            className="text-left text-xl @max-[9.75em]:text-lg @max-[8.75em]:text-base sm:text-2xl font-bold text-gray-900 hover:text-emerald-600 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1 rounded-lg px-1 -mx-1"
            aria-label={`Switch to year view for ${selectedYear}`}
            data-testid="month-title-button"
          >
            {formatMonthYear(displayDate)}
          </button>
          {soFar && <MonthSoFar figure={soFar} running={isCurrentMonth} />}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={handlePrevMonth}
            className="p-2.5 sm:p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center"
            aria-label="Previous month"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 19l-7-7 7-7"
              />
            </svg>
          </button>
          <button
            onClick={handleNextMonth}
            className="p-2.5 sm:p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center"
            aria-label="Next month"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>

      {/* Log Today Bar - current month only, at every width. In any other month a quiet bar
          that brings it back stands in its place.

          It used to be on the phone only, below 640px, and the sidebar only arrives at
          1024px, so between the two there was nothing on the screen that said where today
          is logged (#190). The desktop window opens at 800 at the least, so every desktop
          copy could land there. Above 1024 it is the same bar beside the sidebar: one way to
          log today at every width, rather than one per width.

          On a morning when yesterday is still open the bar carries a second row: under
          Today on the phone, beside it from 640px. Without a rescue it is the bar of any
          other morning. */}
      {/* In another month the bar stays where it is and turns quiet: white, a grey edge,
          the date in words and an arrow that turns back. It brings today's month back and
          opens nothing. The same box as the Today bar, so the calendar keeps its place
          between months, except by the height of the row about yesterday when that row is
          open in the month of today. On the first day it is there too, above the door:
          the door goes to today as well, but it opens the sheet. */}
      {!isCurrentMonth && (
        <TodayBarShell
          tone="quiet"
          day={today.getDate()}
          done={todayCompletedCount > 0}
          // gray-600 on white, 7.56:1.
          line={<div className="text-xs text-gray-600">{todayInWords}</div>}
          className="mb-4 rounded-xl"
          onClick={backToToday}
          data-testid="back-to-today-bar"
          aria-label={`Go to today, ${todayInWords}`}
        />
      )}

      {/* With no activities the door takes the bar's place, in any month: it leads to
          today, not to the month on screen. */}
      {activities.length === 0 && (
        <FirstDayDoor
          ref={doorRef}
          onOpenToday={() => {
            handleToday()
            handleDayClick(todayStr)
          }}
          onImport={onImport}
        />
      )}

      {isCurrentMonth && activities.length > 0 && (
        <div
          className={
            yesterdayIsOpen
              ? // No border and no clipping of its own: each row draws its own edge and
                // its own outer corners, so nothing drawn on a row is cut by the box.
                'mb-4 sm:flex'
              : 'contents'
          }
        >
          <TodayBarShell
            tone="today"
            ref={todayBarRef}
            day={today.getDate()}
            done={todayCompletedCount > 0}
            line={
              <div
                className={`text-xs ${secondDay ? 'text-gray-600' : 'text-gray-500'}`}
                data-testid="today-bar-line"
              >
                {secondDay
                  ? 'Log today to make 2 days in a row'
                  : `${todayCompletedCount}/${count(activities.length, 'activity', 'activities')}`}
              </div>
            }
            className={
              yesterdayIsOpen
                ? 'rounded-t-xl sm:w-auto sm:flex-1 sm:rounded-tr-none sm:rounded-bl-xl'
                : 'mb-4 rounded-xl'
            }
            onClick={() => handleDayClick(todayStr)}
            data-testid="log-today-bar"
            aria-label={`Log today: ${todayCompletedCount} of ${count(activities.length, 'activity', 'activities')} completed`}
          />
          {rescue !== null && (
            <YesterdayRow
              day={subDays(today, 1).getDate()}
              wouldBe={rescue}
              onOpen={() => handleDayClick(yesterdayStr)}
            />
          )}
        </div>
      )}

      {/* Calendar Grid */}
      <div className="rounded-xl border border-gray-200 overflow-hidden">
        <div
          key={`${selectedYear}-${selectedMonth}`}
          style={
            slideDirection
              ? {
                  animation: `${slideDirection === 'left' ? 'slide-from-right' : 'slide-from-left'} 250ms var(--ease-emphasized-decel) both`,
                }
              : undefined
          }
          className="bg-white"
        >
          {/* Day of Week Headers. The key above is the month and not the week start: a
              change of the setting redraws the grid in place rather than sliding it in. */}
          <div
            className="grid grid-cols-7 border-b border-gray-200 bg-gray-50"
            data-testid="weekday-header"
          >
            {header.map(({ day, short }) => (
              <div
                key={day}
                className="px-1 sm:px-2 py-2 sm:py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider"
              >
                {/* Show single letter on mobile, full abbreviation on larger screens */}
                <span className="sm:hidden">{short}</span>
                <span className="hidden sm:inline">{day}</span>
              </div>
            ))}
          </div>

          {/* Days Grid. A container, so the days can tell how many letters of the phone's
              text fit across them: with large text on a small phone, under 13.5 times the
              body's text size across the grid, a day keeps 2px of padding instead of 6px
              and shows one dot before its figure instead of two; under 10, its number is
              10px instead of 12px before the phone enlarges it. At normal size on a 320px
              phone the grid is 16.75 across, and none of it applies.

              A day is also at least 2.5 times that size tall: 60px as before until the text
              is past 150%, and then taller, so the figure after the dots, which the phone
              enlarges with the rest, is not cut at the foot of the day. */}
          <div
            className="@container grid grid-cols-7"
            style={{ '--done': done.fill, '--done-over': done.over } as CSSProperties}
          >
            {enrichedDays.map((day, index) => {
              const isLastRow = index >= 35
              const isLastColumn = (index + 1) % 7 === 0

              const isSelected = day.dateStr === selectedDate
              // #207: a day of this month with something in it wears the chosen color.
              // With None that color is the white of any other day, and the dots say it.
              const isDone = day.isCurrentMonth && day.logs.length > 0

              return (
                <button
                  key={day.dateStr}
                  onClick={() => handleDayClick(day.dateStr)}
                  data-done={isDone ? 'true' : undefined}
                  className={`
                    ripple-container relative min-h-[max(60px,2.5em)] sm:min-h-[80px] p-1.5 @max-[13.5em]:p-0.5 sm:p-2 text-left transition-colors
                    focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-700
                    ${!isLastRow ? 'border-b border-gray-200' : ''}
                    ${!isLastColumn ? 'border-r border-gray-200' : ''}
                    ${
                      // The fill says what the day is, and only that: done, in the month,
                      // or outside it. A day of another month stays grey, with its dots.
                      !day.isCurrentMonth
                        ? 'bg-gray-50'
                        : isDone
                          ? 'bg-(--done) hover:bg-(--done-over)'
                          : 'bg-white hover:bg-gray-50'
                    }
                    ${
                      // The ring says it is the day that is open, over whatever the fill
                      // is. It used to bring emerald-50 with it, which is now what a done
                      // day looks like, and its emerald-500 is 2.34:1 on that fill.
                      isSelected ? SELECTED : ''
                    }
                  `}
                  aria-label={`${day.dateStr}, ${count(day.logs.length, 'activity', 'activities')} completed${
                    day.dateStr === yesterdayStr && yesterdayIsOpen ? ', yesterday, still open' : ''
                  }`}
                >
                  {/* Day Number. Dashed is a day that exists and has not happened yet;
                      filled is a day that has. One rule, two places: today and the
                      yesterday that a run was walking into.

                      Today used to be filled emerald-500 with white whether or not
                      anything had been done, so the one strong green on the screen said
                      something untrue, and said it at 2.47:1 against a floor of 4.5.
                      Filled is emerald-700 now, which carries white at 5.36, and it is
                      only filled once there is something in the day. */}
                  <span
                    className={`
                      ${DAY_CIRCLE} sm:size-[max(1.75rem,calc(1.45em_+_4px))] sm:text-sm
                      ${tone(day, yesterdayStr, yesterdayIsOpen)}
                    `}
                  >
                    {day.date.getDate()}
                  </span>

                  {/* Activity Dots */}
                  {day.logs.length > 0 && (
                    // h-2: the row is as tall as its dots whatever "+N" measures, so the
                    // number sits at the same height in every cell of a row.
                    // From twelve on a phone the figure after the one dot is closer and
                    // smaller (#324): see the figure below.
                    <div
                      className={`flex h-2 items-center ${
                        day.logs.length > 11 ? 'gap-px' : 'gap-0.5'
                      } sm:gap-1 mt-1`}
                      aria-hidden="true"
                    >
                      {day.logs.slice(0, 3).map((log, at) => {
                        const activity = activityMap.get(log.activityId)
                        return (
                          <span
                            key={log.id}
                            // 8px at every width (#207). On the phone a fourth activity
                            // takes the third dot's place as "+2", so the line never wraps.
                            //
                            // forced-color-adjust-none: under Windows' high contrast the
                            // engine paints every background in the system's, and the
                            // dots were gone along with the fill, on main as well. A dot
                            // that keeps its color is what is left to say the day is done.
                            //
                            // And from twelve activities the second dot goes too (#324):
                            // "+10" does not fit beside two dots in a cell 44px wide, and
                            // one dot and "+11" does. So it does from four in a grid the
                            // phone's large text has made tight (see the grid above): at
                            // 320px with text at 130%, "+3" beside two dots was cut.
                            className={`w-2 h-2 shrink-0 rounded-full forced-color-adjust-none ${
                              (at === 2 && day.logs.length > 3) ||
                              (at === 1 && day.logs.length > 11)
                                ? 'hidden sm:inline-block'
                                : at === 1 && day.logs.length > 3
                                  ? '@max-[13.5em]:hidden'
                                  : ''
                            }`}
                            style={{
                              backgroundColor: activity?.color || '#10B981',
                            }}
                          />
                        )
                      })}
                      {day.logs.length > 3 && (
                        // gray-600: gray-500 is 4.84:1 on white and 4.40 on the palest
                        // pink, under the 4.5 a 10px figure needs.
                        <span className="text-[10px] leading-none sm:text-xs text-gray-600 font-medium">
                          {/* Two digits after the dot fit a 360px cell in a phone's
                              font at 10px, and not in a wider one such as DejaVu Sans, which
                              CI draws with: 9px, set tight and 1px from the dot, leaves room
                              in both. Three digits fit in none, so from a hundred it is 99+. */}
                          <span
                            className={
                              day.logs.length > 11
                                ? 'sm:hidden text-[9px] tracking-tight'
                                : 'sm:hidden @max-[13.5em]:hidden'
                            }
                          >
                            {day.logs.length > 100
                              ? '99+'
                              : `+${day.logs.length - (day.logs.length > 11 ? 1 : 2)}`}
                          </span>
                          {/* After the one dot of a tight grid: everything but that dot. */}
                          {day.logs.length <= 11 && (
                            <span className="hidden @max-[13.5em]:inline sm:hidden">
                              +{day.logs.length - 1}
                            </span>
                          )}
                          <span className="hidden sm:inline">+{day.logs.length - 3}</span>
                        </span>
                      )}
                    </div>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
})
