import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { canonicalHex, sameColor } from '../../lib/colors'

export interface ColorOption {
  name: string
  value: string
}

export interface ColorPickerProps {
  /** Currently selected color value */
  value: string
  /** Callback when a color is selected */
  onChange: (color: string) => void
  /** Array of color options to display */
  colors: readonly ColorOption[]
  /**
   * Colors already taken by other activities. They are dimmed and announced as in use,
   * not removed: an option that quietly disappears is a worse surprise than one that
   * explains itself, and two activities sharing a color is allowed, just unhelpful.
   *
   * If every color is taken the dimming is dropped, because dimming all sixteen says
   * nothing and would make a palette that looks broken.
   */
  colorsInUse?: readonly string[]
  /** Optional label for the color picker. If not provided, label is screen-reader only */
  label?: string
  /** Size variant for the color buttons */
  size?: 'sm' | 'md'
  /** Optional test ID prefix for buttons */
  testIdPrefix?: string
  /** Optional className for the container */
  className?: string
  /** Center the color options */
  centered?: boolean
  /** Number of colors to show when collapsed (0 = show all) */
  collapsedCount?: number
  /** Automatically calculate collapsedCount to fit one row (overrides collapsedCount on mobile) */
  autoCollapse?: boolean
}

const sizeClasses = {
  sm: 'w-10 h-10 sm:w-6 sm:h-6',
  md: 'w-10 h-10 sm:w-8 sm:h-8',
}

const hoverScales = {
  sm: 'hover:scale-110',
  md: 'hover:scale-105',
}

/** Dot pixel widths on mobile (matches w-10 = 2.5rem = 40px) */
const DOT_SIZE_PX = 40
/** Gap in pixels (gap-2 = 0.5rem = 8px) */
const GAP_PX = 8
/** Mobile breakpoint matching Tailwind's sm: */
const SM_BREAKPOINT = 640

