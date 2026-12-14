import { describe, it, expect } from 'vitest'
import { justUpdated, CHANGES_URL } from './whatsNew'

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
