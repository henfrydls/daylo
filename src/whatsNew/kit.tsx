import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { doneColor } from '../lib/colors'
import type { WeekStart } from '../lib/weekStart'
import { FAR, PART } from './gestures'
import { threeWeeks, weekWidth } from './month'
import type { Local } from './types'

/**
 * The kit: small copies of the app's own pieces, which the gestures in gestures.ts know how
 * to move. Each piece draws itself as a drawing starts, or, with `still`, as it starts or
 * as it ends. The parts that move are marked `data-part`, with the names in PART.
 *
 * Only transform and opacity ever change. A selection that moves from one card to another
 * is two layers whose opacities cross, not a color that changes.
 */

/**
 * Three weeks of the person's month, as a strip of eight columns of which seven are seen:
 * the week drawn from `from`, and the first day of the next week waiting on the right.
 * Moved one column to the left, the strip is the same weeks drawn from the next day.
 */
export function MiniMonth({
  local,
  from,
  still,
}: {
  local: Local
  from: WeekStart
  still?: 'before' | 'now'
}) {
  const { letters, rows } = threeWeeks(local, from)
  const fill = doneColor(local.doneColor).fill
  const room = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  // The month's width is a multiple of seven pixels, so the strip, which is one column
  // wider, moves by a whole number of pixels and its text settles sharp.
  useLayoutEffect(() => {
    const element = room.current
    if (!element) return
    const measure = () => setWidth(weekWidth(element.clientWidth))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(element)
    return () => watch.disconnect()
  }, [])

  const small = still !== undefined
  const frame = { opacity: small ? 1 : 0 }

  return (
    <div ref={room}>
      <div
        data-testid="mini-month"
        className="relative mx-auto w-full overflow-hidden rounded-lg bg-white"
        style={width > 0 ? { width: `${width}px` } : undefined}
      >
        <div
          data-part={PART.week}
          className="relative grid w-[calc(100%*8/7)] grid-cols-8 will-change-transform"
          style={still === 'now' ? { transform: 'translateX(-12.5%)' } : undefined}
        >
          {letters.map((letter, at) => (
            <span
              key={`head-${at}`}
              className="h-6 border-b border-gray-200 bg-gray-50 text-center text-[0.625em] leading-6 font-semibold text-gray-500"
            >
              {letter}
            </span>
          ))}
          {rows.map((row, r) =>
            row.map((cell) => (
              <div
                key={`${r}-${cell.date}`}
                data-date={cell.date}
                className={`${small ? 'h-8' : 'h-10'} border-r border-gray-200 pt-1 pl-[5px] ${
                  r < 2 ? 'border-b' : ''
                } ${cell.inMonth ? '' : 'bg-gray-50'} ${cell.inMonth && !cell.done ? 'bg-white' : ''}`}
                style={cell.done ? { backgroundColor: fill } : undefined}
              >
                <span
                  className={`flex items-center justify-center rounded-full font-medium ${
                    small ? 'size-4 text-[0.625em]' : 'size-[18px] text-[0.6875em]'
                  } ${
                    cell.today
                      ? 'bg-emerald-700 text-white'
                      : cell.inMonth
                        ? 'text-gray-900'
                        : 'text-gray-400'
                  }`}
                >
                  {cell.day}
                </span>
                <span
                  className={`flex gap-0.5 pl-0.5 ${small ? 'mt-px h-[5px]' : 'mt-[3px] h-1.5'}`}
                >
                  {cell.dots.map((color, at) => (
                    <i
                      key={at}
                      data-dot
                      className={`${small ? 'size-[5px]' : 'size-1.5'} rounded-full forced-color-adjust-none`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </span>
              </div>
            ))
          )}
          {/* What says which day is the first of the week: one over each copy of it, and
              they travel with the strip. */}
          {['left-0', 'left-[87.5%]'].map((place) => (
            <i
              key={place}
              data-part={PART.weekFrame}
              className={`pointer-events-none absolute top-0 bottom-0 w-[12.5%] rounded-md bg-emerald-500/12 shadow-[inset_0_0_0_2px_var(--color-emerald-600)] ${place}`}
              style={frame}
            />
          ))}
        </div>
        {/* The edge, drawn over the strip rather than around it, so it takes no width
            from the seven columns. */}
        <span className="pointer-events-none absolute inset-0 rounded-lg border border-gray-200" />
      </div>
    </div>
  )
}

export interface ChoiceOption {
  id: string
  name: string
  /** A short line over the name, as the real card has: the week's letters. */
  letters?: readonly string[]
}

/**
 * A row of the cards Settings chooses with, in small, and the finger that presses one. The
 * chosen look and both weights of the name are layers, so a choice can melt from one card
 * to the other.
 */
export function MiniChoice({
  options,
  chosen,
  tapOn,
}: {
  options: readonly ChoiceOption[]
  chosen: string
  tapOn?: string
}) {
  const tapAt = options.findIndex((option) => option.id === tapOn)
  return (
    <div
      className="relative mt-3 grid gap-2"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        const on = option.id === chosen
        const name = (
          <>
            {option.letters && (
              <span className="flex gap-[3px] text-[0.5625em] font-semibold">
                {option.letters.map((letter, at) => (
                  <span key={at}>{letter}</span>
                ))}
              </span>
            )}
            {option.name}
          </>
        )
        const layer = 'absolute inset-0 flex flex-col items-center justify-center gap-[5px]'
        return (
          <div
            key={option.id}
            data-part={PART.choice(option.id)}
            className="relative min-h-[50px] rounded-lg border border-gray-200 bg-white text-[0.75em] leading-[1.333]"
          >
            <span
              data-part={PART.chosen(option.id)}
              className="absolute -inset-px rounded-lg border border-emerald-700 bg-emerald-50 ring-1 ring-emerald-700"
              style={{ opacity: on ? 1 : 0 }}
            >
              <svg
                className="absolute top-[7px] right-[7px] size-3.5 text-emerald-700"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 8.5l3.2 3.2L13 5" />
              </svg>
            </span>
            <span
              data-part={PART.plain(option.id)}
              className={`${layer} text-gray-600`}
              style={{ opacity: on ? 0 : 1 }}
            >
              {name}
            </span>
            <span
              data-part={PART.bold(option.id)}
              className={`${layer} font-semibold text-gray-900`}
              style={{ opacity: on ? 1 : 0 }}
            >
              {name}
            </span>
          </div>
        )
      })}
      {tapAt >= 0 && <Tap left={((tapAt + 0.5) / options.length) * 100} />}
    </div>
  )
}

/** Where a finger or a pointer lands: a circle, drawn where the press will be. */
export function Tap({ left }: { left: number }) {
  const style: CSSProperties = {
    left: `${left}%`,
    opacity: 0,
    transform: FAR,
  }
  return (
    <span
      data-part={PART.finger}
      className="pointer-events-none absolute top-1/2 -mt-5 -ml-5 size-10 rounded-full bg-emerald-700/20 shadow-[inset_0_0_0_2px_var(--color-emerald-700)]"
      style={style}
    />
  )
}
