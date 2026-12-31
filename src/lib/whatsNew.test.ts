import { describe, it, expect } from 'vitest'
import { changesUrlFor, justUpdated, newsOnLaunch, CHANGES_URL } from './whatsNew'

describe('whether this launch is the first one after an update', () => {
  it('is not, on a new installation: everything is new to it', () => {
    expect(justUpdated('new', null, '1.6.3')).toBe(false)
  })

  it('is, for a copy with things stored and no version: it comes from before 1.6.3', () => {
    expect(justUpdated('update', null, '1.6.3')).toBe(true)
    expect(justUpdated('decided', null, '1.6.3')).toBe(true)
  })

  it('is, when the version that last ran is older', () => {
    expect(justUpdated('decided', '1.6.2', '1.6.3')).toBe(true)
    expect(justUpdated('decided', '1.5.10', '1.6.0')).toBe(true)
  })

  it('is not, when the same version runs again', () => {
    expect(justUpdated('decided', '1.6.3', '1.6.3')).toBe(false)
  })

  it('is not, going back to an older version', () => {
    expect(justUpdated('decided', '1.6.4', '1.6.3')).toBe(false)
  })
})

it('sends the whole list of changes to a page the opener can open', () => {
  expect(CHANGES_URL).toBe('https://github.com/henfrydls/daylo/blob/main/CHANGELOG.md')
})

// The section of that page for a version: GitHub names a heading's anchor by its text with
// the dots taken out, "## 1.6.6" as #166.
it("sends a version's changes to its own section of that page", () => {
  expect(changesUrlFor('1.6.6')).toBe(
    'https://github.com/henfrydls/daylo/blob/main/CHANGELOG.md#166'
  )
  expect(changesUrlFor('1.6.10')).toBe(
    'https://github.com/henfrydls/daylo/blob/main/CHANGELOG.md#1610'
  )
})

/**
 * What the first launch of a version does with the news it carries: its own, or, in a
 * version in silence, the last version's that had some (changelog.d/NEWS-OF).
 */
describe('the news on the first launch of a version', () => {
  const own = { version: '1.6.6', note: 'Monday.' }
  const carried = { version: '1.6.6', note: 'Monday.' }
  const launch = (
    lastVersionRan: string | null,
    news: { version: string; note: string } | null,
    thisVersion = news?.version ?? '1.6.7',
    start: 'new' | 'update' | 'decided' = 'decided'
  ) => newsOnLaunch({ start, lastVersionRan, thisVersion, news })

  describe('of a version with news of its own', () => {
    it('starts them after an update', () => {
      expect(launch('1.6.5', own)).toBe('start')
    })
    it('does nothing when the same version runs again, or an older one', () => {
      expect(launch('1.6.6', own)).toBe('nothing')
      expect(launch('1.6.7', own)).toBe('nothing')
    })
    it('starts them for a copy from before versions were written down', () => {
      expect(launch(null, own)).toBe('start')
    })
    it('does nothing on a new installation', () => {
      expect(launch(null, own, '1.6.6', 'new')).toBe('nothing')
    })
  })

  describe('of a version in silence that carries the last news', () => {
    it('starts them for somebody who never ran the version they are of', () => {
      expect(launch('1.6.5', carried, '1.6.7')).toBe('start')
      expect(launch('1.5.4', carried, '1.6.7')).toBe('start')
    })
    // They had them in 1.6.6, read or not: a pill left open there closes, and nothing new.
    it('closes them for somebody coming from the version they are of', () => {
      expect(launch('1.6.6', carried, '1.6.7')).toBe('close')
    })
    it('does nothing once this version has run', () => {
      expect(launch('1.6.7', carried, '1.6.7')).toBe('nothing')
    })
    it('starts them for a copy from before versions were written down, as a version with news does', () => {
      expect(launch(null, carried, '1.6.7')).toBe('start')
    })
    it('does nothing on a new installation', () => {
      expect(launch(null, carried, '1.6.7', 'new')).toBe('nothing')
    })
    it('compares as versions, not as text', () => {
      const ten = { version: '1.6.10', note: 'x' }
      expect(launch('1.6.9', ten, '1.6.11')).toBe('start')
      expect(launch('1.6.10', ten, '1.6.11')).toBe('close')
    })
  })

  it('does nothing in a version in silence that carries nothing', () => {
    expect(launch('1.6.5', null, '1.6.7')).toBe('nothing')
  })
})
