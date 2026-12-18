import { describe, it, expect } from 'vitest'
import {
  countVisit,
  spendVisits,
  updatePillDue,
  UPDATE_PILL_VISITS,
  type PillVisits,
} from './updatePill'

/** Nothing counted yet, on the first visit of a launch. */
const fresh: PillVisits = {
  updateNoticeSeenFor: null,
  updateNoticeVisits: 0,
  _updateNoticeCountedIn: null,
  _visit: 0,
}

/** `visits` visits counted for `version`, the last of them `visit`s ago. */
const after = (version: string, visits: number, visit = 0): PillVisits => ({
  updateNoticeSeenFor: version,
  updateNoticeVisits: visits,
  _updateNoticeCountedIn: null,
  _visit: visit,
})

/** The visit `state` is on, counted, then a new visit. */
const nextVisit = (state: PillVisits): PillVisits => ({ ...state, _visit: state._visit + 1 })

describe('the pill in the header, by visits (#325)', () => {
  it('is in the header for three visits', () => {
    expect(UPDATE_PILL_VISITS).toBe(3)
  })

  it('comes for a version never counted, and that visit is the first', () => {
    expect(updatePillDue('1.6.5', fresh)).toBe(true)
    expect(countVisit('1.6.5', fresh)).toEqual({
      updateNoticeSeenFor: '1.6.5',
      updateNoticeVisits: 1,
      _updateNoticeCountedIn: 0,
    })
  })

  it('counts visits 1, 2 and 3, and is gone on the fourth', () => {
    let state = fresh
    const seen: boolean[] = []
    for (let i = 0; i < 5; i++) {
      const due = updatePillDue('1.6.5', state)
      seen.push(due)
      if (due) state = { ...state, ...countVisit('1.6.5', state) }
      state = nextVisit(state)
    }
    expect(seen).toEqual([true, true, true, false, false])
    expect(state.updateNoticeVisits).toBe(3)
  })

  it('counts a visit once, however many times it is drawn in it', () => {
    let state = fresh
    state = { ...state, ...countVisit('1.6.5', state) }
    expect(countVisit('1.6.5', state)).toEqual({})
    expect(state.updateNoticeVisits).toBe(1)
  })

  it('stays for the rest of the third visit once that visit is counted', () => {
    let state: PillVisits = { ...after('1.6.5', 2), _visit: 7 }
    state = { ...state, ...countVisit('1.6.5', state) }
    expect(state.updateNoticeVisits).toBe(3)
    expect(updatePillDue('1.6.5', state)).toBe(true)
    expect(updatePillDue('1.6.5', nextVisit(state))).toBe(false)
  })

  it('starts again at the first visit for a newer version', () => {
    const spent = after('1.6.5', 3, 4)
    expect(updatePillDue('1.6.6', spent)).toBe(true)
    expect(countVisit('1.6.6', spent)).toEqual({
      updateNoticeSeenFor: '1.6.6',
      updateNoticeVisits: 1,
      _updateNoticeCountedIn: 4,
    })
  })

  it('starts again for a newer version found in a visit already counted for the last one', () => {
    const counted: PillVisits = { ...after('1.6.5', 3, 2), _updateNoticeCountedIn: 2 }
    expect(countVisit('1.6.6', counted)).toEqual({
      updateNoticeSeenFor: '1.6.6',
      updateNoticeVisits: 1,
      _updateNoticeCountedIn: 2,
    })
  })

  it('never counts past the third visit', () => {
    expect(countVisit('1.6.5', after('1.6.5', 3, 9))).toEqual({})
  })
})

describe('a version taken', () => {
  // The APK downloaded or the downloads page opened: the pill does not come back for it,
  // not even in the rest of the visit it was taken in.
  it.each([
    ['nothing counted', fresh],
    [
      'in its first visit',
      { ...fresh, updateNoticeSeenFor: '1.6.5', updateNoticeVisits: 1, _updateNoticeCountedIn: 0 },
    ],
    [
      'counting an older version',
      { ...fresh, updateNoticeSeenFor: '1.6.4', updateNoticeVisits: 1 },
    ],
  ])('is seen for good, %s', (_, before) => {
    const after = { ...before, ...spendVisits('1.6.5') }
    expect(updatePillDue('1.6.5', after)).toBe(false)
    expect(updatePillDue('1.6.5', { ...after, _visit: after._visit + 1 })).toBe(false)
    expect(updatePillDue('1.6.6', after)).toBe(true)
  })
})
