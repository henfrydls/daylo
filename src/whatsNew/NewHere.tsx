import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { NewsTarget } from './types'

/** How long the mark has to be on screen to count as seen. */
const SEEN_AFTER = 1500
/** With less movement asked for, the ring stands still as long as its two pulses take. */
const STILL_RING_FOR = 2400

function prefersLessMovement(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/**
 * The ring that pulses twice around what is new, and goes. Decoration: a screen reader
 * does not hear it. It covers its nearest positioned ancestor, so the row it marks needs
 * `relative`. With less movement asked for it stands still for 2.4 s instead, and goes.
 */
export function HereRing() {
  const [still] = useState(prefersLessMovement)
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (!still) return
    const timer = setTimeout(() => setGone(true), STILL_RING_FOR)
    return () => clearTimeout(timer)
  }, [still])
  if (gone) return null
  return <span aria-hidden="true" className="news-ring" />
}

/**
 * The mark beside what a version made new, in the screen where it is: the word New and the
 * ring. New carries `describedById`, so the group it marks keeps its own name and has New
 * as its description.
 *
 * It says once when it has been seen, after 1.5 s on screen, through `onViewed`. Where the
 * engine cannot tell what is on screen it never says so, and the mark waits to be used.
 * It does not decide when it goes: whoever shows it does.
 */
export function NewHere({
  id,
  show,
  onViewed,
  describedById,
}: {
  id: NewsTarget
  show: boolean
  onViewed: () => void
  describedById: string
}) {
  const word = useRef<HTMLSpanElement>(null)
  const told = useRef(false)
  const viewed = useEffectEvent(() => {
    if (told.current) return
    told.current = true
    onViewed()
  })

  useEffect(() => {
    const element = word.current
    if (!show || !element || typeof IntersectionObserver === 'undefined') return
    let timer: ReturnType<typeof setTimeout> | undefined
    const watch = new IntersectionObserver((entries) => {
      const onScreen = entries.some((entry) => entry.isIntersecting)
      clearTimeout(timer)
      timer = onScreen ? setTimeout(() => viewed(), SEEN_AFTER) : undefined
    })
    watch.observe(element)
    return () => {
      clearTimeout(timer)
      watch.disconnect()
    }
  }, [show])

  if (!show) return null
  return (
    <>
      <span
        ref={word}
        id={describedById}
        data-new-here={id}
        className="ml-2 inline-block rounded-full bg-emerald-50 px-2 align-[1px] text-xs leading-5 font-semibold text-emerald-700 shadow-[inset_0_0_0_1px_rgb(0_122_85/0.35)]"
      >
        New
      </span>
      <HereRing />
    </>
  )
}
