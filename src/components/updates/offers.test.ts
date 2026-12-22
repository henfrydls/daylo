import { describe, it, expect } from 'vitest'
import { isOffer } from './offers'

/**
 * Which states are an offer, which is the pill in the header (#325). The rest narrate
 * something under way or how it went, in the card above the calendar.
 */
describe('isOffer', () => {
  it('is an offer for Update, the downloads page and the APK download', () => {
    expect(isOffer({ kind: 'available', version: '1.6.2' })).toBe(true)
    expect(isOffer({ kind: 'elsewhere', version: '1.6.2' })).toBe(true)
    expect(isOffer({ kind: 'download', version: '1.6.2' })).toBe(true)
  })

  it('is not an offer while an update is being taken, or once it has gone wrong', () => {
    expect(isOffer({ kind: 'downloading', percent: null })).toBe(false)
    expect(isOffer({ kind: 'installing' })).toBe(false)
    expect(isOffer({ kind: 'restart' })).toBe(false)
    expect(isOffer({ kind: 'unverified' })).toBe(false)
    expect(isOffer({ kind: 'download-failed' })).toBe(false)
    expect(isOffer({ kind: 'install-failed' })).toBe(false)
  })
})
