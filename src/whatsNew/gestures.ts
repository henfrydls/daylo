import type { Gesture, Track } from './types'

/**
 * The kit's gestures. A scene says which ones and when each starts, in seconds; the
 * gesture knows its own curves and moments, taken from the approved mockup
 * (diseno-novedades-visuales/maqueta.html). Nobody writes a curve or a keyframe in a scene.
 *
 * Every track starts with a key at 0, holding the value the part is drawn with, so what a
 * drawing looks like before it moves is written in one place: the kit's pieces draw it,
 * and the tracks start from it.
 */

/** Where the parts are, as the kit's pieces mark them with `data-part`. */
export const PART = {
  finger: 'tap',
  week: 'week',
  weekFrame: 'week-frame',
  choice: (id: string) => `choice-${id}`,
  /** The look of a chosen card: its edge, fill and tick. */
  chosen: (id: string) => `choice-${id}-on`,
  /** The name in the weight of a chosen card, and in the weight of one that is not. */
  bold: (id: string) => `choice-${id}-bold`,
  plain: (id: string) => `choice-${id}-plain`,
} as const

/** Arrives braking: leaves already moving and comes to rest slowly. */
const DECEL = 'cubic-bezier(0.05, 0.7, 0.1, 1)'
/** The finger: already moving when it shows, with a long brake. */
const ARRIVE = 'cubic-bezier(0.2, 0.6, 0.2, 1)'
/** In and out, softly. */
const SOFT = 'cubic-bezier(0.4, 0, 0.2, 1)'
/** The week: starts and settles with no tail at either end. */
const GLIDE = 'cubic-bezier(0.45, 0, 0.25, 1)'

const ms = (seconds: number) => Math.round(seconds * 1000)

/** Where the finger is before it comes in: below and to the right of where it lands. */
export const FAR = 'translate(20px, 34px) scale(1)'
const ON = 'translate(0px, 0px) scale(1)'

/**
 * A finger, drawn as a circle, comes up to an option braking, presses, and opens and goes
 * as it lets go. The card under it gives 4 % and comes back, with no bounce.
 */
export function tap(atSeconds: number, on: string): Gesture {
  const at = ms(atSeconds)
  const finger: Track = {
    part: PART.finger,
    prop: 'transform',
    keys: [
      { at: 0, value: FAR },
      { at, value: FAR, ease: ARRIVE },
      { at: at + 600, value: ON, ease: SOFT },
      { at: at + 730, value: 'translate(0px, 0px) scale(0.84)', ease: SOFT },
      { at: at + 1150, value: 'translate(0px, 0px) scale(1.45)' },
    ],
  }
  const seen: Track = {
    part: PART.finger,
    prop: 'opacity',
    keys: [
      { at: 0, value: '0' },
      { at, value: '0', ease: 'ease-out' },
      { at: at + 230, value: '1' },
      { at: at + 730, value: '1', ease: 'ease-out' },
      { at: at + 1150, value: '0' },
    ],
  }
  const card: Track = {
    part: PART.choice(on),
    prop: 'transform',
    keys: [
      { at: 0, value: 'scale(1)' },
      { at: at + 600, value: 'scale(1)', ease: SOFT },
      { at: at + 730, value: 'scale(0.96)', ease: DECEL },
      { at: at + 1170, value: 'scale(1)' },
    ],
  }
  return [finger, seen, card]
}

/**
 * The choice goes from one option to the other by melting: edge, fill, tick and weight
 * fade out of one card while they fade into the other, from the moment of the touch.
 */
export function pick(atSeconds: number, from: string, to: string): Gesture {
  const at = ms(atSeconds)
  const fade = (part: string, before: string, after: string): Track => ({
    part,
    prop: 'opacity',
    keys: [
      { at: 0, value: before },
      { at, value: before, ease: SOFT },
      { at: at + 320, value: after },
    ],
  })
  return [
    fade(PART.chosen(from), '1', '0'),
    fade(PART.bold(from), '1', '0'),
    fade(PART.plain(from), '0', '1'),
    fade(PART.chosen(to), '0', '1'),
    fade(PART.bold(to), '0', '1'),
    fade(PART.plain(to), '1', '0'),
  ]
}

/**
 * The whole week moves one column to the left: one Sunday leaves on one side while the
 * next one comes in on the other. The strip is one element, so there is never a gap. A
 * frame shows over Sunday a little before it moves, travels with it, and goes out once
 * the week has settled.
 */
export function shiftWeek(atSeconds: number): Gesture {
  const at = ms(atSeconds)
  return [
    {
      part: PART.week,
      prop: 'transform',
      keys: [
        { at: 0, value: 'translateX(0%)' },
        { at, value: 'translateX(0%)', ease: GLIDE },
        { at: at + 1200, value: 'translateX(-12.5%)' },
      ],
    },
    {
      part: PART.weekFrame,
      prop: 'opacity',
      keys: [
        { at: 0, value: '0' },
        { at: at - 200, value: '0', ease: 'ease-out' },
        { at: at + 120, value: '1' },
        { at: at + 1140, value: '1', ease: 'ease-in-out' },
        { at: at + 1620, value: '0' },
      ],
    },
  ]
}
