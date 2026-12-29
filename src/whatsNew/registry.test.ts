import { describe, it, expect } from 'vitest'
import { newsFor, newsFrom } from './registry'
import type { Local, NewsFile, Scene } from './types'

const local: Local = {
  platform: 'android',
  wide: false,
  weekStart: 'sunday',
  doneColor: 'green',
  activities: [],
  logs: [],
  today: '2026-12-29',
}

const scene = (title: string, applies: Scene['applies'] = () => true): Scene => ({
  id: 'week-start',
  target: 'week-start',
  title,
  alt: `${title}, drawn.`,
  applies,
  duration: 1000,
  gestures: [],
  Drawing: () => null,
})

const files = (byVersion: Record<string, NewsFile>) =>
  Object.fromEntries(
    Object.entries(byVersion).map(([version, file]) => [`./scenes/${version}.tsx`, file])
  )

describe('which scenes a version draws', () => {
  it("are the ones in the file named after the version, and only that file's", () => {
    const news = newsFrom(
      files({
        '1.6.6': { scenes: [scene('New in 1.6.6')], also: 'Also: something.' },
        '1.6.5': { scenes: [scene('Old news')] },
      }),
      '1.6.6',
      local
    )
    expect(news.scenes.map((one) => one.title)).toEqual(['New in 1.6.6'])
    expect(news.also).toBe('Also: something.')
  })

  // A drawing of an old version must never be shown as what a new one brings.
  it('are none when the version has no file', () => {
    expect(newsFrom(files({ '1.6.6': { scenes: [scene('A')] } }), '1.6.7', local)).toEqual({
      scenes: [],
      also: null,
    })
  })

  it('do not take a file whose name only starts like the version', () => {
    expect(newsFrom(files({ '1.6.66': { scenes: [scene('A')] } }), '1.6.6', local).scenes).toEqual(
      []
    )
  })

  it('leave out what does not apply to this device', () => {
    const news = newsFrom(
      files({
        '2.0.0': {
          scenes: [
            scene('Everywhere'),
            scene('Desktop only', (here) => here.platform === 'desktop'),
          ],
        },
      }),
      '2.0.0',
      local
    )
    expect(news.scenes.map((one) => one.title)).toEqual(['Everywhere'])
  })

  it('are three at most', () => {
    const news = newsFrom(
      files({ '2.0.0': { scenes: ['A', 'B', 'C', 'D'].map((title) => scene(title)) } }),
      '2.0.0',
      local
    )
    expect(news.scenes.map((one) => one.title)).toEqual(['A', 'B', 'C'])
  })

  it('carry no line of their own when the file has none', () => {
    expect(newsFrom(files({ '2.0.0': { scenes: [] } }), '2.0.0', local)).toEqual({
      scenes: [],
      also: null,
    })
  })
})

describe('the files in the repository', () => {
  it('give 1.6.6 the week that starts on Monday, and a line about importing', () => {
    const news = newsFor('1.6.6', local)
    expect(news.scenes.map((one) => one.id)).toEqual(['week-start'])
    expect(news.also).toBe(
      'Also: importing a backup no longer duplicates activities you already have.'
    )
  })

  it('give a version with no file nothing to draw', () => {
    expect(newsFor('1.6.5', local)).toEqual({ scenes: [], also: null })
  })
})