export const ColorPicker = memo(function ColorPicker({
  value,
  onChange,
  colors,
  colorsInUse,
  label = 'Color',
  size = 'md',
  testIdPrefix,
  className = '',
  centered = false,
  collapsedCount = 0,
  autoCollapse = false,
}: ColorPickerProps) {
  // Dropped when every color is taken: dimming all of them tells the person nothing and
  // makes the palette look broken, and repeating a color has to stay possible or the
  // seventeenth activity could not be created at all.
  //
  // Compared with sameColor rather than as strings: a backup can carry "#10b981" for the
  // green the palette writes "#10B981", and it is still the green somebody is using.
  // Spelled once, not on every question.
  const takenSet = useMemo(() => new Set((colorsInUse ?? []).map(canonicalHex)), [colorsInUse])
  const taken = (colorValue: string) => takenSet.has(canonicalHex(colorValue))
  const everyColorTaken = !!colorsInUse && colors.every((c) => taken(c.value))
  const isInUse = (colorValue: string) =>
    !everyColorTaken && !sameColor(colorValue, value) && taken(colorValue)

  const [expanded, setExpanded] = useState(false)
  const [autoCount, setAutoCount] = useState<number>(0)
  const containerRef = useRef<HTMLDivElement>(null)

  const measureAndSetCount = useCallback(() => {
    if (!autoCollapse || !containerRef.current) return
    // Only auto-collapse on mobile
    if (window.innerWidth >= SM_BREAKPOINT) {
      setAutoCount(0)
      return
    }
    // Subtract padding (p-2 = 8px each side) from measured width
    const width = containerRef.current.offsetWidth - 16
    if (width <= 0) {
      setAutoCount(0)
      return
    }
    const dotsPerRow = Math.floor((width + GAP_PX) / (DOT_SIZE_PX + GAP_PX))
    // Reserve 1 spot for the "+" button
    setAutoCount(Math.max(dotsPerRow - 1, 1))
  }, [autoCollapse])

  useEffect(() => {
    if (!autoCollapse) return

    /* eslint-disable react-hooks/set-state-in-effect */
    measureAndSetCount()
    /* eslint-enable react-hooks/set-state-in-effect */

    const container = containerRef.current
    if (!container) return

    const ro = new ResizeObserver(() => {
      measureAndSetCount()
    })
    ro.observe(container)

    return () => {
      ro.disconnect()
    }
  }, [autoCollapse, measureAndSetCount])

  const isSelected = (colorValue: string): boolean => sameColor(value, colorValue)

  // Use autoCount when autoCollapse is active, otherwise fall back to collapsedCount prop
  const effectiveCollapsedCount = autoCollapse ? autoCount : collapsedCount

  // A selected color past the collapsed row takes the row's last place, so it is seen
  // without unfolding the rest. The picker used to unfold all sixteen instead, with no way
  // to fold them back: that is what a phone got whenever the color offered to a new
  // activity was the eighth or later, as it is once seven are in use.
  //
  // Once there, it stays for as long as the picker is on the page, even after another
  // color in the row is chosen: the place is under somebody's finger, and if it changed at
  // the first tap a second tap there would choose something else. A later choice from
  // past the row, made unfolded, takes the place over.
  const selectedIndex = colors.findIndex((c) => sameColor(c.value, value))
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null)
  if (
    effectiveCollapsedCount > 0 &&
    selectedIndex >= effectiveCollapsedCount &&
    selectedIndex !== pinnedIndex
  ) {
    setPinnedIndex(selectedIndex)
  }
  const shouldShowAll = effectiveCollapsedCount <= 0 || expanded
  const visibleColors = shouldShowAll
    ? colors
    : pinnedIndex !== null && pinnedIndex >= effectiveCollapsedCount && pinnedIndex < colors.length
      ? [...colors.slice(0, effectiveCollapsedCount - 1), colors[pinnedIndex]]
      : colors.slice(0, effectiveCollapsedCount)
  const canToggle = effectiveCollapsedCount > 0 && colors.length > effectiveCollapsedCount

  return (
    <fieldset className={className}>
      <legend className={label ? 'block text-sm font-medium text-gray-700 mb-2' : 'sr-only'}>
        {label || 'Select color'}
      </legend>
      <div
        ref={containerRef}
        className={`flex flex-wrap gap-2 p-2 ${centered ? 'justify-center' : ''}`}
        role="radiogroup"
        aria-label={`Select ${label?.toLowerCase() || 'color'}`}
      >
        {visibleColors.map((color) => (
          // forced-color-adjust-none: Windows' high contrast paints every background in
          // the system's colour, and every swatch looked the same. The selection ring is a
          // shadow, which it also drops, so it stays too.
          <button
            key={color.value}
            type="button"
            onClick={() => onChange(color.value)}
            className={`
              ${sizeClasses[size]}
              rounded-full
              transition-all
              forced-color-adjust-none
              focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-emerald-500
              ${
                isSelected(color.value)
                  ? 'ring-2 ring-offset-2 ring-gray-400 scale-110'
                  : hoverScales[size]
              }
              ${isInUse(color.value) ? 'opacity-35' : ''}
            `}
            style={{ backgroundColor: color.value }}
            aria-label={
              isInUse(color.value) ? `${color.name} color, already in use` : `${color.name} color`
            }
            title={isInUse(color.value) ? 'In use by another activity' : undefined}
            role="radio"
            aria-checked={isSelected(color.value)}
            data-in-use={isInUse(color.value) ? 'true' : undefined}
            data-testid={
              testIdPrefix ? `${testIdPrefix}-${color.name.toLowerCase()}` : 'color-option'
            }
          />
        ))}
        {canToggle && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className={`${sizeClasses[size]} rounded-full border-2 border-dashed border-gray-300 flex items-center justify-center text-gray-400 text-base font-bold hover:border-gray-400 hover:text-gray-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-emerald-500`}
            aria-label={expanded ? 'Show fewer colors' : 'Show more colors'}
          >
            {expanded ? '\u2212' : '+'}
          </button>
        )}
      </div>
    </fieldset>
  )
})
