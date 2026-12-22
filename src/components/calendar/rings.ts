/**
 * The two rings the month grid puts on a day number, kept in one place because the Today
 * bar draws the second one too.
 *
 * Dashed is a day that exists and has not happened yet. Today wears it in green and 2px;
 * a yesterday that is still open wears it in grey and 1px. Two differences and not one:
 * gray-500 and emerald-700 are almost the same lightness (4.84 and 5.36 against white,
 * 1.11 between them), so somebody who cannot tell the hue apart would see two identical
 * rings if only the colour changed. The weight shows without colour. gray-500 is 4.84:1
 * on white and 4.63 on the grey cell of the month before, and an outline needs 3.
 */
export const TODAY_RING = 'border-2 border-dashed border-emerald-700 text-gray-900'
export const YESTERDAY_RING = 'border border-dashed border-gray-500 text-gray-900'

/**
 * The circle a day's number sits in, in the month and in the sample of it in Settings.
 *
 * 24px, as it always was, until the phone's text is large enough to need more: Android
 * makes the number bigger with the size of text chosen in its settings and leaves the
 * circle as it is, and at 200% today's "22" came out of its ring. So the circle is also at
 * least 1.45 times its own text size, plus the 4px of the ring, which keeps two digits of
 * Roboto inside the round line; at the normal 12px that is 21.4px, under the 24 it was.
 *
 * Inside a grid that is a container (`@container`), a grid under 10 times the body's text
 * size across draws the number at 10px instead of 12px before the phone enlarges it: at
 * 320px with text at 200% a circle for 24px digits is wider than the day.
 */
export const DAY_CIRCLE =
  'inline-flex items-center justify-center size-[max(1.5rem,calc(1.45em_+_4px))] text-xs @max-[10em]:text-[10px] font-medium rounded-full'
