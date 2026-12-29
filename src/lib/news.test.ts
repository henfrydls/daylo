import { describe, expect, it } from 'vitest'
import {
  NEWS_PILL_VISITS,
  closeNews,
  countNewsVisit,
  keptNews,
  newsPillDue,
  ownNews,
  seeNews,
  startNews,
  type News,
} from './news'

const fresh = (over: Partial<News> = {}): News => ({
  version: '1.6.6',
  visits: 0,
  done: false,
  seen: [],
  ...over,
})

describe('what is kept of the stored news, read on opening', () => {
  it('keeps nothing when there is nothing', () => {
    expect(keptNews(undefined, '1.6.6')).toBeNull()
    expect(keptNews(null, '1.6.6')).toBeNull()
  })

  it('keeps news of this version or an older one that has its shape', () => {
    expect(keptNews(fresh(), '1.6.6')).toEqual(fresh())
    expect(keptNews(fresh({ version: '1.6.5', visits: 2 }), '1.6.6')).toEqual(
      fresh({ version: '1.6.5', visits: 2 })
    )
  })

  it('drops what has no version, or a version that is not text', () => {
    expect(keptNews({ visits: 1, done: false, seen: [] }, '1.6.6')).toBeNull()
    expect(keptNews({ version: 166, visits: 1, done: false, seen: [] }, '1.6.6')).toBeNull()
    expect(keptNews('1.6.6', '1.6.6')).toBeNull()
    expect(keptNews([fresh()], '1.6.6')).toBeNull()
  })

  it('drops news of this version or an older one with the wrong shape', () => {
    for (const wrong of [
      { ...fresh(), visits: -1 },
      { ...fresh(), visits: 1.5 },
      { ...fresh(), visits: '1' },
      { ...fresh(), done: 'no' },
      { ...fresh(), seen: 'week-start' },
      { ...fresh(), seen: [3] },
      { ...fresh({ version: '1.6.5' }), done: null },
    ]) {
      expect(keptNews(wrong, '1.6.6')).toBeNull()
    }
  })

  it('keeps news of a newer version exactly as it is, whatever it holds', () => {
    const later = { version: '1.6.7', visits: 'whatever', extra: { a: 1 } }
    expect(keptNews(later, '1.6.6')).toBe(later)
  })
})

describe('the news of this version', () => {
  it('is the stored news only when it is of this version', () => {
    expect(ownNews(fresh(), '1.6.6')).toEqual(fresh())
    expect(ownNews(fresh({ version: '1.6.5' }), '1.6.6')).toBeNull()
    expect(ownNews({ version: '1.6.7' }, '1.6.6')).toBeNull()
    expect(ownNews(null, '1.6.6')).toBeNull()
  })
})

describe('starting the news of an update', () => {
  it('starts afresh over nothing, or over an older version', () => {
    expect(startNews(null, '1.6.6')).toEqual(fresh())
    expect(
      startNews(fresh({ version: '1.6.5', visits: 3, done: true, seen: ['week-start'] }), '1.6.6')
    ).toEqual(fresh())
  })

  it('leaves news of this version as it is', () => {
    const counted = fresh({ visits: 2, seen: ['week-start'] })
    expect(startNews(counted, '1.6.6')).toBe(counted)
  })

  it('leaves news of a newer version as it is', () => {
    const later = { version: '1.7.0', anything: true }
    expect(startNews(later, '1.6.6')).toBe(later)
  })
})

describe('whether the pill is due in a visit', () => {
  it('is due for its first three visits', () => {
    expect(NEWS_PILL_VISITS).toBe(3)
    expect(newsPillDue(fresh(), null, 0)).toBe(true)
    expect(newsPillDue(fresh({ visits: 2 }), null, 4)).toBe(true)
    expect(newsPillDue(fresh({ visits: 3 }), null, 4)).toBe(false)
  })

  it('stays for the rest of the visit that counted the third', () => {
    expect(newsPillDue(fresh({ visits: 3 }), 4, 4)).toBe(true)
    expect(newsPillDue(fresh({ visits: 3 }), 4, 5)).toBe(false)
  })

  it('is never due once closed', () => {
    expect(newsPillDue(fresh({ done: true }), null, 0)).toBe(false)
    expect(newsPillDue(fresh({ done: true, visits: 1 }), 0, 0)).toBe(false)
  })
})

describe('counting a visit', () => {
  it('counts a visit once', () => {
    const once = countNewsVisit(fresh(), null, 2)
    expect(once).toEqual({ news: fresh({ visits: 1 }), countedIn: 2 })
    expect(countNewsVisit(once!.news, once!.countedIn, 2)).toBeNull()
  })

  it('counts the next visit', () => {
    expect(countNewsVisit(fresh({ visits: 1 }), 2, 3)).toEqual({
      news: fresh({ visits: 2 }),
      countedIn: 3,
    })
  })

  it('counts nothing past three, or once closed', () => {
    expect(countNewsVisit(fresh({ visits: 3 }), 2, 3)).toBeNull()
    expect(countNewsVisit(fresh({ done: true }), null, 3)).toBeNull()
  })
})

describe('closing and seeing', () => {
  it('closes for good', () => {
    expect(closeNews(fresh({ visits: 1 }))).toEqual(fresh({ visits: 1, done: true }))
  })

  it('keeps each mark seen once', () => {
    const seen = seeNews(fresh(), 'week-start')
    expect(seen.seen).toEqual(['week-start'])
    expect(seeNews(seen, 'week-start')).toBe(seen)
  })
})
