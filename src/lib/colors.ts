/**
 * An empty day, week or legend box under forced colors (Windows' high contrast): the
 * system's background and a thin gray border, at the same size, since the border is drawn
 * inside the box. The fills that carry meaning keep Daylo's colours there
 * (`forced-color-adjust-none`), and Daylo's light gray for "nothing" was then the brightest
 * thing on a dark high-contrast screen, ahead of the days that were done.
 */
export const EMPTY_IN_FORCED_COLORS =
  'forced-colors:bg-[Canvas] forced-colors:border forced-colors:border-[GrayText]'

export const HEATMAP_COLORS = {
  0: 'bg-gray-100', // --level-0: #F3F4F6
  1: 'bg-emerald-100', // --level-1: #D1FAE5
  2: 'bg-emerald-300', // --level-2: #6EE7B7
  3: 'bg-emerald-400', // --level-3: #34D399
  4: 'bg-emerald-500', // --level-4: #10B981
} as const

export const ACTIVITY_COLORS = [
  // Primary 8 — most visually distinct (shown collapsed)
  { name: 'Green', value: '#10B981' },
  { name: 'Blue', value: '#3B82F6' },
  { name: 'Purple', value: '#8B5CF6' },
  { name: 'Pink', value: '#EC4899' },
  { name: 'Orange', value: '#F59E0B' },
  { name: 'Red', value: '#EF4444' },
  { name: 'Teal', value: '#14B8A6' },
  { name: 'Slate', value: '#64748B' },
  // Extended palette
  { name: 'Indigo', value: '#6366F1' },
  { name: 'Cyan', value: '#06B6D4' },
  { name: 'Lime', value: '#84CC16' },
  { name: 'Amber', value: '#D97706' },
  { name: 'Rose', value: '#F43F5E' },
  { name: 'Sky', value: '#0EA5E9' },
  { name: 'Fuchsia', value: '#D946EF' },
  { name: 'Emerald', value: '#059669' },
] as const

/**
 * What a completed day can wear in the month (#207): nothing, or one of five colors.
 *
 * The five are all as pale as the green the Today bar and a ticked row already wear
 * (emerald-50): between 2.6 and 3.5 away from white on the scale where that green is 3.0.
 * They are Tailwind's -50 of emerald, sky, violet, rose and yellow, written as hex so they
 * can be handed to the grid as custom properties.
 *
 * `none` is the month as it was before there was a fill: a completed day is a white day
 * with its dots. Its `fill` and `over` are the white and the gray-50 of a day with nothing
 * in it, so the grid draws it without knowing it is a special case.
 *
 * `over` is the fill under a pointer, the -100 of the same family. `edge` is only for the
 * swatch in Settings, whose fill would not show on a white panel: 3:1 or more on white.
 * Pink's is pink-600 and not rose-600, which reads as red; yellow's is a step darker than
 * yellow-600, which is 2.93. None's is gray-500: the one swatch with no hue in it.
 *
 * Five colors and not seven: at this lightness teal is the green again (1.0 apart on that
 * scale) and gray is the cell of another month (0.1). Blue and purple are already the
 * closest pair, at 1.6.
 */
export const DONE_COLORS = [
  { id: 'none', name: 'None', fill: '#FFFFFF', over: '#F9FAFB', edge: '#6A7282' },
  { id: 'green', name: 'Green', fill: '#ECFDF5', over: '#D0FAE5', edge: '#009966' },
  { id: 'blue', name: 'Blue', fill: '#F0F9FF', over: '#DFF2FE', edge: '#0084D1' },
  { id: 'purple', name: 'Purple', fill: '#F5F3FF', over: '#EDE9FE', edge: '#7F22FE' },
  { id: 'pink', name: 'Pink', fill: '#FFF1F2', over: '#FFE4E6', edge: '#E60076' },
  { id: 'yellow', name: 'Yellow', fill: '#FEFCE8', over: '#FEF9C2', edge: '#CA8100' },
] as const

type DoneColor = (typeof DONE_COLORS)[number]
export type DoneColorId = DoneColor['id']

// The default is second in the list, after None. The type is what holds it there: move
// the rows and this line stops compiling.
const GREEN: Extract<DoneColor, { id: 'green' }> = DONE_COLORS[1]

/** What somebody who never chose gets. */
export const DEFAULT_DONE_COLOR: DoneColorId = GREEN.id

/**
 * The entry for a stored id, or the default green for one this build does not know: a
 * color is not a reason to refuse to open somebody's data. Green and not none, because an
 * id nobody here knows was a color to whoever chose it. The stored id is left as it is,
 * so a build that does know it draws it again.
 */
export function doneColor(id: string): DoneColor {
  return DONE_COLORS.find((c) => c.id === id) ?? GREEN
}

/**
 * A hex color in one spelling: uppercase, six digits. A backup can carry "#10b981" or
 * "#1B9", which an import accepts, and read as written the first is not the #10B981 the
 * palette calls green.
 */
export function canonicalHex(color: string): string {
  const hex = color.trim().toUpperCase()
  return /^#[0-9A-F]{3}$/.test(hex)
    ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
    : hex
}

/** Whether two hex colors are the same color, however each is written. */
export function sameColor(a: string, b: string): boolean {
  return canonicalHex(a) === canonicalHex(b)
}

/**
 * The color a new activity starts on: the first in the palette that no activity wears
 * yet. Starting every one on the first color made two or three activities created
 * without touching the picker all the same green, and their dots in the month could not
 * be told apart.
 *
 * Compared with sameColor, the way the picker decides which colors to dim, so what is
 * offered is never one the picker shows as taken. When every color is taken the first
 * one is offered, as before: repeating a color is allowed, just unhelpful.
 */
export function firstFreeColor(colorsInUse: readonly string[]): string {
  const taken = new Set(colorsInUse.map(canonicalHex))
  const free = ACTIVITY_COLORS.find((c) => !taken.has(canonicalHex(c.value)))
  return (free ?? ACTIVITY_COLORS[0]).value
}

export function getHeatmapColor(level: 0 | 1 | 2 | 3 | 4): string {
  return HEATMAP_COLORS[level]
}

export function calculateHeatmapLevel(
  completedCount: number,
  totalActivities: number
): 0 | 1 | 2 | 3 | 4 {
  if (totalActivities === 0 || completedCount === 0) return 0
  const percentage = (completedCount / totalActivities) * 100
  if (percentage <= 25) return 1
  if (percentage <= 50) return 2
  if (percentage <= 75) return 3
  return 4
}
