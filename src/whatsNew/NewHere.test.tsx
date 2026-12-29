import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { NewHere } from './NewHere'

/**
 * The mark beside what is new, in the screen where it is: the word New, and a ring that
 * pulses twice. It says when it has been seen; whoever shows it decides when it goes.
 */

let watched: { callback: IntersectionObserverCallback; element: Element | null }[] = []
const disconnect = vi.fn()
const originalObserver = globalThis.IntersectionObserver
const originalMatchMedia = window.matchMedia
let reduce = false

beforeEach(() => {
  vi.useFakeTimers()
  watched = []
  disconnect.mockReset()
  reduce = false
  globalThis.IntersectionObserver = class {
    private entry: { callback: IntersectionObserverCallback; element: Element | null }
    constructor(callback: IntersectionObserverCallback) {
      this.entry = { callback, element: null }
      watched.push(this.entry)
    }
    observe(element: Element) {
      this.entry.element = element
    }
    unobserve() {}
    disconnect() {
      disconnect()
    }
    takeRecords() {
      return []
    }
  } as unknown as typeof IntersectionObserver
  window.matchMedia = (query: string) =>
    ({
      matches: reduce && query.includes('prefers-reduced-motion: reduce'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList
})

afterEach(() => {
  vi.useRealTimers()
  globalThis.IntersectionObserver = originalObserver
  window.matchMedia = originalMatchMedia
})

const seen = (isIntersecting: boolean) =>
  act(() => {
    for (const { callback, element } of watched) {
      callback(
        [{ isIntersecting, target: element } as IntersectionObserverEntry],
        {} as IntersectionObserver
      )
    }
  })

const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

describe('what it draws', () => {
  it('draws nothing when it is not to be shown', () => {
    const { container } = render(
      <NewHere id="week-start" show={false} onViewed={() => {}} describedById="new-week" />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('says New, under the id the group it marks is described by', () => {
    render(
      <div role="radiogroup" aria-label="Week starts on" aria-describedby="new-week">
        <NewHere id="week-start" show onViewed={() => {}} describedById="new-week" />
      </div>
    )
    expect(screen.getByText('New')).toHaveAttribute('id', 'new-week')
    // The group keeps its name; New is what describes it.
    const group = screen.getByRole('radiogroup', { name: 'Week starts on' })
    expect(group).toHaveAccessibleDescription('New')
  })

  it('draws a ring that a screen reader does not hear', () => {
    const { container } = render(
      <NewHere id="week-start" show onViewed={() => {}} describedById="new-week" />
    )
    const ring = container.querySelector('.news-ring')
    expect(ring).not.toBeNull()
    expect(ring).toHaveAttribute('aria-hidden', 'true')
  })

  // A ring that stood still forever would be a border. Still, it stays as long as two
  // pulses take, 2.4 s, and goes.
  it('with less movement asked for, holds the ring still for 2.4 s and takes it away', () => {
    reduce = true
    const { container } = render(
      <NewHere id="week-start" show onViewed={() => {}} describedById="new-week" />
    )
    expect(container.querySelector('.news-ring')).not.toBeNull()
    wait(2399)
    expect(container.querySelector('.news-ring')).not.toBeNull()
    wait(1)
    expect(container.querySelector('.news-ring')).toBeNull()
    // The word stays: it is not movement.
    expect(screen.getByText('New')).toBeInTheDocument()
  })
})

describe('being seen', () => {
  it('counts as seen once it has been on screen for 1.5 s', () => {
    const onViewed = vi.fn()
    render(<NewHere id="week-start" show onViewed={onViewed} describedById="new-week" />)
    expect(watched[0].element).toBe(screen.getByText('New'))

    seen(true)
    wait(1499)
    expect(onViewed).not.toHaveBeenCalled()
    wait(1)
    expect(onViewed).toHaveBeenCalledTimes(1)

    // Once.
    seen(false)
    seen(true)
    wait(3000)
    expect(onViewed).toHaveBeenCalledTimes(1)
  })

  it('starts counting again if it leaves the screen before then', () => {
    const onViewed = vi.fn()
    render(<NewHere id="week-start" show onViewed={onViewed} describedById="new-week" />)
    seen(true)
    wait(1000)
    seen(false)
    wait(1000)
    expect(onViewed).not.toHaveBeenCalled()
    seen(true)
    wait(1499)
    expect(onViewed).not.toHaveBeenCalled()
    wait(1)
    expect(onViewed).toHaveBeenCalledTimes(1)
  })

  it('is not seen when it is not shown, and stops watching when it goes', () => {
    const onViewed = vi.fn()
    const { rerender } = render(
      <NewHere id="week-start" show onViewed={onViewed} describedById="new-week" />
    )
    seen(true)
    rerender(<NewHere id="week-start" show={false} onViewed={onViewed} describedById="new-week" />)
    expect(disconnect).toHaveBeenCalled()
    wait(2000)
    expect(onViewed).not.toHaveBeenCalled()
  })

  it('does nothing where the engine cannot tell what is on screen', () => {
    globalThis.IntersectionObserver = undefined as unknown as typeof IntersectionObserver
    const onViewed = vi.fn()
    render(<NewHere id="week-start" show onViewed={onViewed} describedById="new-week" />)
    wait(5000)
    expect(onViewed).not.toHaveBeenCalled()
    expect(screen.getByText('New')).toBeInTheDocument()
  })
})

describe('the stylesheet', () => {
  // Measured in the mockup: with less movement asked for, no animation at all on the
  // header, the sheet or Settings. Every animation this block adds has its "none".
  it('stops every animation of the drawn news when less movement is asked for', () => {
    const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8')
    const start = css.indexOf('/* ==== What is new, drawn')
    const end = css.indexOf('/* ==== End of what is new, drawn')
    expect(start).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(start)
    const block = css.slice(start, end)

    const animated = [...block.matchAll(/\.([\w-]+)\s*\{[^}]*\banimation:/g)].map((m) => m[1])
    expect(animated.length).toBeGreaterThan(0)
    const reduced = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/.exec(block)
    expect(reduced).not.toBeNull()
    for (const name of animated) {
      expect(reduced![1], name).toMatch(new RegExp(`\\.${name}[^{]*\\{[^}]*animation: none`))
    }
    // And the keyframes move only transform and opacity.
    for (const frames of block.matchAll(/@keyframes [\w-]+\s*\{([\s\S]*?)\n\}/g)) {
      const props = [...frames[1].matchAll(/([\w-]+)\s*:/g)].map((m) => m[1])
      for (const prop of props) expect(['transform', 'opacity']).toContain(prop)
    }
  })
})
