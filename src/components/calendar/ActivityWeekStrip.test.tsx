import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { ActivityWeekStrip } from './ActivityWeekStrip'
import { act } from '@testing-library/react'
import { useCalendarStore } from '../../store'

const WEDNESDAY = new Date(2026, 8, 9, 12)

function paint(props: Partial<Parameters<typeof ActivityWeekStrip>[0]> = {}) {
  return render(
    <ActivityWeekStrip
      name="Hiking"
      color="#8B5CF6"
      done={new Set(['2026-09-06', '2026-09-07', '2026-09-08'])}
      end={WEDNESDAY}
      days={102}
      streak={2}
      {...props}
    />
  )
}

const blocks = () => screen.getAllByTestId('week-block')
const lastBlock = () => blocks()[blocks().length - 1]

describe('the strip', () => {
  it('is twenty six blocks', () => {
    paint()

    expect(blocks()).toHaveLength(26)
  })

  it('says whose it is and how it is going', () => {
    paint()

    const strip = screen.getByTestId('strip-Hiking')
    expect(strip).toHaveTextContent('Hiking')
    expect(strip).toHaveTextContent('102 days · 2 streak')
  })

  it('says one day, not one days', () => {
    paint({ days: 1, streak: 0 })

    expect(screen.getByTestId('strip-Hiking')).toHaveTextContent('1 day')
    expect(screen.getByTestId('strip-Hiking')).not.toHaveTextContent('1 days')
  })

  // The rule of the pill in the header: one day is not a run yet. "1 streak" beside every
  // activity done yesterday or today said a run was going where there was only a day.
  it('says nothing about a run of one day', () => {
    paint({ days: 4, streak: 1 })

    const strip = screen.getByTestId('strip-Hiking')
    expect(strip).toHaveTextContent('4 days')
    expect(strip).not.toHaveTextContent(/streak/)
    expect(strip).not.toHaveTextContent('·')
  })

  it('says the run from two days in a row', () => {
    paint({ days: 4, streak: 2 })

    expect(screen.getByTestId('strip-Hiking')).toHaveTextContent('4 days · 2 streak')
  })

  // "4 days · 0 streak" said nothing a person could use: a run of nothing is not a run.
  // With no run going, the line is the days alone.
  it('says nothing about a run when there is none', () => {
    paint({ days: 4, streak: 0 })

    const strip = screen.getByTestId('strip-Hiking')
    expect(strip).toHaveTextContent('4 days')
    expect(strip).not.toHaveTextContent(/streak/)
    expect(strip).not.toHaveTextContent('·')
  })

  // Without this the strip is twenty six anonymous rectangles: a phone has no hover, so
  // the block itself has to carry what it means.
  it('tells a screen reader what a block holds', () => {
    paint()

    expect(lastBlock()).toHaveAttribute('aria-label', 'Week of Sep 6: 3 of 7 days')
  })

  it('explains its own unit, and the months it spans', () => {
    paint()

    const strip = screen.getByTestId('strip-Hiking')
    expect(strip).toHaveTextContent('each block is one week')
    expect(strip).toHaveTextContent('Mar')
    expect(strip).toHaveTextContent('Sep')
  })
})

describe('how solid a week looks', () => {
  it('darkens with the days done in it', () => {
    paint({ done: new Set(['2026-09-06', '2026-09-07', '2026-09-08']) })

    expect(lastBlock()).toHaveStyle({ backgroundColor: '#8B5CF6', opacity: '0.6' })
  })

  it('is the full colour for a whole week', () => {
    const week = ['06', '07', '08', '09', '10', '11', '12'].map((d) => `2026-09-${d}`)
    paint({ done: new Set(week) })

    expect(lastBlock()).toHaveStyle({ backgroundColor: '#8B5CF6', opacity: '1' })
  })

  // An empty week is grey, not a very faint version of the colour: a run of nothing has to
  // read as nothing at arm's length.
  it('is grey when the week is empty', () => {
    paint({ done: new Set() })

    expect(lastBlock()).not.toHaveStyle({ backgroundColor: '#8B5CF6' })
    expect(lastBlock()).toHaveAttribute('data-days', '0')
  })
})

describe('a year already over', () => {
  it('ends on the week it is given rather than on today', () => {
    paint({ end: new Date(2025, 11, 31, 12), done: new Set(['2025-12-29']) })

    expect(lastBlock()).toHaveAttribute('aria-label', 'Week of Dec 28: 1 of 7 days')
    expect(within(screen.getByTestId('strip-Hiking')).getByText('Dec')).toBeInTheDocument()
  })
})

describe('the strip, by the day the week starts on (#348)', () => {
  const MONDAY_28_DEC = new Date(2026, 11, 28, 12)

  afterEach(() => {
    act(() => useCalendarStore.setState({ weekStart: 'sunday' }))
  })

  it('starts each block on a Sunday until somebody chooses', () => {
    paint({ end: MONDAY_28_DEC, done: new Set() })
    expect(lastBlock()).toHaveAccessibleName('Week of Dec 27: 0 of 7 days')
  })

  it('starts each block on a Monday, and says so, when the week starts on Monday', () => {
    useCalendarStore.setState({ weekStart: 'monday' })
    paint({ end: MONDAY_28_DEC, done: new Set() })
    expect(blocks()).toHaveLength(26)
    expect(lastBlock()).toHaveAccessibleName('Week of Dec 28: 0 of 7 days')
  })

  it('moves the weeks as soon as the setting changes', () => {
    // Sunday 27 December is the first day of the last Sunday week and the last of a Monday one.
    paint({ end: MONDAY_28_DEC, done: new Set(['2026-12-27']) })
    expect(lastBlock()).toHaveAttribute('data-days', '1')
    act(() => useCalendarStore.getState().setWeekStart('monday'))
    expect(lastBlock()).toHaveAttribute('data-days', '0')
    expect(blocks()[24]).toHaveAttribute('data-days', '1')
  })
})

// Windows' high contrast paints every background in the system's colour, and these fills
// are what the eye reads here. jsdom applies no stylesheet, so this reads the class; the
// computed colours are read in a real engine in e2e/high-contrast-fills.spec.ts.
describe('the strip under forced colors', () => {
  it('keeps the colour of every block', () => {
    paint()

    for (const block of blocks()) {
      expect(block.className).toContain('forced-color-adjust-none')
    }
  })
})

// An empty day under forced colors is an outline: the system's background and a thin gray
// border. Daylo's own light gray was the brightest thing on a dark high-contrast screen.
const EMPTY_IN_FORCED_COLORS = [
  'forced-colors:bg-[Canvas]',
  'forced-colors:border',
  'forced-colors:border-[GrayText]',
]
const isAnOutline = (el: Element) =>
  EMPTY_IN_FORCED_COLORS.every((c) => el.className.split(/\s+/).includes(c))

describe('an empty week under forced colors', () => {
  it('is an outline, and a week with days in it is not', () => {
    paint()
    const all = blocks()
    expect(all.some((b) => b.getAttribute('data-days') === '0')).toBe(true)
    expect(all.some((b) => b.getAttribute('data-days') !== '0')).toBe(true)
    for (const block of all) {
      expect(isAnOutline(block)).toBe(block.getAttribute('data-days') === '0')
    }
  })
})
