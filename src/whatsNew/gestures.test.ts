import { describe, it, expect } from 'vitest'
import { pick, shiftWeek, tap } from './gestures'
import { keyframesOf, longestStill, movingSpans } from './clock'
import type { Key, Track } from './types'

/**
 * The kit's gestures and the one clock they are put on.
 *
 * The moments are the mockup's (diseno-novedades-visuales/maqueta.html), which is what the
 * owner approved: a scene file only says when each gesture starts, and the gesture knows
 * the rest. These tests pin the moments that make it read as one movement: the finger
 * lands at 0.85 s, the selection melts from 0.93 s, the frame shows over Sunday before the
 * week moves, and the week settles at 2.48 s.
 */

const valueAt = (track: Track, at: number): string | undefined =>
  track.keys.find((key: Key) => key.at === at)?.value

const trackOf = (tracks: readonly Track[], part: string, prop: 'transform' | 'opacity') => {
  const found = tracks.find((track) => track.part === part && track.prop === prop)
  if (!found) throw new Error(`no ${prop} track for ${part}`)
  return found
}

describe('tap', () => {
  const gesture = tap(0.25, 'monday')

  it('brings the finger in from 0.25 s and lands it at 0.85 s, braking', () => {
    const finger = trackOf(gesture, 'tap', 'transform')
    expect(finger.keys[0].at).toBe(0)
    expect(valueAt(finger, 250)).toBe('translate(20px, 34px) scale(1)')
    expect(valueAt(finger, 850)).toBe('translate(0px, 0px) scale(1)')
    expect(valueAt(finger, 980)).toBe('translate(0px, 0px) scale(0.84)')

    const seen = trackOf(gesture, 'tap', 'opacity')
    expect(valueAt(seen, 250)).toBe('0')
    expect(valueAt(seen, 480)).toBe('1')
    expect(valueAt(seen, 1400)).toBe('0')
  })

  it('presses the card it lands on by 4 % and lets it go, without a bounce', () => {
    const card = trackOf(gesture, 'choice-monday', 'transform')
    expect(valueAt(card, 850)).toBe('scale(1)')
    expect(valueAt(card, 980)).toBe('scale(0.96)')
    expect(valueAt(card, 1420)).toBe('scale(1)')
    // Nothing goes past where it started: no key bigger than 1.
    const scales = card.keys.map((key) => Number(/scale\(([\d.]+)\)/.exec(key.value)?.[1]))
    expect(Math.max(...scales)).toBe(1)
  })

  it('starts where it is told', () => {
    const later = tap(0.5, 'monday')
    expect(valueAt(trackOf(later, 'tap', 'transform'), 1100)).toBe('translate(0px, 0px) scale(1)')
  })
})

describe('pick', () => {
  const gesture = pick(0.93, 'sunday', 'monday')

  it('melts the whole selection from one card to the other between 0.93 s and 1.25 s', () => {
    for (const layer of ['on', 'bold']) {
      const goes = trackOf(gesture, `choice-sunday-${layer}`, 'opacity')
      const comes = trackOf(gesture, `choice-monday-${layer}`, 'opacity')
      expect([valueAt(goes, 930), valueAt(goes, 1250)]).toEqual(['1', '0'])
      expect([valueAt(comes, 930), valueAt(comes, 1250)]).toEqual(['0', '1'])
    }
    const plainGoes = trackOf(gesture, 'choice-monday-plain', 'opacity')
    const plainComes = trackOf(gesture, 'choice-sunday-plain', 'opacity')
    expect([valueAt(plainGoes, 930), valueAt(plainGoes, 1250)]).toEqual(['1', '0'])
    expect([valueAt(plainComes, 930), valueAt(plainComes, 1250)]).toEqual(['0', '1'])
  })
})

