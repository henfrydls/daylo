import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MonthView } from './MonthView'
import { useCalendarStore } from '../../store'
import { formatDate } from '../../lib/dates'
import { DONE_COLORS, doneColor } from '../../lib/colors'
import type { Activity, ActivityLog } from '../../types'

/** A completed day in the month wears the color chosen in Settings (#207). */

const today = new Date()
const year = today.getFullYear()
const month = today.getMonth()
const dayOf = (y: number, m: number, d: number) => formatDate(new Date(y, m, d))
const TENTH = dayOf(year, month, 10)
const ELEVENTH = dayOf(year, month, 11)
// Always in the grid: six rows of seven are more than any month and its first week.
const NEXT_SECOND = dayOf(year, month + 1, 2)

const habit = (id: string, color: string): Activity => ({
  id,
  name: id,
  color,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})
const done = (activityId: string, date: string, completed = true): ActivityLog => ({
  id: `${activityId}-${date}`,
  activityId,
  date,
  completed,
  createdAt: date,
})

const cell = (date: string) => screen.getByRole('button', { name: new RegExp(`^${date},`) })
const grid = () => cell(TENTH).parentElement!

function atWidth(width: number) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => {
      const min = /min-width:\s*(\d+)px/.exec(query)
      return {
        matches: min === null || width >= Number(min[1]),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }
    }),
  })
}

beforeEach(() => {
  atWidth(1280)
  useCalendarStore.setState({
    activities: ['#10B981', '#3B82F6', '#8B5CF6', '#EC4899'].map((c, i) => habit(`a${i}`, c)),
    logs: [done('a0', TENTH), done('a1', ELEVENTH, false), done('a0', NEXT_SECOND)],
    selectedYear: year,
    selectedMonth: month,
    selectedDate: null,
    currentView: 'month',
    doneColor: 'green',
    _hasHydrated: true,
  })
})

describe('the fill of a completed day', () => {
  it('is the chosen color, handed to the grid', () => {
    useCalendarStore.setState({ doneColor: 'pink' })
    render(<MonthView />)
    expect(grid().style.getPropertyValue('--done')).toBe(doneColor('pink').fill)
    expect(grid().style.getPropertyValue('--done-over')).toBe(doneColor('pink').over)
    expect(cell(TENTH)).toHaveAttribute('data-done', 'true')
    expect(cell(TENTH).className).toContain('bg-(--done)')
  })

  it('is green for somebody who never chose', () => {
    render(<MonthView />)
    expect(grid().style.getPropertyValue('--done')).toBe(DONE_COLORS[1].fill)
  })

  it('is white with None: the month as it was, the dots alone', () => {
    useCalendarStore.setState({ doneColor: 'none' })
    render(<MonthView />)
    expect(grid().style.getPropertyValue('--done')).toBe('#FFFFFF')
  })

  it('is green for a color this build does not know, and the stored one is kept', () => {
    useCalendarStore.setState({ doneColor: 'orange' })
    render(<MonthView />)
    expect(grid().style.getPropertyValue('--done')).toBe(doneColor('green').fill)
    expect(useCalendarStore.getState().doneColor).toBe('orange')
  })

  it('is not worn by a day with only an unticked record', () => {
    render(<MonthView />)
    expect(cell(ELEVENTH)).not.toHaveAttribute('data-done')
    expect(cell(ELEVENTH).className).toContain('bg-white')
  })

  // A day of another month stays grey, dots and all: the fill is this month's.
  it('is not worn by a day of another month', () => {
    render(<MonthView />)
    expect(cell(NEXT_SECOND)).not.toHaveAttribute('data-done')
    expect(cell(NEXT_SECOND).className).toContain('bg-gray-50')
  })
})

describe('the day that is open', () => {
  // A ring and nothing else: its old emerald-50 fill is now what a done day looks like.
  it('gains a dark green ring over its fill, and no fill of its own', () => {
    useCalendarStore.setState({ selectedDate: TENTH })
    render(<MonthView />)
    const open = cell(TENTH)
    expect(open.className).toContain('ring-emerald-900')
    expect(open.className).toContain('bg-(--done)')
    expect(open.className).not.toContain('bg-emerald-50')
  })
})

