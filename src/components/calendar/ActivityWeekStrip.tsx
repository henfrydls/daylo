import { memo, useMemo } from 'react'
import { buildWeekBlocks } from '../../lib/weekBlocks'
import { formatDate } from '../../lib/dates'
import { EMPTY_IN_FORCED_COLORS } from '../../lib/colors'
import { count } from '../../lib/plural'
import { isARun } from '../../lib/streaks'
import { weekStartsOn } from '../../lib/weekStart'
import { useCalendarStore } from '../../store'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * How solid a week looks, by the days done in it. Taken from the approved design rather
 * than invented: seven steps, and a week with nothing is not a faint version of the colour
 * but plain grey, so an empty run reads as empty at a glance.
 */
const OPACITY_BY_DAYS = [0, 0.3, 0.45, 0.6, 0.72, 0.84, 0.92, 1] as const

interface ActivityWeekStripProps {
  name: string
  color: string
  done: ReadonlySet<string>
  /** The week this ends on: today, or the last week of a year already over. */
  end: Date
  days: number
  streak: number
}

/**
 * One activity's half year, a block per week.
 *
 * A phone cannot show three hundred and sixty five squares and mean anything by them.
 * Twenty six blocks fit across a 360 pixel screen at a size a thumb can aim at, and the
 * week is the unit somebody thinks in anyway: "I went four times last week".
 */
export const ActivityWeekStrip = memo(function ActivityWeekStrip({
  name,
  color,
  done,
  end,
  days,
  streak,
}: ActivityWeekStripProps) {
  const startsOn = weekStartsOn(useCalendarStore((s) => s.weekStart))
  const blocks = useMemo(() => buildWeekBlocks(done, end, startsOn), [done, end, startsOn])
  const first = blocks[0].start
  const last = blocks[blocks.length - 1].start

  return (
    <div
      className="@container border-b border-gray-100 py-3.5 last:border-b-0"
      data-testid={`strip-${name}`}
    >
      {/* The days and the run go under the name when the row is under 13 times the text size
          across: with the phone's text at 200% on a 320px or a 360px screen they ran past
          the card. At normal size the row is wider than that everywhere. */}
      <div className="mb-2 flex items-baseline justify-between gap-x-2 @max-[13em]:flex-wrap">
        <span className="flex items-center gap-2 text-[15px] font-semibold text-gray-900">
          <i
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
          {name}
        </span>
        <span className="text-xs whitespace-nowrap text-gray-500">
          {/* A run of nothing is not a run, and one day is not a run yet: "0 streak" and
              "1 streak" said nothing, so the days stand alone until two in a row. */}
          {count(days, 'day', 'days')}
          {isARun(streak) ? ` · ${streak} streak` : null}
        </span>
      </div>

      <div
        className="grid gap-[3px]"
        style={{ gridTemplateColumns: `repeat(${blocks.length}, 1fr)` }}
        role="group"
        aria-label={`${name}, the last ${blocks.length} weeks`}
      >
        {blocks.map((block) => (
          <i
            key={formatDate(block.start)}
            // forced-color-adjust-none: in Windows' high contrast every block took the
            // system's background, and the strip was a row of identical boxes.
            className={`h-[22px] rounded-[3px] forced-color-adjust-none ${
              block.days === 0 ? `bg-gray-100 ${EMPTY_IN_FORCED_COLORS}` : ''
            }`}
            style={
              block.days === 0
                ? undefined
                : { backgroundColor: color, opacity: OPACITY_BY_DAYS[block.days] }
            }
            role="img"
            aria-label={`Week of ${MONTHS[block.start.getMonth()]} ${block.start.getDate()}: ${block.days} of 7 days`}
            data-testid="week-block"
            data-days={block.days}
          />
        ))}
      </div>

      {/* A gap between the three, and the middle one centered on its lines: with the
          phone's text at 200% on a 320px screen it broke into two lines and its first ran
          into the month, as "Juneach block is one". */}
      <div
        className="mt-1 flex justify-between gap-x-2 text-[10px] text-gray-400"
        aria-hidden="true"
      >
        <span>{MONTHS[first.getMonth()]}</span>
        <span className="text-center">each block is one week</span>
        <span>{MONTHS[last.getMonth()]}</span>
      </div>
    </div>
  )
})
