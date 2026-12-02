import { useMemo, memo } from 'react'
import { formatDate, getYearDays, parseDateString } from '../../lib/dates'
import { useTodayDate } from '../../lib/today'
import { plural } from '../../lib/plural'

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

interface YearProgressBarProps {
  year: number
  logsByDate: Map<string, number>
  totalActivities: number
  /**
   * The person's first day (lib/firstDay). The year it falls in is counted from it, as the
   * month is: somebody a week in read "6 of 329 days so far" beside a November of 6 of 7.
   * Every other year is counted whole.
   */
  firstDay?: string | null
}

export const YearProgressBar = memo(function YearProgressBar({
  year,
  logsByDate,
  totalActivities,
  firstDay = null,
}: YearProgressBarProps) {
  // The app's day, not the clock's: see useTodayDate.
  const today = useTodayDate()
  const isThisYear = year === today.getFullYear()

  const { activeDays, totalDaysElapsed, percentage, bestMonth } = useMemo(() => {
    const yearDays = getYearDays(year)

    // Count days elapsed up to today, from the person's first day in the year they began.
    const from =
      firstDay !== null && firstDay.startsWith(`${year}-`) ? parseDateString(firstDay) : null
    const elapsed = yearDays.filter((d) => d <= today && (from === null || d >= from)).length

    // Count days with at least one completion
    // Days gone by only: the bar reads "N of M days", and M stops at today, so a day still
    // to come counted on the left would be claiming the impossible.
    const limit = formatDate(today)
    const daysWithActivity = new Set<string>()
    logsByDate.forEach((count, dateStr) => {
      if (count > 0 && dateStr.startsWith(String(year)) && dateStr <= limit) {
        daysWithActivity.add(dateStr)
      }
    })

    const active = daysWithActivity.size
    const pct = elapsed > 0 ? Math.round((active / elapsed) * 100) : 0

    // Best month by active days count
    const monthCounts = new Array(12).fill(0)
    daysWithActivity.forEach((dateStr) => {
      const monthIdx = parseInt(dateStr.substring(5, 7), 10) - 1
      monthCounts[monthIdx]++
    })

    // "Best: Nov" in the first month of using Daylo names the only month there is, so it
    // waits until days have been done in two different months, counted over everything ever
    // logged up to today and not over the year on screen: "only one month" is the first
    // month of use, and somebody with years behind them would otherwise lose "Best" every
    // January. Once there are two, any year with a day done names its best month, even a
    // year on screen that had only one.
    const monthsEverDone = new Set<string>()
    logsByDate.forEach((count, dateStr) => {
      if (count > 0 && dateStr <= limit) monthsEverDone.add(dateStr.substring(0, 7))
    })
    let bestMonthIdx = 0
    let bestMonthCount = 0
    for (let i = 0; i < 12; i++) {
      if (monthCounts[i] > bestMonthCount) {
        bestMonthCount = monthCounts[i]
        bestMonthIdx = i
      }
    }

    return {
      activeDays: active,
      totalDaysElapsed: elapsed,
      percentage: pct,
      bestMonth: monthsEverDone.size > 1 && bestMonthCount > 0 ? MONTHS_SHORT[bestMonthIdx] : null,
    }
  }, [year, logsByDate, today, firstDay])

  if (totalActivities === 0) {
    return null
  }

  return (
    <div className="space-y-2" data-testid="year-progress-bar">
      {/* Progress bar */}
      <div
        className="w-full bg-gray-100 rounded-full h-2.5 overflow-hidden"
        role="progressbar"
        aria-valuenow={percentage}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Year progress: ${percentage}%`}
      >
        <div
          className="bg-emerald-500 h-full rounded-full transition-all duration-500"
          style={{ width: `${percentage}%` }}
        />
      </div>

      {/* Stats row */}
      <div className="flex items-center justify-between text-xs text-gray-500">
        {/* "N of M days so far" and not "N/M days active". The slash never said what the
            second number was: Henfry read 20/277 on his phone and took the 277 for a
            mistake, when it was the days of the year that had gone by. "So far" only while
            the year is running; once it has ended every day of it has gone by, and the
            words would be promising days that are never coming.
            The percentage is those two numbers divided, so it sits with them. It used to sit
            on the right after "Best: Oct", and Henfry read "Best: Oct 16%" as October's share,
            when October's own card said 68%. */}
        <span>
          <span className="font-semibold text-gray-700">{activeDays}</span> of {totalDaysElapsed}{' '}
          {plural(totalDaysElapsed, 'day', 'days')}
          {isThisYear ? ' so far' : ''}
          <span aria-hidden="true"> · </span>
          <span className="font-semibold text-emerald-600">{percentage}%</span>
        </span>
        {/* The run that is still going is not here. It is in the header, on every screen,
            and this row sat under it saying the same number a second time. */}
        {bestMonth && (
          <span>
            Best: <span className="font-semibold text-gray-700">{bestMonth}</span>
          </span>
        )}
      </div>
    </div>
  )
})
