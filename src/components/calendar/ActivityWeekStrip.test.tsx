import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { ActivityWeekStrip } from './ActivityWeekStrip'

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
