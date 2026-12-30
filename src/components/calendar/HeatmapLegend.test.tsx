import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { HeatmapLegend } from './HeatmapLegend'

describe('HeatmapLegend', () => {
  it('should render the legend group', () => {
    render(<HeatmapLegend />)

    const legend = screen.getByRole('group', { name: 'Activity level legend' })
    expect(legend).toBeInTheDocument()
  })

  it('should display Less and More labels', () => {
    render(<HeatmapLegend />)

    expect(screen.getByText('Less')).toBeInTheDocument()
    expect(screen.getByText('More')).toBeInTheDocument()
  })

  it('should render all 5 legend color boxes', () => {
    render(<HeatmapLegend />)

    const legend = screen.getByRole('group', { name: 'Activity level legend' })
    const legendItems = within(legend).getAllByRole('listitem')

    expect(legendItems).toHaveLength(5)
  })

  it('should have proper aria-labels on legend items', () => {
    render(<HeatmapLegend />)

    expect(screen.getByRole('listitem', { name: 'No activity: 0%' })).toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: 'Low activity: 1-25%' })).toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: 'Medium activity: 26-50%' })).toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: 'High activity: 51-75%' })).toBeInTheDocument()
    expect(
      screen.getByRole('listitem', { name: 'Very high activity: 76-100%' })
    ).toBeInTheDocument()
  })
})

// Windows' high contrast paints every background in the system's colour, and these fills
// are what the eye reads here. jsdom applies no stylesheet, so this reads the class; the
// computed colours are read in a real engine in e2e/high-contrast-fills.spec.ts.
describe('the legend under forced colors', () => {
  it('keeps the colours of its five boxes', () => {
    render(<HeatmapLegend />)

    for (const box of screen.getAllByRole('listitem')) {
      expect(box.className).toContain('forced-color-adjust-none')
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

describe('the empty box of the legend under forced colors', () => {
  it('is an outline, as the empty days are, and the other four are not', () => {
    render(<HeatmapLegend />)
    const boxes = screen.getAllByRole('listitem')
    expect(boxes.map(isAnOutline)).toEqual([true, false, false, false, false])
  })
})
