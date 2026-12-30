import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ActivityList } from './ActivityList'
import { useCalendarStore } from '../../store'
import type { Activity } from '../../types'

// Mock the store
vi.mock('../../store', () => ({
  useCalendarStore: vi.fn(),
}))

// Mock ActivityForm to avoid rendering complexity
vi.mock('./ActivityForm', () => ({
  ActivityForm: () => null,
}))

// Mock useMediaQuery — default to mobile (false = below 1024px → maxVisible = 5)
const mockUseMediaQuery = vi.fn().mockReturnValue(false)
vi.mock('../../hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../hooks')>()
  return {
    ...actual,
    useMediaQuery: (...args: unknown[]) => mockUseMediaQuery(...args),
  }
})

const makeActivities = (count: number): Activity[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `id-${i + 1}`,
    name: `Activity ${i + 1}`,
    color: '#3B82F6',
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  }))

const mockDeleteActivity = vi.fn()
const mockShowToast = vi.fn()

// Mock the toast hook
vi.mock('../ui', async () => {
  const actual = await vi.importActual('../ui')
  return {
    ...actual,
    useToast: () => ({ showToast: mockShowToast }),
  }
})

function setupStore(activities: Activity[]) {
  const mockStore = vi.mocked(useCalendarStore)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mockStore.mockImplementation((selector?: (state: any) => any) => {
    const state = {
      activities,
      deleteActivity: mockDeleteActivity,
    }
    if (typeof selector === 'function') {
      return selector(state)
    }
    return state
  })
}

