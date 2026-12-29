import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { ScenePlayer } from './Player'
import { MiniChoice, MiniMonth } from './kit'
import { pick, shiftWeek, tap } from './gestures'
import { keyframesOf, tracksOf } from './clock'
import type { DrawingProps, Local, Scene } from './types'

/**
 * The player: one image for a screen reader, one clock for the parts, once.
 *
 * jsdom has no Web Animations, so `Element.animate` is stood in for here by a recorder
 * whose animations finish when the test says so. What is checked is what the player asks
 * the engine for, which is the part that is ours.
 */

const local: Local = {
  platform: 'web',
  wide: false,
  weekStart: 'sunday',
  doneColor: 'green',
  activities: [],
  logs: [],
  today: '2026-12-29',
}

function Drawing({ local, still }: DrawingProps) {
  return (
    <>
      <MiniMonth local={local} from="sunday" still={still} />
      {still === undefined && (
        <MiniChoice
          options={[
            { id: 'sunday', name: 'Sunday' },
            { id: 'monday', name: 'Monday' },
          ]}
          chosen="sunday"
          tapOn="monday"
        />
      )}
    </>
  )
}

const scene: Scene = {
  id: 'week-start',
  target: 'week-start',
  title: 'A test scene',
  alt: 'What the test scene shows.',
  applies: () => true,
  duration: 3200,
  gestures: [tap(0.25, 'monday'), pick(0.93, 'sunday', 'monday'), shiftWeek(1.28)],
  draw: Drawing,
}

interface Recorded {
  element: Element
  frames: Keyframe[]
  options: KeyframeAnimationOptions
  cancel: ReturnType<typeof vi.fn>
  finish: () => void
}

let recorded: Recorded[] = []
const original = Element.prototype.animate

function recordAnimations() {
  recorded = []
  Element.prototype.animate = function (
    this: Element,
    frames: Keyframe[] | PropertyIndexedKeyframes | null,
    options?: number | KeyframeAnimationOptions
  ) {
    let finish = () => {}
    const finished = new Promise<Animation>((resolve) => {
      finish = () => resolve(animation)
    })
    const cancel = vi.fn()
    const animation = { finished, cancel } as unknown as Animation
    recorded.push({
      element: this,
      frames: frames as Keyframe[],
      options: options as KeyframeAnimationOptions,
      cancel,
      finish,
    })
    return animation
  }
}

beforeEach(recordAnimations)
afterEach(() => {
  Element.prototype.animate = original
})

const finishAll = async () => {
  await act(async () => {
    recorded.forEach((one) => one.finish())
    await Promise.resolve()
  })
}

describe('what a screen reader gets', () => {
  it('is one image named by the alt text, whose pieces are hidden', () => {
    render(<ScenePlayer scene={scene} local={local} reduced={false} />)
    const image = screen.getByRole('img', { name: 'What the test scene shows.' })
    for (const child of Array.from(image.children)) {
      expect(child).toHaveAttribute('aria-hidden', 'true')
    }
    // Nothing inside it is announced while it moves.
    expect(image.querySelector('[aria-live]')).toBeNull()
    expect(image.querySelector('[role="status"]')).toBeNull()
  })
})

