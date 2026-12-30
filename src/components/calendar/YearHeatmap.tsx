import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent, FocusEvent } from 'react'
import { buildYearGrid } from '../../lib/yearGrid'
import { formatDate, formatDisplayDate } from '../../lib/dates'
import { useToday } from '../../lib/today'
import { EMPTY_IN_FORCED_COLORS, getHeatmapColor } from '../../lib/colors'
import { weekStartsOn, type WeekStartsOn } from '../../lib/weekStart'
import { useCalendarStore } from '../../store'
import type { HeatmapLevel } from '../../types'

/** A column of the year: an 11px day and the 3px gap after it. */
const WEEK = 14
/** How many weeks after today's are in view when the year opens on it. */
const WEEKS_AFTER_TODAY = 2

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * Only three are written, or the column becomes a wall of letters: Monday, Wednesday and
 * Friday, the only ones that are not the same letter as another day, in whichever rows
 * they fall (#348). With Monday on top, the first row is labelled, which is what says so.
 */
const WEEKDAY_LABELS: Record<WeekStartsOn, readonly string[]> = {
  0: ['', 'M', '', 'W', '', 'F', ''],
  1: ['M', '', 'W', '', 'F', '', ''],
}

interface YearHeatmapProps {
  year: number
  dayData: Map<string, { completedCount: number; level: HeatmapLevel }>
  /** How many habits existed on the day being painted. See habitsThatExistedOn. */
  habitsOn: (dateStr: string, completedThatDay: number) => number
  selectedDate: string | null
  onSelectDate: (date: string) => void
  /**
   * One activity's own row rather than the whole year's total: its colour on the days it
   * happened, and labels that say done or not done. A single activity on a day has no
   * degrees, so the five heatmap levels have nothing to say about it.
   */
  activity?: { name: string; color: string; done: ReadonlySet<string> }
  /**
   * Off for every row but the first when several grids are stacked: the columns line up,
   * so one set of month names speaks for all of them and repeating it is noise.
   */
  showMonthLabels?: boolean
}

function describe(date: Date, completedCount: number, totalActivities: number): string {
  const what =
    totalActivities > 0 ? `${completedCount} of ${totalActivities} completed` : 'No activities yet'
  return `${formatDisplayDate(date)} — ${what}`
}

/**
 * The year as one continuous heatmap: a column per week, seven rows, the day the week
 * starts on at the top.
 *
 * Three things here are deliberate, and all three come from what WebKitGTK did to the old
 * year view in 1.1.3, measured again in this engine before any of this was written:
 *
 *  - Cells are a fixed number of pixels and the grid flows down the column. Nothing here
 *    can be sized from its content, so a cell cannot resize the row it sits in.
 *  - Hover and focus draw a box-shadow ring, never a transform. A scaled box feeds back
 *    into grid sizing in WebKit; a shadow only paints.
 *  - That ring is on :focus and not :focus-visible, which is the one place in the app
 *    where it is. The arrows move focus by calling focus() on the next cell, and WebKit
 *    does not count script-moved focus as keyboard-initiated: measured in CI, the ring
 *    vanished there and a keyboard user had nothing to follow. The grid is not on the
 *    phone, so the ring a tap would leave is not the trap it is elsewhere, and on a click
 *    it reads as the day you picked. The @webkit guard is what caught this.
 *  - One listener on the wrapper and one tooltip node answer for every cell. At a row per
 *    activity this is four thousand cells, and a tooltip each would be four thousand
 *    subscriptions to keep in step.
 */
export const YearHeatmap = memo(function YearHeatmap({
  year,
  dayData,
  habitsOn,
  selectedDate,
  onSelectDate,
  activity,
  showMonthLabels = true,
}: YearHeatmapProps) {
  const startsOn = weekStartsOn(useCalendarStore((s) => s.weekStart))
  const { weeks, monthLabels } = useMemo(() => buildYearGrid(year, startsOn), [year, startsOn])
  // The app's day, not the clock's: see useTodayDate.
  const today = useToday()
  const gridRef = useRef<HTMLDivElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)

  // It opens on today (#357). From 1024 to 1150px wide, and from 640 to 852, the year is
  // wider than its card, and it opened on January: from the summer on, today was out of
  // view with nothing to say it was there. So in this year it is scrolled until today's
  // column is in view, two weeks before the right edge, with the weeks before it filling
  // the rest. In another year, January. Where it all fits, the browser keeps it at 0.
  //
  // Only on opening and on a change of year, so the person's own scrolling stays where they
  // put it: a day logged or chosen, a new day, a resize leave it alone. Set at once, not
  // scrolled to, and on the heatmap itself, not with scrollIntoView, which would also move
  // the page; nothing is focused. Before paint, so January is never seen first.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const cell = today.startsWith(`${year}-`)
      ? scroller.querySelector<HTMLElement>(`[data-date="${today}"]`)
      : null
    if (!cell) {
      scroller.scrollLeft = 0
      return
    }
    // From the layout, not from getBoundingClientRect: the view opens with a scale that
    // the rectangles include (726px measured for 672). The scroller is `relative`, so it
    // is the cell's offsetParent, and offsetLeft does not move with scrolling.
    const todayEnds = cell.offsetLeft + cell.offsetWidth
    scroller.scrollLeft = Math.max(0, todayEnds + WEEKS_AFTER_TODAY * WEEK - scroller.clientWidth)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on a change of year only, on purpose: see above
  }, [year])
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null)
  // The one cell that answers to Tab. The arrows move it, so the grid is a single stop on
  // the way through the page rather than three hundred and seventy-one.
  const [tabStop, setTabStop] = useState<string | null>(null)

  const show = useCallback((cell: HTMLElement) => {
    const text = cell.dataset.label
    if (!text) return
    const box = cell.getBoundingClientRect()
    setTip({ text, x: box.left + box.width / 2, y: box.top })
  }, [])

  const handlePointerOver = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-label]')
      if (cell) show(cell)
    },
    [show]
  )

  const handlePointerLeave = useCallback(() => setTip(null), [])

  // focusin, not focus: focus does not bubble, and the whole point is to hear about cells
  // without subscribing to each one. A keyboard reader gets the same tooltip the pointer
  // does, which is the only reason the grid says anything at all to them.
  const handleFocus = useCallback(
    (event: FocusEvent<HTMLDivElement>) => {
      const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-label]')
      if (cell) show(cell)
    },
    [show]
  )

  const handleBlur = useCallback(() => setTip(null), [])

  const handleKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-date]')
    if (!cell || !gridRef.current) return

    // Down and up move a day, left and right move a week, because that is what the
    // columns are. Arrowing right along a row would jump seven days a press otherwise.
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key]
    if (step === undefined) return
    event.preventDefault()

    const cells = Array.from(gridRef.current.querySelectorAll<HTMLElement>('[data-date]'))
    const next = cells[cells.indexOf(cell) + step]
    if (!next) return
    setTabStop(next.dataset.date ?? null)
    next.focus()
  }, [])

  const firstDate = useMemo(() => weeks.flat().find((date): date is Date => date !== null), [weeks])
  const currentTabStop = tabStop ?? (firstDate ? formatDate(firstDate) : null)

  return (
    <div className="w-full">
      {/* Room for the rings, which are 2px shadows around a day and are clipped by the
          heatmap: 2px on the right of the grid, which comes out of the gap after the
          letters so the year starts to scroll at the same width as before (it fits from
          1151 and 853px), and 2px above a row with no month names over it. The scroll
          padding is the letters and a ring: the arrows scroll a focused day into view
          only as far as the edge, which is under the letters, and left a day there. */}
      <div
        ref={scrollerRef}
        className={`relative flex scroll-pl-[18px] overflow-x-auto pb-1 ${
          showMonthLabels ? '' : 'pt-[2px]'
        }`}
        data-testid="year-heatmap"
      >
        {/* The weekday column is in the heatmap that scrolls, and sticks to its left edge so
            it does not slide away: the year opens scrolled to today, and the letters were
            gone from the first look. White behind them and the 6px after them, which used
            to be the gap, so the days scroll under them and not through them. */}
        <div
          className={`sticky left-0 z-10 grid shrink-0 bg-white pr-1.5 text-[10px] leading-[11px] text-gray-400 ${
            showMonthLabels ? 'pt-[18px]' : ''
          }`}
          style={{ gridTemplateRows: 'repeat(7, 11px)', rowGap: '3px' }}
          aria-hidden="true"
          data-testid="weekday-letters"
        >
          {WEEKDAY_LABELS[startsOn].map((label, row) => (
            <div key={row}>{label}</div>
          ))}
        </div>

        <div className="pr-[2px]">
          {showMonthLabels ? (
            <div
              className="grid text-[10px] leading-[14px] text-gray-500"
              style={{ gridTemplateColumns: `repeat(${weeks.length}, 11px)`, columnGap: '3px' }}
              aria-hidden="true"
            >
              {monthLabels.map(({ month, column }) => (
                <div
                  key={month}
                  className="whitespace-nowrap"
                  style={{ gridColumnStart: column + 1, gridColumnEnd: 'span 4' }}
                >
                  {MONTHS[month]}
                </div>
              ))}
            </div>
          ) : null}

          <div
            ref={gridRef}
            className="grid"
            style={{
              gridTemplateRows: 'repeat(7, 11px)',
              gridAutoColumns: '11px',
              gridAutoFlow: 'column',
              gap: '3px',
            }}
            role="group"
            aria-label={activity ? `${activity.name} in ${year}` : `Activity calendar for ${year}`}
            onPointerOver={handlePointerOver}
            onPointerLeave={handlePointerLeave}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
          >
            {weeks.map((week, column) =>
              week.map((date, row) => {
                if (!date) {
                  return <div key={`pad-${column}-${row}`} aria-hidden="true" />
                }

                const key = formatDate(date)
                const { completedCount = 0, level = 0 } = dayData.get(key) ?? {}
                const wasDone = activity?.done.has(key) ?? false
                const label = activity
                  ? `${formatDisplayDate(date)} — ${activity.name}${wasDone ? '' : ' not'} done`
                  : describe(date, completedCount, habitsOn(formatDate(date), completedCount))
                const isSelected = selectedDate === key

                return (
                  <button
                    key={key}
                    type="button"
                    tabIndex={key === currentTabStop ? 0 : -1}
                    onClick={() => {
                      setTabStop(key)
                      onSelectDate(key)
                    }}
                    style={activity && wasDone ? { backgroundColor: activity.color } : undefined}
                    // forced-color-adjust-none: Windows' high contrast paints every
                    // background in the system's colour, and the whole year was one
                    // colour. Its rings are shadows, which it also drops, so they stay too.
                    className={`h-[11px] w-[11px] rounded-[2px] forced-color-adjust-none ${
                      activity ? getHeatmapColor(0) : getHeatmapColor(level)
                    } ${(activity ? !wasDone : level === 0) ? EMPTY_IN_FORCED_COLORS : ''} ${
                      isSelected
                        ? 'shadow-[0_0_0_1px_#fff,0_0_0_2px_var(--color-emerald-600)]'
                        : key === today
                          ? 'shadow-[0_0_0_1px_#fff,0_0_0_2px_var(--color-blue-500)]'
                          : ''
                    } hover:shadow-[0_0_0_1px_#fff,0_0_0_2px_var(--color-gray-500)] focus:shadow-[0_0_0_1px_#fff,0_0_0_2px_var(--color-emerald-600)] focus:outline-none`}
                    aria-label={label}
                    data-label={label}
                    data-date={key}
                    data-level={level}
                    data-testid="day-cell"
                  />
                )
              })
            )}
          </div>
        </div>
      </div>

      {/* Fixed, so showing it cannot move a single cell, and pointer-events off so it
          cannot steal the hover that is keeping it open. */}
      {tip && (
        <div
          role="tooltip"
          data-testid="heatmap-tooltip"
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full rounded-md bg-gray-900 px-2 py-1 text-xs whitespace-nowrap text-white"
          style={{ left: tip.x, top: tip.y - 6 }}
        >
          {tip.text}
        </div>
      )}
    </div>
  )
})
