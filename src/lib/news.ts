import { isNewer } from './updater'

/**
 * What the visual what's new keeps on the device (1.6.6): the version it is counting, the
 * visits its pill in the header has been counted in, whether that pill is closed for good,
 * and the marks in place (`<NewHere>`) already seen or used. Kept in the store as `news`,
 * with everything else, and never sent: not in the check-in, not in an export.
 *
 * Its own count. It shares nothing with the update pill's fields (`updateNoticeSeenFor`,
 * `updateNoticeVisits`): that pill counts the version offered, this one the version running,
 * and one pair of fields for both would have each start the other again. The rule is the
 * same one, though (lib/updatePill.ts): three visits, and a visit already counted keeps the
 * pill for the rest of it. Which visit counted last is not kept: a launch is a new visit.
 */
export interface News {
  version: string
  visits: number
  done: boolean
  seen: string[]
}

export const NEWS_PILL_VISITS = 3

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasItsShape(value: Record<string, unknown>): boolean {
  return (
    Number.isInteger(value.visits) &&
    (value.visits as number) >= 0 &&
    typeof value.done === 'boolean' &&
    Array.isArray(value.seen) &&
    value.seen.every((id) => typeof id === 'string')
  )
}

/**
 * What is kept of the stored news when Daylo opens. Never a reason for the rescue screen:
 * the worst a wrong value can cost is a pill that does not show.
 *
 * The version is read first. News from a newer version than this one (somebody went back
 * from 1.6.7 to 1.6.6) is kept as it is, whatever it holds: that version may keep more than
 * this one knows, and when it runs again it finds its news where it left them. Anything
 * else with no version, a version that is not text, or the wrong shape, opens as nothing.
 */
export function keptNews(stored: unknown, thisVersion: string): unknown {
  if (!isPlainObject(stored) || typeof stored.version !== 'string') return null
  if (isNewer(stored.version, thisVersion)) return stored
  return hasItsShape(stored) ? stored : null
}

/** The news of the version running, or null: none, of another version, or not readable. */
export function ownNews(stored: unknown, thisVersion: string): News | null {
  const kept = keptNews(stored, thisVersion)
  if (!isPlainObject(kept) || kept.version !== thisVersion) return null
  return hasItsShape(kept) ? (kept as unknown as News) : null
}

/**
 * The news to keep on the first launch after an update: started afresh over nothing or over
 * an older version's, and left as they are when they are this version's already or a newer
 * one's.
 */
export function startNews(stored: unknown, thisVersion: string): unknown {
  const kept = keptNews(stored, thisVersion)
  if (isPlainObject(kept) && !isNewer(thisVersion, kept.version as string)) return kept
  return { version: thisVersion, visits: 0, done: false, seen: [] }
}

/**
 * Whether the pill may be in the header in this visit: not closed, and fewer than three
 * visits counted, or this visit already counted (it stays for the rest of the visit).
 */
export function newsPillDue(news: News, countedIn: number | null, visit: number): boolean {
  if (news.done) return false
  return countedIn === visit || news.visits < NEWS_PILL_VISITS
}

/** One more visit counted, or null when this one is counted already or there are three. */
export function countNewsVisit(
  news: News,
  countedIn: number | null,
  visit: number
): { news: News; countedIn: number } | null {
  if (news.done || countedIn === visit || news.visits >= NEWS_PILL_VISITS) return null
  return { news: { ...news, visits: news.visits + 1 }, countedIn: visit }
}

/** The pill closed for good in this version: pressed, or giving way to an update. */
export function closeNews(news: News): News {
  return news.done ? news : { ...news, done: true }
}

/** A mark in place seen or used: it does not come back in this version. */
export function seeNews(news: News, id: string): News {
  return news.seen.includes(id) ? news : { ...news, seen: [...news.seen, id] }
}