describe('playing', () => {
  it('moves every part of every track on one clock, once, from a delay', () => {
    render(<ScenePlayer scene={scene} local={local} reduced={false} delay={350} />)

    const tracks = tracksOf(scene)
    for (const track of tracks) {
      const forPart = recorded.filter(
        (one) => one.element.getAttribute('data-part') === track.part && track.prop in one.frames[0]
      )
      expect(forPart.length, track.part).toBeGreaterThan(0)
      for (const one of forPart) {
        expect(one.frames).toEqual(keyframesOf(track, 3200))
        expect(one.options).toEqual({ duration: 3200, delay: 350, fill: 'both' })
      }
    }
    // Never more than once round.
    for (const one of recorded) expect(one.options.iterations ?? 1).toBe(1)
  })

  it('moves the frame over both Sundays, the one that leaves and the one that comes', () => {
    render(<ScenePlayer scene={scene} local={local} reduced={false} />)
    const frames = recorded.filter((one) => one.element.getAttribute('data-part') === 'week-frame')
    expect(frames).toHaveLength(2)
  })

  it('says when it has ended, and not before', async () => {
    const onEnd = vi.fn()
    render(<ScenePlayer scene={scene} local={local} reduced={false} onEnd={onEnd} />)
    await act(async () => {
      recorded.slice(1).forEach((one) => one.finish())
      await Promise.resolve()
    })
    expect(onEnd).not.toHaveBeenCalled()
    await finishAll()
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('plays again from the start when asked, stopping what was playing', () => {
    const { rerender } = render(<ScenePlayer scene={scene} local={local} reduced={false} run={0} />)
    const first = [...recorded]
    rerender(<ScenePlayer scene={scene} local={local} reduced={false} run={1} />)
    expect(first.every((one) => one.cancel.mock.calls.length === 1)).toBe(true)
    expect(recorded.length).toBe(first.length * 2)
  })

  it('does not start again when only the data around it changes', () => {
    const { rerender } = render(<ScenePlayer scene={scene} local={local} reduced={false} />)
    const count = recorded.length
    rerender(<ScenePlayer scene={scene} local={{ ...local }} reduced={false} />)
    expect(recorded.length).toBe(count)
  })

  it('stops, and says nothing, when it goes away before the end', async () => {
    const onEnd = vi.fn()
    const { unmount } = render(
      <ScenePlayer scene={scene} local={local} reduced={false} onEnd={onEnd} />
    )
    unmount()
    expect(recorded.every((one) => one.cancel.mock.calls.length === 1)).toBe(true)
    await finishAll()
    expect(onEnd).not.toHaveBeenCalled()
  })

  // An engine with no Web Animations has nothing to wait for: the drawing is what it is.
  it('ends at once where nothing can move', () => {
    Element.prototype.animate = undefined as unknown as typeof Element.prototype.animate
    const onEnd = vi.fn()
    render(<ScenePlayer scene={scene} local={local} reduced={false} onEnd={onEnd} />)
    expect(onEnd).toHaveBeenCalledTimes(1)
  })
})

describe('with less movement asked for', () => {
  it('moves nothing and shows two still pictures, Before and Now', () => {
    const onEnd = vi.fn()
    render(<ScenePlayer scene={scene} local={local} reduced onEnd={onEnd} />)
    expect(recorded).toHaveLength(0)
    // Nothing to wait for.
    expect(onEnd).toHaveBeenCalledTimes(1)

    const image = screen.getByRole('img', { name: 'What the test scene shows.' })
    expect(image).toHaveTextContent(/Before.*Now/)
    const weeks = image.querySelectorAll<HTMLElement>('[data-part="week"]')
    expect(weeks).toHaveLength(2)
    // Before is the week as it was; Now is the same strip moved one column.
    expect(weeks[0].style.transform).toBe('')
    expect(weeks[1].style.transform).toBe('translateX(-12.5%)')
    // Both show the frame over Sunday, which tells the eye what moved.
    image.querySelectorAll<HTMLElement>('[data-part="week-frame"]').forEach((frame) => {
      expect(frame.style.opacity).toBe('1')
    })
    // No finger and no cards: two pictures of the month.
    expect(image.querySelector('[data-part="tap"]')).toBeNull()
  })
})

describe('the month', () => {
  it('is as wide as a whole number of sevens of pixels', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
    try {
      render(<ScenePlayer scene={scene} local={local} reduced={false} />)
      const month = screen.getByTestId('mini-month')
      expect(month.style.width).toBe('294px')
    } finally {
      width.mockRestore()
    }
  })

  it("wears the done color the person chose, by the app's own table", () => {
    render(
      <ScenePlayer
        scene={scene}
        local={{
          ...local,
          doneColor: 'pink',
          activities: [{ id: 'a', name: 'A', color: '#3B82F6', createdAt: '', updatedAt: '' }],
          logs: [{ id: 'l', activityId: 'a', date: '2026-12-22', completed: true, createdAt: '' }],
        }}
        reduced={false}
      />
    )
    const day = document.querySelector<HTMLElement>('[data-date="2026-12-22"]')
    // pink in DONE_COLORS
    expect(day?.style.backgroundColor).toBe('rgb(255, 241, 242)')
    expect(day?.querySelector<HTMLElement>('[data-dot]')?.style.backgroundColor).toBe(
      'rgb(59, 130, 246)'
    )
  })
})
