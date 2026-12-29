import { describe, it, expect, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ScenePlayer } from './Player'
import { longestStill, tracksOf } from './clock'
import type { Local, NewsFile } from './types'
import type { Activity, ActivityLog } from '../types'

/**
 * What every scene of every version must be, whoever writes the next one. Run over the
 * files in src/whatsNew/scenes/ as they are, so a new version's scene is held to it the
 * day it is written.
 *
 * And that each scene's target has its <NewHere> in the screen it marks, and the other way
 * round: a New with no scene behind it, or a Show me that lands where nothing says New.
 */

const FILES = import.meta.glob<NewsFile>('./scenes/*.tsx', { eager: true })

/** WCAG 2.2.2: anything that moves on its own for more than five seconds can be paused. */
const LONGEST = 5000
/** A stop longer than this between the first movement and the last reads as two. */
const LONGEST_STILL = 100
/** A heading under a drawing, on one line of a phone. */
const SHORT = 40
/** Em and en dashes: Daylo's public texts use neither. */
const DASHES = /[\u2014\u2013]/

const empty: Local = {
  platform: 'web',
  wide: false,
  weekStart: 'sunday',
  doneColor: 'green',
  activities: [],
  logs: [],
  today: '2026-12-29',
}

const PALETTE = ['#10B981', '#3B82F6', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899']
const activities: Activity[] = Array.from({ length: 12 }, (_, at) => ({
  id: `a${at}`,
  name: `Activity ${at}`,
  color: PALETTE[at % PALETTE.length],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}))
const logs: ActivityLog[] = activities.flatMap((activity) =>
  Array.from({ length: 62 }, (_, day) => {
    const date = new Date(2026, 10, 1 + day)
    const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    return {
      id: `${activity.id}-${dateStr}`,
      activityId: activity.id,
      date: dateStr,
      completed: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    }
  })
)
const full: Local = { ...empty, doneColor: 'purple', weekStart: 'monday', activities, logs }

const original = Element.prototype.animate
afterEach(() => {
  Element.prototype.animate = original
})

const files = Object.entries(FILES)

it('there is a scene file to check', () => {
  expect(files.length).toBeGreaterThan(0)
})

describe.each(files)('%s', (_path, file) => {
  it('has at most three scenes, each with its own id', () => {
    expect(file.scenes.length).toBeLessThanOrEqual(3)
    const ids = file.scenes.map((scene) => scene.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('says its line without long dashes', () => {
    if (file.also !== undefined) {
      expect(file.also.trim()).not.toBe('')
      expect(file.also).not.toMatch(DASHES)
    }
  })

  describe.each(file.scenes.map((scene) => [scene.id, scene] as const))('%s', (_id, scene) => {
    const tracks = tracksOf(scene)

    it('lasts five seconds at most, and every key is inside it', () => {
      expect(scene.duration).toBeGreaterThan(0)
      expect(scene.duration).toBeLessThanOrEqual(LONGEST)
      for (const track of tracks) {
        for (const key of track.keys) {
          expect(key.at).toBeGreaterThanOrEqual(0)
          expect(key.at).toBeLessThanOrEqual(scene.duration)
        }
      }
    })

    it('moves something', () => {
      expect(tracks.length).toBeGreaterThan(0)
    })

    it('animates transform and opacity, and nothing else', () => {
      for (const track of tracks) expect(['transform', 'opacity']).toContain(track.prop)

      // And what actually reaches the engine, which is what would repaint.
      const asked: string[] = []
      Element.prototype.animate = function (frames) {
        for (const frame of frames as Keyframe[]) asked.push(...Object.keys(frame))
        return { finished: new Promise(() => {}), cancel() {} } as unknown as Animation
      }
      render(<ScenePlayer scene={scene} local={empty} reduced={false} />)
      expect(asked.length).toBeGreaterThan(0)
      expect(new Set(asked)).toEqual(new Set(['offset', 'easing', 'transform', 'opacity']))
    })

    it('never stands still for more than 100 ms between its first movement and its last', () => {
      expect(longestStill(tracks)).toBeLessThanOrEqual(LONGEST_STILL)
    })

    it('moves only parts that its drawing has', () => {
      render(<ScenePlayer scene={scene} local={empty} reduced={false} />)
      const image = screen.getByRole('img')
      for (const track of tracks) {
        expect(image.querySelector(`[data-part="${track.part}"]`), track.part).not.toBeNull()
      }
    })

    it('has a short title and an alt text, with no long dashes', () => {
      expect(scene.title.trim()).not.toBe('')
      expect(scene.title.length).toBeLessThanOrEqual(SHORT)
      expect(scene.alt.trim().length).toBeGreaterThan(scene.title.length)
      expect(scene.title).not.toMatch(DASHES)
      expect(scene.alt).not.toMatch(DASHES)
    })

    it.each([
      ['an empty store', empty],
      ['a full store', full],
    ])('is drawn with %s, moving and still', (_name, local) => {
      const { unmount } = render(<ScenePlayer scene={scene} local={local} reduced={false} />)
      expect(screen.getByRole('img', { name: scene.alt })).toBeInTheDocument()
      unmount()
      render(<ScenePlayer scene={scene} local={local} reduced />)
      expect(screen.getByRole('img', { name: scene.alt })).toHaveTextContent(/Before.*Now/)
    })
  })
})

/** Every screen's source, read as text: where a <NewHere> is, and for which target. */
const SCREENS = import.meta.glob<string>('../components/**/*.tsx', {
  eager: true,
  query: '?raw',
  import: 'default',
})
const marked = Object.entries(SCREENS)
  .filter(([path]) => !path.includes('.test.'))
  .flatMap(([, source]) => [...source.matchAll(/<NewHere\s[^>]*?\bid="([^"]+)"/g)].map((m) => m[1]))

describe('New and the scenes', () => {
  const targets = files.flatMap(([, file]) => file.scenes.map((scene) => scene.target))

  it.each(targets)('%s has its New in the screen it marks, once', (target) => {
    expect(marked.filter((id) => id === target)).toHaveLength(1)
  })

  it('marks nothing as New without a scene that goes there', () => {
    expect(marked.filter((id) => !targets.includes(id as never))).toEqual([])
  })
})
