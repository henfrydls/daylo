import type { Scene, Track } from './types'

/**
 * The one clock a drawing runs on. Every track spans the whole drawing, so the parts start
 * together, end together and can be stopped, replayed and measured as one thing. Nothing
 * waits for anything else to finish: the gestures overlap on purpose.
 */

/** Every track of a scene, in the order its gestures were written. */
export function tracksOf(scene: Pick<Scene, 'gestures'>): Track[] {
  return scene.gestures.flatMap((gesture) => [...gesture])
}

/**
 * A track as keyframes for `Element.animate` over the whole drawing. Before its first key
 * the part holds its first value, and after its last key its last one.
 */
export function keyframesOf(track: Track, duration: number): Keyframe[] {
  const { keys, prop } = track
  const frames: Keyframe[] = keys.map((key) => ({
    offset: key.at / duration,
    [prop]: key.value,
    easing: key.ease ?? 'linear',
  }))
  const first = keys[0]
  const last = keys[keys.length - 1]
  if (first.at > 0) frames.unshift({ offset: 0, [prop]: first.value, easing: 'linear' })
  if (last.at < duration) frames.push({ offset: 1, [prop]: last.value, easing: 'linear' })
  return frames
}

/** The stretches of the clock, in ms, in which some track goes from one value to another. */
export function movingSpans(tracks: readonly Track[]): [number, number][] {
  const spans: [number, number][] = []
  for (const { keys } of tracks) {
    for (let at = 1; at < keys.length; at++) {
      if (keys[at].value !== keys[at - 1].value) spans.push([keys[at - 1].at, keys[at].at])
    }
  }
  return spans.sort((a, b) => a[0] - b[0] || a[1] - b[1])
}

/**
 * The longest time, in ms, in which nothing moves between the first movement and the last.
 * A drawing that stops halfway reads as two drawings, or as one that broke.
 */
export function longestStill(tracks: readonly Track[]): number {
  const spans = movingSpans(tracks)
  let longest = 0
  let reached = spans.length > 0 ? spans[0][1] : 0
  for (const [start, end] of spans) {
    if (start > reached) longest = Math.max(longest, start - reached)
    reached = Math.max(reached, end)
  }
  return longest
}