describe('the dots', () => {
  beforeEach(() => {
    useCalendarStore.setState({
      logs: ['a0', 'a1', 'a2', 'a3'].map((a) => ({ ...done(a, TENTH), id: `${a}-x` })),
    })
  })
  // The dots are the spans painted with an activity's color.
  const dots = () => cell(TENTH).querySelectorAll<HTMLElement>('span[style*="background-color"]')

  it('are 8 px at every width, and keep their color under forced colors', () => {
    render(<MonthView />)
    expect(dots()).toHaveLength(3)
    for (const dot of dots()) {
      expect(dot.className).toMatch(/(^|\s)w-2(\s|$)/)
      expect(dot.className).toContain('forced-color-adjust-none')
    }
  })

  // Four on a phone: two dots and "+2", so the line never wraps. Three and "+1" wider.
  it('say "+2" after two on a phone and "+1" after three wider, in a darker gray', () => {
    render(<MonthView />)
    expect(dots()[2].className).toContain('hidden sm:inline-block')
    const more = cell(TENTH).querySelector('.text-gray-600')!
    expect(more.querySelector('.sm\\:hidden')).toHaveTextContent('+2')
    expect(more.querySelector('.hidden.sm\\:inline')).toHaveTextContent('+1')
  })

  /** A day with this many activities done, on the tenth. */
  const many = (count: number) =>
    useCalendarStore.setState({
      logs: Array.from({ length: count }, (_, at) => ({ ...done(`a${at}`, TENTH), id: `m${at}` })),
    })
  const phone = () => cell(TENTH).querySelector('.text-gray-600 .sm\\:hidden')
  const wider = () => cell(TENTH).querySelector('.text-gray-600 .hidden.sm\\:inline')

  // Two digits beside two dots do not fit a phone's cell (#324): from twelve, one dot and
  // the exact rest, so the dots and the figure still add up to the day.
  it('keep two dots on a phone up to eleven, with "+9"', () => {
    many(11)
    render(<MonthView />)
    expect(dots()[1].className).not.toMatch(/(^|\s)hidden(\s|$)/)
    expect(phone()).toHaveTextContent('+9')
    expect(wider()).toHaveTextContent('+8')
  })

  // With the phone's text large enough to make the grid tight (e2e/large-text.spec.ts
  // measures it), the second dot goes from four, and the figure after the one dot is
  // everything else: "+3" beside two dots was cut at 320px with text at 130%.
  it('keep one dot in a tight grid from four, with the exact rest', () => {
    many(4)
    render(<MonthView />)
    expect(dots()[1].className).toContain('@max-[13.5em]:hidden')
    expect(phone()!.className).toContain('@max-[13.5em]:hidden')
    const tight = cell(TENTH).querySelector('.text-gray-600 .hidden.\\@max-\\[13\\.5em\\]\\:inline')
    expect(tight).toHaveTextContent(/^\+3$/)
  })

  it('leave the tight grid alone from twelve, where one dot is already the rule', () => {
    many(12)
    render(<MonthView />)
    expect(dots()[1].className).not.toContain('@max-[13.5em]')
    expect(cell(TENTH).querySelectorAll('.text-gray-600 .sm\\:hidden')).toHaveLength(1)
  })

  it('keep one dot on a phone from twelve, with the exact rest', () => {
    many(12)
    render(<MonthView />)
    expect(dots()[0].className).not.toContain('hidden')
    expect(dots()[1].className).toContain('hidden sm:inline-block')
    expect(dots()[2].className).toContain('hidden sm:inline-block')
    expect(phone()).toHaveTextContent('+11')
    expect(wider()).toHaveTextContent('+9')
  })

  // Three digits do not fit a phone's cell even after one dot: from a hundred, "99+".
  it('say "99+" on a phone from a hundred and one', () => {
    many(101)
    render(<MonthView />)
    expect(phone()).toHaveTextContent(/^99\+$/)
    expect(wider()).toHaveTextContent('+98')
  })

  it('say "+99" on a phone for a hundred', () => {
    many(100)
    render(<MonthView />)
    expect(phone()).toHaveTextContent(/^\+99$/)
  })

  it('say "+24" after one dot on a phone for twenty five, and "+22" after three wider', () => {
    many(25)
    render(<MonthView />)
    expect(dots()[1].className).toContain('hidden sm:inline-block')
    expect(phone()).toHaveTextContent('+24')
    expect(wider()).toHaveTextContent('+22')
  })
})
