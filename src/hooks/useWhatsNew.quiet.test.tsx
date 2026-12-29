import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useCalendarStore } from '../store'
import { useWhatsNew } from './useWhatsNew'

/** A build whose version changelog.d/SILENT names: it ships in silence. */
vi.mock('../lib/whatsNew', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/whatsNew')>()),
  RELEASE_IS_QUIET: true,
}))

beforeEach(() => {
  useCalendarStore.setState({
    _hasHydrated: true,
    _checkinStart: 'decided',
    activities: [{ id: 'a1', name: 'Read', color: '#10B981', createdAt: '', updatedAt: '' }],
    lastVersionRan: '0.9.0',
    news: null,
  })
})

describe('a version that ships in silence', () => {
  it('says nothing after the update, and is still written down as having run', async () => {
    const { result } = renderHook(() =>
      useWhatsNew({ offer: false, updating: false, hasActivities: true })
    )
    await act(async () => {})
    expect(result.current.up).toBe(false)
    expect(result.current.thisVisit).toBe(false)
    expect(useCalendarStore.getState().lastVersionRan).toBe(__APP_VERSION__)
    expect(useCalendarStore.getState().news).toBeNull()
  })
})
