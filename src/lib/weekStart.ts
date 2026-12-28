/**
 * The day a week starts on (#348): Sunday, as Daylo always had it, or Monday.
 *
 * Stored as a word and read through weekStartsOn, the way the other two looks in Settings
 * are: a copy written by a later build may hold a word this one does not know, and that is
 * drawn as Sunday and left as it was (#322).
 */
export type WeekStart = 'sunday' | 'monday'

/** What a week starts on as date-fns and Date.getDay() count it: 0 for Sunday, 1 for Monday. */
export type WeekStartsOn = 0 | 1

/** For a new copy and for every copy that had Daylo before there was a choice. */
export const DEFAULT_WEEK_START: WeekStart = 'sunday'

export const WEEK_STARTS: readonly { id: WeekStart; name: string }[] = [
  { id: 'sunday', name: 'Sunday' },
  { id: 'monday', name: 'Monday' },
]

/** The day the stored word names, or Sunday for a word this build does not know. */
export function weekStartsOn(stored: string): WeekStartsOn {
  return stored === 'monday' ? 1 : 0
}

/** A list of the seven days given from Sunday, in the order the week is drawn. */
export function inWeekOrder<T>(fromSunday: readonly T[], on: WeekStartsOn): T[] {
  return [...fromSunday.slice(on), ...fromSunday.slice(0, on)]
}

/** How many days of its week come before this one: the column it sits in. */
export function daysBefore(date: Date, on: WeekStartsOn): number {
  return (date.getDay() - on + 7) % 7
}
