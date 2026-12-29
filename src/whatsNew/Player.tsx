import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react'
import { keyframesOf, tracksOf } from './clock'
import type { Local, Scene } from './types'

/**
 * Plays a scene: one image for a screen reader, named by its alt text, whose parts all run
 * on one clock, once. Nothing inside it is announced while it moves.
 *
 * With less movement asked for, nothing moves at all: the drawing is shown twice, still,
 * as it was (Before) and as it is now (Now).
 *
 * `run` plays it again from the start each time it changes. `onEnd` is told once the
 * movement is over, or at once where nothing moves: still, or an engine that cannot.
 */
export function ScenePlayer({
  scene,
  local,
  reduced,
  run = 0,
  delay = 0,
  onEnd,
}: {
  scene: Scene
  local: Local
  reduced: boolean
  run?: number
  delay?: number
  onEnd?: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const ended = useEffectEvent(() => onEnd?.())

  useEffect(() => {
    const element = root.current
    if (!element) return
    // Still, or nothing can move: there is nothing to wait for.
    if (reduced || typeof element.animate !== 'function') {
      ended()
      return
    }
    const animations = tracksOf(scene).flatMap((track) =>
      Array.from(element.querySelectorAll(`[data-part="${track.part}"]`)).map((part) =>
        part.animate(keyframesOf(track, scene.duration), {
          duration: scene.duration,
          delay,
          fill: 'both',
        })
      )
    )
    let playing = true
    Promise.all(animations.map((animation) => animation.finished)).then(
      () => {
        if (playing) ended()
      },
      // Cancelled: replayed or closed. Nothing has ended.
      () => {}
    )
    return () => {
      playing = false
      animations.forEach((animation) => animation.cancel())
    }
  }, [scene, reduced, run, delay])

  return (
    <div
      ref={root}
      role="img"
      aria-label={scene.alt}
      data-testid="whats-new-scene"
      className="relative rounded-xl border border-gray-200 bg-gray-50 p-3"
    >
      {reduced ? (
        <div aria-hidden="true" className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-gray-500">Before</span>
          <Drawn>{scene.draw({ local, still: 'before' })}</Drawn>
          <span className="mt-1.5 text-xs font-semibold text-gray-500">Now</span>
          <Drawn>{scene.draw({ local, still: 'now' })}</Drawn>
        </div>
      ) : (
        <div aria-hidden="true">
          <Drawn>{scene.draw({ local })}</Drawn>
        </div>
      )}
    </div>
  )
}

/**
 * A drawing keeps its size whatever the system's text size, as a picture does. Its text is
 * in em of this 16px, which is written here and not in a style sheet, so the page's text
 * zoom (scripts/text-zoom-css.js) does not multiply it: at 200% the day numbers no longer
 * outgrew the circles and columns drawn around them. What it shows is said in words by the
 * scene's title, its alt text and the line under it, and those do grow.
 */
function Drawn({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: '16px', lineHeight: 1.5 }}>{children}</div>
}
