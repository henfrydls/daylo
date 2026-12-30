import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { YearHeatmap } from './YearHeatmap'
import type { HeatmapLevel } from '../../types'

const onSelectDate = vi.fn()

function dayData(entries: Record<string, [number, HeatmapLevel]>) {
  return new Map(
    Object.entries(entries).map(([date, [completedCount, level]]) => [
      date,
      { completedCount, level },
    ])
  )
}

function paint(props: Partial<Parameters<typeof YearHeatmap>[0]> = {}) {
  return render(
    <YearHeatmap
      year={2026}
      dayData={dayData({ '2026-03-04': [2, 3] })}
      habitsOn={() => 3}
      selectedDate={null}
      onSelectDate={onSelectDate}
      {...props}
    />
  )
}

const cells = () => screen.getAllByTestId('day-cell')
const cellFor = (date: string) =>
  cells().find((c) => c.getAttribute('data-date') === date) as HTMLElement
const tooltip = () => screen.queryByTestId('heatmap-tooltip')

beforeEach(() => {
  onSelectDate.mockReset()
  vi.setSystemTime(new Date(2026, 2, 4, 12))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('what it draws', () => {
  it('gives every day of the year a cell, and the padding none', () => {
    paint()

    expect(cells()).toHaveLength(365)
    expect(cellFor('2026-01-01')).toBeInTheDocument()
    expect(cellFor('2026-12-31')).toBeInTheDocument()
    // The padding holds the shape of the first and last weeks; it must not be clickable,
    // or a year would begin with days belonging to the one before it.
    expect(cellFor('2025-12-31')).toBeUndefined()
  })

  it('says what a day holds', () => {
    paint()

    expect(cellFor('2026-03-04')).toHaveAttribute('aria-label', 'Mar 4, 2026 — 2 of 3 completed')
    expect(cellFor('2026-03-05')).toHaveAttribute('aria-label', 'Mar 5, 2026 — 0 of 3 completed')
  })

  // Before there is anything to track, "0 of 0 completed" says nothing true.
  it('says something else when nothing is tracked yet', () => {
    paint({ habitsOn: () => 0, dayData: dayData({}) })

    expect(cellFor('2026-03-04')).toHaveAttribute('aria-label', 'Mar 4, 2026 — No activities yet')
  })

  it('colours a day by its level', () => {
    paint()

    expect(cellFor('2026-03-04')).toHaveAttribute('data-level', '3')
    expect(cellFor('2026-03-05')).toHaveAttribute('data-level', '0')
  })
})

describe('the tooltip', () => {
  it('opens on the cell under the pointer, and says that cell', () => {
    paint()

    fireEvent.pointerOver(cellFor('2026-03-04'))

    expect(tooltip()).toHaveTextContent('Mar 4, 2026 — 2 of 3 completed')
  })

  // One node, whatever the number of cells. Four thousand of them is the case this whole
  // approach exists for.
  it('is a single node that follows the pointer from cell to cell', () => {
    paint()

    fireEvent.pointerOver(cellFor('2026-03-04'))
    fireEvent.pointerOver(cellFor('2026-07-09'))

    expect(screen.getAllByTestId('heatmap-tooltip')).toHaveLength(1)
    expect(tooltip()).toHaveTextContent('Jul 9, 2026')
  })

  it('closes when the pointer leaves the grid', () => {
    paint()
    fireEvent.pointerOver(cellFor('2026-03-04'))

    fireEvent.pointerLeave(screen.getByRole('group'))

    expect(tooltip()).not.toBeInTheDocument()
  })

  // A keyboard reader gets the same thing the pointer does, or the grid says nothing at
  // all to them.
  it('opens on focus too', () => {
    paint()

    act(() => cellFor('2026-03-04').focus())

    expect(tooltip()).toHaveTextContent('Mar 4, 2026 — 2 of 3 completed')
  })
})

describe('the keyboard', () => {
  it('is one stop for the whole grid', () => {
    paint()

    expect(cells().filter((c) => c.getAttribute('tabindex') === '0')).toHaveLength(1)
    expect(cellFor('2026-01-01')).toHaveAttribute('tabindex', '0')
  })

  it('moves a day down the column and a week across', async () => {
    paint()
    act(() => cellFor('2026-03-04').focus())

    await userEvent.keyboard('{ArrowDown}')
    expect(cellFor('2026-03-05')).toHaveFocus()

    await userEvent.keyboard('{ArrowRight}')
    expect(cellFor('2026-03-12')).toHaveFocus()

    await userEvent.keyboard('{ArrowUp}')
    expect(cellFor('2026-03-11')).toHaveFocus()
  })

  it('takes the tab stop with it', async () => {
    paint()
    act(() => cellFor('2026-03-04').focus())

    await userEvent.keyboard('{ArrowDown}')

    expect(cellFor('2026-03-05')).toHaveAttribute('tabindex', '0')
    expect(cells().filter((c) => c.getAttribute('tabindex') === '0')).toHaveLength(1)
  })

  it('stops at the end of the year rather than wrapping', async () => {
    paint()
    act(() => cellFor('2026-12-31').focus())

    await userEvent.keyboard('{ArrowRight}')

    expect(cellFor('2026-12-31')).toHaveFocus()
  })
})

describe('picking a day', () => {
  it('reports the date that was clicked', async () => {
    paint()

    await userEvent.click(cellFor('2026-07-09'))

    expect(onSelectDate).toHaveBeenCalledWith('2026-07-09')
  })

  it('marks today and the selected day', () => {
    paint({ selectedDate: '2026-07-09' })

    expect(cellFor('2026-07-09').className).toContain('emerald')
    expect(cellFor('2026-03-04').className).toContain('blue')
  })
})

describe('one activity on its own', () => {
  const hiking = {
    name: 'Hiking',
    color: '#8B5CF6',
    done: new Set(['2026-03-04', '2026-03-05']),
  }

  it('paints its own colour on the days it happened', () => {
    paint({ activity: hiking })

    expect(cellFor('2026-03-04')).toHaveStyle({ backgroundColor: '#8B5CF6' })
    expect(cellFor('2026-03-06')).not.toHaveStyle({ backgroundColor: '#8B5CF6' })
  })

  // A single activity on a day is done or it is not, so counting "1 of 1" would be a
  // roundabout way of saying yes.
  it('says done and not done rather than counting', () => {
    paint({ activity: hiking })

    expect(cellFor('2026-03-04')).toHaveAttribute('aria-label', 'Mar 4, 2026 — Hiking done')
    expect(cellFor('2026-03-06')).toHaveAttribute('aria-label', 'Mar 6, 2026 — Hiking not done')
  })

  it('names the row for a screen reader', () => {
    paint({ activity: hiking })

    expect(screen.getByRole('group', { name: 'Hiking in 2026' })).toBeInTheDocument()
  })
})

// Windows' high contrast paints every background in the system's colour, and these fills
// are what the eye reads here. jsdom applies no stylesheet, so this reads the class; the
// computed colours are read in a real engine in e2e/high-contrast-fills.spec.ts.
describe('the year under forced colors', () => {
  it('keeps the colour of every day, in the total and in one activity', () => {
    const { unmount } = paint()
    for (const day of cells()) expect(day.className).toContain('forced-color-adjust-none')
    unmount()

    paint({ activity: { name: 'Hiking', color: '#8B5CF6', done: new Set(['2026-03-04']) } })
    for (const day of cells()) expect(day.className).toContain('forced-color-adjust-none')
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

describe('an empty day under forced colors', () => {
  it('is an outline in the total, and a day with something done is not', () => {
    paint()
    for (const day of cells()) {
      expect(isAnOutline(day)).toBe(day.getAttribute('data-date') !== '2026-03-04')
    }
  })

  it('is an outline in one activity, and a day it was done is not', () => {
    paint({ activity: { name: 'Hiking', color: '#8B5CF6', done: new Set(['2026-03-05']) } })
    for (const day of cells()) {
      expect(isAnOutline(day)).toBe(day.getAttribute('data-date') !== '2026-03-05')
    }
  })
})

/**
 * Opening on today (#357). jsdom lays nothing out, so the heatmap is given a width of 300px
 * and today's day a right edge 700px in (offsetLeft 689 and 11 wide), and the test reads
 * what was written to scrollLeft.
 * The real layout, at the widths where the year is cut, is read in
 * e2e/year-opens-on-today.spec.ts.
 */
describe('opening on today', () => {
  const written: number[] = []
  const originals = {
    scrollLeft: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft')!,
    clientWidth: Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!,
    offsetLeft: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetLeft')!,
    offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!,
  }

  beforeEach(() => {
    written.length = 0
    Object.defineProperty(Element.prototype, 'scrollLeft', {
      configurable: true,
      get: () => 0,
      set: (value: number) => written.push(value),
    })
    Object.defineProperty(Element.prototype, 'clientWidth', {
      configurable: true,
      get: () => 300,
    })
    Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
      configurable: true,
      get(this: HTMLElement) {
        return this.getAttribute('data-date') === '2026-03-04' ? 689 : 0
      },
    })
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get: () => 11,
    })
  })

  afterEach(() => {
    Object.defineProperty(Element.prototype, 'scrollLeft', originals.scrollLeft)
    Object.defineProperty(Element.prototype, 'clientWidth', originals.clientWidth)
    Object.defineProperty(HTMLElement.prototype, 'offsetLeft', originals.offsetLeft)
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', originals.offsetWidth)
  })

  // Today's right edge, two weeks after it (14px a week), less the width: the rest of what
  // shows is the weeks before it.
  it('scrolls so today is in view, two weeks before the right edge', () => {
    paint()
    expect(written).toEqual([700 + 2 * 14 - 300])
  })

  it('starts another year on January', () => {
    paint({ year: 2025 })
    expect(written).toEqual([0])
  })

  it('leaves it where it is when the days, the choice or the activity change', () => {
    const { rerender } = paint()
    rerender(
      <YearHeatmap
        year={2026}
        dayData={dayData({ '2026-03-04': [3, 4], '2026-03-03': [1, 1] })}
        habitsOn={() => 3}
        selectedDate="2026-03-03"
        onSelectDate={onSelectDate}
      />
    )
    expect(written).toHaveLength(1)
  })

  it('opens on today again when it comes back to this year', () => {
    const { rerender } = paint({ year: 2025 })
    rerender(
      <YearHeatmap
        year={2026}
        dayData={dayData({})}
        habitsOn={() => 3}
        selectedDate={null}
        onSelectDate={onSelectDate}
      />
    )
    expect(written).toEqual([0, 700 + 2 * 14 - 300])
  })
})