describe('shiftWeek', () => {
  const gesture = shiftWeek(1.28)

  it('moves the whole week one column, from 1.28 s to 2.48 s', () => {
    const week = trackOf(gesture, 'week', 'transform')
    expect(valueAt(week, 1280)).toBe('translateX(0%)')
    expect(valueAt(week, 2480)).toBe('translateX(-12.5%)')
    // One strip, one movement: it never goes back.
    expect(week.keys.map((key) => key.value)).toEqual([
      'translateX(0%)',
      'translateX(0%)',
      'translateX(-12.5%)',
    ])
  })

  it('shows the frame over Sunday before the week moves, and puts it out once it settles', () => {
    const frame = trackOf(gesture, 'week-frame', 'opacity')
    expect(valueAt(frame, 1080)).toBe('0')
    expect(valueAt(frame, 1400)).toBe('1')
    expect(valueAt(frame, 2420)).toBe('1')
    expect(valueAt(frame, 2900)).toBe('0')
  })
})

describe('every gesture', () => {
  it('moves transform and opacity, and nothing else', () => {
    const all = [...tap(0.25, 'monday'), ...pick(0.93, 'sunday', 'monday'), ...shiftWeek(1.28)]
    for (const track of all) expect(['transform', 'opacity']).toContain(track.prop)
  })

  it('keeps its keys in order', () => {
    const all = [...tap(0.25, 'monday'), ...pick(0.93, 'sunday', 'monday'), ...shiftWeek(1.28)]
    for (const track of all) {
      const moments = track.keys.map((key) => key.at)
      expect(moments).toEqual([...moments].sort((a, b) => a - b))
    }
  })
})

describe('the clock', () => {
  const track: Track = {
    part: 'x',
    prop: 'opacity',
    keys: [
      { at: 100, value: '0', ease: 'ease-out' },
      { at: 300, value: '1' },
    ],
  }

  it('turns moments into offsets of the whole drawing, holding before and after', () => {
    expect(keyframesOf(track, 1000)).toEqual([
      { offset: 0, opacity: '0', easing: 'linear' },
      { offset: 0.1, opacity: '0', easing: 'ease-out' },
      { offset: 0.3, opacity: '1', easing: 'linear' },
      { offset: 1, opacity: '1', easing: 'linear' },
    ])
  })

  it('adds no hold where a key is already at the start or the end', () => {
    const whole: Track = {
      part: 'x',
      prop: 'transform',
      keys: [
        { at: 0, value: 'scale(1)' },
        { at: 1000, value: 'scale(2)' },
      ],
    }
    expect(keyframesOf(whole, 1000)).toEqual([
      { offset: 0, transform: 'scale(1)', easing: 'linear' },
      { offset: 1, transform: 'scale(2)', easing: 'linear' },
    ])
  })

  it('finds the stretches where something moves, and not where a value is held', () => {
    expect(movingSpans([track])).toEqual([[100, 300]])
    const held: Track = { ...track, keys: [...track.keys, { at: 600, value: '1' }] }
    expect(movingSpans([held])).toEqual([[100, 300]])
  })

  it('measures the longest stretch with nothing moving between the first movement and the last', () => {
    const later: Track = {
      part: 'y',
      prop: 'opacity',
      keys: [
        { at: 450, value: '0' },
        { at: 500, value: '1' },
      ],
    }
    expect(longestStill([track, later])).toBe(150)
    // A short stop is measured too, not only one over the limit.
    const soon: Track = {
      ...later,
      keys: [
        { at: 380, value: '0' },
        { at: 500, value: '1' },
      ],
    }
    expect(longestStill([track, soon])).toBe(80)
    // Before the first movement and after the last one do not count.
    expect(longestStill([track])).toBe(0)
    // Overlapping stretches leave no gap.
    const overlap: Track = {
      ...later,
      keys: [
        { at: 250, value: '0' },
        { at: 500, value: '1' },
      ],
    }
    expect(longestStill([track, overlap])).toBe(0)
  })
})