describe('ActivityList', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Pagination', () => {
    describe('Mobile (< 1024px) — maxVisible = 5', () => {
      beforeEach(() => {
        mockUseMediaQuery.mockReturnValue(false)
      })

      it('should show all activities when there are 5 or fewer', () => {
        setupStore(makeActivities(5))
        render(<ActivityList />)

        const items = screen.getAllByTestId('activity-item')
        expect(items).toHaveLength(5)
        expect(screen.queryByTestId('show-more-button')).not.toBeInTheDocument()
      })

      it('should show only 5 activities when there are more than 5', () => {
        setupStore(makeActivities(8))
        render(<ActivityList />)

        const items = screen.getAllByTestId('activity-item')
        expect(items).toHaveLength(5)
      })

      it('should show "Show all" button with count when there are more than 5', () => {
        setupStore(makeActivities(8))
        render(<ActivityList />)

        const button = screen.getByTestId('show-more-button')
        expect(button).toBeInTheDocument()
        expect(button).toHaveTextContent('Show all (8)')
      })

      it('should not show "Show all" button when there are 5 or fewer activities', () => {
        setupStore(makeActivities(3))
        render(<ActivityList />)

        expect(screen.queryByTestId('show-more-button')).not.toBeInTheDocument()
      })

      it('should show all activities when "Show all" is clicked', async () => {
        const user = userEvent.setup()
        setupStore(makeActivities(8))
        render(<ActivityList />)

        const button = screen.getByTestId('show-more-button')
        await user.click(button)

        const items = screen.getAllByTestId('activity-item')
        expect(items).toHaveLength(8)
        expect(button).toHaveTextContent('Show less')
      })

      it('should collapse back to 5 when "Show less" is clicked', async () => {
        const user = userEvent.setup()
        setupStore(makeActivities(8))
        render(<ActivityList />)

        const button = screen.getByTestId('show-more-button')
        await user.click(button) // expand
        await user.click(button) // collapse

        const items = screen.getAllByTestId('activity-item')
        expect(items).toHaveLength(5)
        expect(button).toHaveTextContent('Show all (8)')
      })
    })

    describe('Desktop (>= 1024px) — maxVisible = 8', () => {
      beforeEach(() => {
        mockUseMediaQuery.mockReturnValue(true)
      })

      it('should show up to 8 activities without pagination', () => {
        setupStore(makeActivities(8))
        render(<ActivityList />)

        const items = screen.getAllByTestId('activity-item')
        expect(items).toHaveLength(8)
        expect(screen.queryByTestId('show-more-button')).not.toBeInTheDocument()
      })

      it('should show only 8 activities when there are more than 8', () => {
        setupStore(makeActivities(12))
        render(<ActivityList />)

        const items = screen.getAllByTestId('activity-item')
        expect(items).toHaveLength(8)
      })

      it('should show "Show all" button when there are more than 8', () => {
        setupStore(makeActivities(12))
        render(<ActivityList />)

        const button = screen.getByTestId('show-more-button')
        expect(button).toBeInTheDocument()
        expect(button).toHaveTextContent('Show all (12)')
      })

      it('should show all activities when "Show all" is clicked', async () => {
        const user = userEvent.setup()
        setupStore(makeActivities(12))
        render(<ActivityList />)

        const button = screen.getByTestId('show-more-button')
        await user.click(button)

        const items = screen.getAllByTestId('activity-item')
        expect(items).toHaveLength(12)
        expect(button).toHaveTextContent('Show less')
      })

      it('should collapse back to 8 when "Show less" is clicked', async () => {
        const user = userEvent.setup()
        setupStore(makeActivities(12))
        render(<ActivityList />)

        const button = screen.getByTestId('show-more-button')
        await user.click(button) // expand
        await user.click(button) // collapse

        const items = screen.getAllByTestId('activity-item')
        expect(items).toHaveLength(8)
        expect(button).toHaveTextContent('Show all (12)')
      })
    })

    it('should call useMediaQuery with the lg breakpoint', () => {
      setupStore(makeActivities(3))
      render(<ActivityList />)

      expect(mockUseMediaQuery).toHaveBeenCalledWith('(min-width: 1024px)')
    })
  })

  describe('Empty State', () => {
    it('should show empty message when there are no activities', () => {
      setupStore([])
      render(<ActivityList />)

      expect(screen.getByTestId('activity-list-empty').textContent).toBe('No activities yet.')
    })

    // With nothing made yet the green to press is the door on the calendar. A second green
    // button here made two things to choose between, on the phone and on the desktop alike.
    it('keeps "+ Add" grey while there are no activities', () => {
      setupStore([])
      render(<ActivityList />)

      const add = screen.getByTestId('add-activity-button')
      expect(add.className).toContain('bg-gray-100')
      expect(add.className).not.toContain('bg-emerald-500')
    })

    it('makes "+ Add" green again once there is an activity', () => {
      setupStore(makeActivities(1))
      render(<ActivityList />)

      const add = screen.getByTestId('add-activity-button')
      expect(add.className).toContain('bg-emerald-500')
      expect(add.className).not.toContain('bg-gray-100')
    })

    // Deleting the last activity raises "Activity deleted" in the bottom corner, and on a
    // phone the panel ends right there: the words sat under the toast. The room below them
    // is the toast's, only where the panel is a sheet from the bottom edge.
    it('leaves room under the words for the toast, below the desktop width only', () => {
      setupStore([])
      render(<ActivityList />)

      const words = screen.getByTestId('activity-list-empty')
      expect(words.className).toMatch(/(^|\s)pb-24(\s|$)/)
      expect(words.className).toMatch(/(^|\s)lg:pb-8(\s|$)/)
    })
  })
})

// Windows' high contrast paints every background in the system's colour, and the dot was
// the only thing that said which colour an activity wears. The computed colour is read in a
// real engine in e2e/high-contrast-fills.spec.ts.
describe('the colour dot under forced colors', () => {
  it('keeps its colour', () => {
    setupStore(makeActivities(2))
    render(<ActivityList />)
    for (const item of screen.getAllByTestId('activity-item')) {
      const dot = item.querySelector('[style*="background-color"]') as HTMLElement
      expect(dot.className).toContain('forced-color-adjust-none')
    }
  })
})
