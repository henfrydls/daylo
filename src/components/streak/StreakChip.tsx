import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flameLevelFor } from './flameLevels'
import { StreakFlame } from './StreakFlame'
import { isARun } from '../../lib/streaks'

/** The drawing of the chip, shared with its unseen copy that measures "days". */
const PILL =
  'inline-flex h-9 items-center gap-1 rounded-full pr-3.5 pl-2.5 text-sm font-semibold whitespace-nowrap text-gray-900 tabular-nums'

/** How long one digit waits before the next, when the number walks. */
const A_DIGIT_AT_A_TIME = 100

/**
 * The furthest the number will walk rather than jump.
 *
 * A digit at a time is a nice touch over a step or two and a hostage situation over a
 * hundred. Importing a backup takes the run from 0 to whatever it was, and at a tenth of a
 * second a digit, 128 days would be twelve and a half seconds of a number ticking in the
 * header while somebody waits to find out what they have. The same the other way: deleting
 * one old log can break a run of 30 into 3, and counting that loss out loud is the last
 * thing anybody needs.
 *
 * Three, because what this is for is the ordinary day where the number goes up by one.
 */
const AS_FAR_AS_IT_WALKS = 3

interface StreakChipProps {
  /**
   * Days in a row, ending today or yesterday. Under two there is no run to speak of, and
   * no chip (see isARun).
   */
  streak: number
  /** Whether today is already in it, which is what the flame says without words. */
  todayDone: boolean
  /** Opens (or closes again) the streak sheet. */
  onOpen: () => void
  /** Whether the sheet is open, for whoever is listening rather than looking. */
  expanded: boolean
  /**
   * In a row that may not have room for "days": the phone's header, with the text at 200%
   * on a 320px screen (#343). The chip measures the room its row leaves it and, when "3
   * days" does not fit, says "3" beside its flame. It counts a notice pill in the same row
   * at its narrowest, its icon alone, so the run gives way only after the pill has given
   * all it can. What a screen reader hears does not change.
   */
  fit?: boolean
}

/**
 * The run, in the header, where it cannot be scrolled away from, and the way into the
 * streak sheet.
 *
 * It is a button since the streak sheet: pressing it shows the run, the best there has
 * been and the last two weeks. The drawing is the one Henfry picked from the R-09 round
 * (look D): the soft green it always had, no border, a pill, a flame for the mark, and the
 * words a step heavier. The soft green with no border is still what keeps it from reading
 * as a second gear; the pointer, a step darker under it, and a ring for the keyboard are
 * what say it can be pressed.
 *
 * The flame grows with the run (flameLevels.ts) and takes the colour of its step, from the
 * house green to fire at 30 days and blue at a year. Only the flame changes: the pill keeps
 * its soft green and its width at every step, so a long run is never a louder button.
 *
 * Nothing at all with no run. A chip reading "0 days" tells somebody who has just missed a
 * day that they have nothing, in the one place on the screen they cannot look away from,
 * and it would be the first thing they see every morning until they started again.
 *
 * Nor with a run of one day (the product owner's call, 1 December): one day is not a run
 * yet, so the chip arrives on the second day in a row and the first thing it ever says is
 * "2 days". That also takes away the hollow ember that sat in the header the morning after
 * a single day.
 *
 * The desktop is the reason this exists at both widths rather than only on the phone: 107
 * of the 115 copies are desktop, and the Statistics tile that used to carry this number is
 * gone.
 */
export const StreakChip = forwardRef<HTMLButtonElement, StreakChipProps>(function StreakChip(
  { streak, todayDone, onOpen, expanded, fit = false },
  ref
) {
  const walking = useWalkingNumber(streak)
  // A number below a run was never on screen, so the chip does not walk up from it: the
  // render that brings it back says the real number at once, without waiting for the walk
  // to notice. Without this the second day began by showing "1 day" and walking to 2.
  const shown = isARun(walking) ? walking : streak
  // The flame follows the number on screen, not the one it is walking to, so the two change
  // in the same frame and never disagree during the walk.
  const level = flameLevelFor(shown)
  const [roomForDays, withDaysRef] = useRoomForDays(fit)

  if (!isARun(streak)) return null

  // Always the plural: there is no chip for one day.
  const said = `${streak} days in a row, ${todayDone ? 'today included' : 'today not logged yet'}`

  return (
    <>
      <button
        ref={ref}
        type="button"
        data-testid="streak-chip"
        onClick={onOpen}
        // The visible words come first in the name, so somebody who says what they see
        // ("4 days") reaches it.
        aria-label={`${said}. Show your streak`}
        aria-haspopup="dialog"
        aria-expanded={expanded}
        // 44px tall, the gear's height, so the header keeps the height it has without a run:
        // a 48px button made the row 4px taller the moment a run began. The 48px Henfry asked
        // for, around a drawing of 36, is the ::before, which reaches 2px above and below and
        // answers a press as the button does, without taking any room in the row.
        className="group relative inline-flex h-11 cursor-pointer items-center focus:outline-none before:absolute before:inset-x-0 before:-inset-y-0.5"
      >
        {/* The ring goes on the drawing and not on the button, so it goes round what is
          seen. emerald-700 and not the emerald-500 the rest of the app uses: 5.36:1 on
          white against 2.47, and a focus indicator needs 3. gray-900 on emerald-50 is
          16.85:1. */}
        <span
          data-testid="streak-pill"
          className={`${PILL} transition-colors group-focus-visible:ring-2 group-focus-visible:ring-emerald-700 group-focus-visible:ring-offset-2 ${
            expanded ? 'bg-emerald-100' : 'bg-emerald-50 group-hover:bg-emerald-100'
          }`}
        >
          <StreakFlame level={level} lit={todayDone} />
          <span aria-hidden="true">{roomForDays ? `${shown} days` : shown}</span>
        </span>
      </button>
      {/* The pill as it is with "days", out of the flow and unseen: what the words need.
          Beside the button and not in it, so the chip's text stays what is seen. */}
      {fit ? (
        <span
          ref={withDaysRef}
          aria-hidden="true"
          className={`${PILL} pointer-events-none invisible absolute top-0 left-0`}
          data-testid="streak-pill-with-days"
        >
          {/* The flame's room, h-5 w-5 as StreakFlame draws it, without a second flame. */}
          <span className="h-5 w-5 shrink-0" />
          <span>{shown} days</span>
        </span>
      ) : null}
    </>
  )
})

