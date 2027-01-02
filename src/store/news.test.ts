import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useCalendarStore, STORAGE_KEY } from './index'
import { useRescueStore } from './rescue'
import { NEWS_VERSION } from '../lib/whatsNew'

const reopen = vi.hoisted(() => vi.fn())
vi.mock('../lib/reopen', () => ({ reopen }))

/**
 * The what's new kept here (lib/news.ts), read the three ways it can be: of a version this
 * build knows and readable, of a newer version, or not readable. Never the rescue screen.
 * Kept under the version of the news this build carries (NEWS_VERSION): its own, or in a
 * version in silence the last version's.
 */
const settle = () => new Promise((done) => setTimeout(done, 20))
const newer = (version: string) => {
  const [major, minor, patch] = version.split('.').map(Number)
  return `${major}.${minor}.${patch + 1}`
}

async function open(news: unknown) {
  // A write still waiting would answer instead of the disk: let it land first.
  await settle()
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ state: { activities: [], logs: [], checkinEnabled: false, news }, version: 0 })
  )
  await useCalendarStore.persist.rehydrate()
}

describe('the stored what is new, when Daylo opens', () => {
  beforeEach(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await settle()
    localStorage.clear()
    useRescueStore.setState({ failure: null })
    useCalendarStore.setState({ news: null, _newsCountedIn: null, _visit: 0 })
  })

  it('opens readable news of this version as they are', async () => {
    const news = { version: NEWS_VERSION, visits: 2, done: false, seen: ['week-start'] }
    await open(news)
    expect(useRescueStore.getState().failure).toBeNull()
    expect(useCalendarStore.getState().news).toEqual(news)
  })

  it('opens news it cannot read as no news, and never the rescue screen', async () => {
    for (const wrong of [
      { visits: 1 },
      { version: 166, visits: 1, done: false, seen: [] },
      { version: NEWS_VERSION, visits: 'two', done: false, seen: [] },
      'news',
      [1, 2],
    ]) {
      useCalendarStore.setState({ news: { version: 'left from before' } })
      await open(wrong)
      expect(useRescueStore.getState().failure).toBeNull()
      expect(useCalendarStore.getState().news).toBeNull()
      await settle()
    }
  })

  it('keeps news of a newer version, and writes them back byte for byte', async () => {
    const later = { version: newer(NEWS_VERSION), visits: 'kept', more: { a: [1, 2] } }
    await open(later)
    expect(useRescueStore.getState().failure).toBeNull()
    expect(useCalendarStore.getState().news).toEqual(later)

    // Something else is written, and the news go back to the disk untouched.
    useCalendarStore.getState().markOpened()
    useCalendarStore.getState().startNews()
    useCalendarStore.getState().countNewsVisit()
    useCalendarStore.getState().closeNews()
    useCalendarStore.getState().seeNews('week-start')
    await settle()
    const written = JSON.parse(localStorage.getItem(STORAGE_KEY)!).state.news
    expect(JSON.stringify(written)).toBe(JSON.stringify(later))
  })
})

describe('the news of this version, in the store', () => {
  beforeEach(() => {
    useCalendarStore.setState({ news: null, _newsCountedIn: null, _visit: 0 })
  })

  it('starts them once, and counts a visit once', () => {
    const store = useCalendarStore.getState()
    store.startNews()
    expect(useCalendarStore.getState().news).toEqual({
      version: NEWS_VERSION,
      visits: 0,
      done: false,
      seen: [],
    })
    useCalendarStore.getState().countNewsVisit()
    useCalendarStore.getState().countNewsVisit()
    expect(useCalendarStore.getState().news).toMatchObject({ visits: 1 })
    useCalendarStore.setState({ _visit: 1 })
    useCalendarStore.getState().countNewsVisit()
    expect(useCalendarStore.getState().news).toMatchObject({ visits: 2 })
    useCalendarStore.getState().startNews()
    expect(useCalendarStore.getState().news).toMatchObject({ visits: 2 })
  })

  it('closes them and keeps a mark seen, without touching the update pill', () => {
    useCalendarStore.setState({ updateNoticeSeenFor: '9.9.9', updateNoticeVisits: 2 })
    useCalendarStore.getState().startNews()
    useCalendarStore.getState().countNewsVisit()
    useCalendarStore.getState().closeNews()
    useCalendarStore.getState().seeNews('week-start')
    expect(useCalendarStore.getState().news).toMatchObject({ done: true, seen: ['week-start'] })
    expect(useCalendarStore.getState()).toMatchObject({
      updateNoticeSeenFor: '9.9.9',
      updateNoticeVisits: 2,
    })
  })

  it('does nothing to news that are not this version', () => {
    useCalendarStore.setState({ news: null })
    useCalendarStore.getState().countNewsVisit()
    useCalendarStore.getState().closeNews()
    useCalendarStore.getState().seeNews('week-start')
    expect(useCalendarStore.getState().news).toBeNull()
  })
})

describe('what is never sent', () => {
  it('is not in a backup', async () => {
    const { exportToJSON, exportToCSV } = await import('../lib/dataExport')
    useCalendarStore.getState().startNews()
    const { activities, logs } = useCalendarStore.getState()
    expect(exportToJSON(activities, logs)).not.toMatch(/news/)
    expect(exportToCSV(activities, logs)).not.toMatch(/news/)
  })
})