/**
 * The number walks to its new value instead of being replaced.
 *
 * It is the whole of the movement in this version: no slide, no bounce, nothing that moves
 * on its own while somebody is reading. A digit at a time is enough to be noticed and
 * little enough to be ignored.
 *
 * The walking number is for the eye only. What a screen reader is told is the real number
 * from the first frame, because somebody listening should not have to wait out an animation
 * to hear what their streak is.
 */
function useWalkingNumber(target: number): number {
  const [shown, setShown] = useState(target)
  const previous = useRef(target)

  useEffect(() => {
    if (previous.current === target) return
    const from = previous.current
    previous.current = target

    // The movement is JavaScript, so the CSS rule that turns animation off never reaches
    // it and it has to ask for itself. Nor does it walk to or from a number with no chip
    // (under two days): there is nothing on screen to walk.
    const tooFar = Math.abs(target - from) > AS_FAR_AS_IT_WALKS
    const unseen = !isARun(from) || !isARun(target)
    if (tooFar || unseen || prefersLessMovement()) {
      setShown(target)
      return
    }

    let value = shown
    let timer: ReturnType<typeof setTimeout>
    const step = () => {
      value += Math.sign(target - value)
      setShown(value)
      // Stop at the target. A counter that walks past it is one that was written with a
      // timer and never watched.
      if (value !== target) timer = setTimeout(step, A_DIGIT_AT_A_TIME)
    }
    timer = setTimeout(step, A_DIGIT_AT_A_TIME)
    return () => clearTimeout(timer)
    // `shown` is read once to start from wherever the digits are, and is deliberately not
    // a dependency: listing it would restart the walk on every step it takes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  return shown
}

/**
 * Whether somebody has asked their system for less movement.
 *
 * Read when the number changes rather than once at mount: the setting can be turned on
 * while the app is open, and a component that only asked at startup would keep moving for
 * the rest of the session.
 */
function prefersLessMovement(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/** What is left of the gap between the name and the header's row, at the least, in px. */
const NEAR_THE_NAME = 4

/**
 * Whether "days" fits beside the number, measured in the row the chip sits in: the row's
 * width, less its other children and the gaps between them, against the chip with "days".
 * A notice pill counts at its narrowest (NoticePill's `data-pill-narrowest`), so that the
 * answer does not depend on whether the pill has measured itself yet, and the pill, which
 * gives way first, still gets to keep its word when the run leaves it room.
 *
 * Measured rather than decided by the width of the screen or the digits of the run, for the
 * pill's reason: both depend on the font, and the font is the system's.
 */
function useRoomForDays(fit: boolean) {
  const withDaysRef = useRef<HTMLSpanElement>(null)
  const [room, setRoom] = useState(true)

  // Before the first paint, so a chip that does not fit is never drawn with "days".
  useLayoutEffect(() => {
    const withDays = withDaysRef.current
    // Beside the chip's button, in HeaderStreak's box, which is in the row.
    const box = withDays?.parentElement
    const row = box?.parentElement
    if (!fit || !withDays || !box || !row) return
    const widthOf = (element: Element) =>
      (element.querySelector('[data-pill-narrowest]') ?? element).getBoundingClientRect().width
    const measure = () => {
      const others = [...row.children].filter((e) => e !== box)
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0
      const free =
        row.getBoundingClientRect().width -
        others.reduce((sum, e) => sum + widthOf(e), 0) -
        gap * others.length
      // The row may reach into the gap between it and the name, as it always has, so long
      // as the name keeps NEAR_THE_NAME of it. Without this the run lost "days" at 360px
      // with a pill and the text at 200%, where it had fitted with 7px to spare.
      const beside = row.parentElement
      const gapToName = beside ? parseFloat(getComputedStyle(beside).columnGap) || 0 : 0
      const slack = Math.max(0, gapToName - NEAR_THE_NAME)
      setRoom(free + slack >= withDays.getBoundingClientRect().width)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    // The row (the screen turning, the text size), the copy with "days" (the run growing a
    // digit, the font arriving), and the others in the row, a pill by its narrowest copy:
    // the pill's own width changes because of this chip, its narrowest does not.
    const resized = new ResizeObserver(measure)
    const watch = () => {
      resized.disconnect()
      resized.observe(row)
      resized.observe(withDays)
      for (const other of row.children)
        if (other !== box) resized.observe(other.querySelector('[data-pill-narrowest]') ?? other)
    }
    watch()
    // And something coming into the row or leaving it, which changes nothing about the
    // row's own width: the pill, when the answer about a new version comes after the header
    // is drawn, or when What's new is opened and leaves.
    const changed = new MutationObserver(() => {
      watch()
      measure()
    })
    changed.observe(row, { childList: true })
    return () => {
      resized.disconnect()
      changed.disconnect()
    }
  }, [fit])

  return [room || !fit, withDaysRef] as const
}
