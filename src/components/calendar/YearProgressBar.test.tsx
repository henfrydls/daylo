import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { YearProgressBar } from './YearProgressBar'

const MOCK_DATE = new Date(2024, 5, 15) // June 15, 2024

describe('YearProgressBar', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(MOCK_DATE)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const defaultProps = {
    year: 2024,
    logsByDate: new Map<string, number>(),
    totalActivities: 2,
  }

  // Henfry read "20/277 days active" on his phone and took the 277 for a mistake. It was
  // the days gone by in the year, which the slash never said. The count has not changed.
  describe('what the two numbers are', () => {
    it('says how many days have gone by, in this year', () => {
      render(<YearProgressBar {...defaultProps} />)

      // 1 January to 15 June 2024, inclusive.
      expect(screen.getByText(/days so far/).textContent).toBe('0 of 167 days so far · 0%')
    })

    // A year that has ended has no "so far" about it: every day of it has gone by, and
    // the sentence would be promising days that are never coming.
    it('drops the "so far" once the year is over', () => {
      render(<YearProgressBar {...defaultProps} year={2023} />)

      const line = screen.getByText(/of 365 days/)
      expect(line.textContent).toBe('0 of 365 days · 0%')
      expect(line.textContent).not.toContain('so far')
    })
  })

  // Henfry read "Best: Oct  16%" on his phone and took the 16% for October's, which was
  // 68%. The percentage is the year's: the active days over the days gone by. It belongs
  // with those two numbers, and "Best" stands alone with its month.
  describe('where the year percentage sits', () => {
    // Twenty days in March and one in January: two months with something in them, so
    // there is a best one to name.
    const marchLogs = () => {
      const logsByDate = new Map<string, number>([['2024-01-10', 1]])
      for (let d = 1; d <= 20; d++) {
        logsByDate.set(`2024-03-${String(d).padStart(2, '0')}`, 1)
      }
      return logsByDate
    }

    it('reads with the days it is counted from', () => {
      render(<YearProgressBar {...defaultProps} logsByDate={marchLogs()} />)

      // 21 of 167 is 13%.
      const days = screen.getByText(/of 167 days so far/)
      expect(days.textContent).toBe('21 of 167 days so far · 13%')
      expect(days).toContainElement(screen.getByText('13%'))
    })

    it('is not beside the best month', () => {
      render(<YearProgressBar {...defaultProps} logsByDate={marchLogs()} />)

      const best = screen.getByText(/Best:/)
      expect(best.textContent).toBe('Best: Mar')

      // Climb from the percentage to the first group that also holds "Best". If they were
      // neighbours that would be a little group of their own; it has to be the whole row,
      // the one that also holds the days.
      let group: HTMLElement | null = screen.getByText('13%')
      while (group && !group.textContent?.includes('Best')) group = group.parentElement
      expect(group).toContainElement(screen.getByText(/of 167 days so far/))
    })
  })

  it('should not render when there are no activities', () => {
    const { container } = render(<YearProgressBar {...defaultProps} totalActivities={0} />)

    expect(container.firstChild).toBeNull()
  })

  it('should render the progress bar', () => {
    render(<YearProgressBar {...defaultProps} />)

    expect(screen.getByTestId('year-progress-bar')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
  })

  it('should show 0% when no logs', () => {
    render(<YearProgressBar {...defaultProps} />)

    expect(screen.getByText('0%')).toBeInTheDocument()
    expect(screen.getByText(/days so far/)).toBeInTheDocument()
  })

  it('should calculate percentage correctly', () => {
    const logsByDate = new Map<string, number>()
    // Add logs for 10 days
    for (let d = 1; d <= 10; d++) {
      logsByDate.set(`2024-01-${String(d).padStart(2, '0')}`, 1)
    }

    render(<YearProgressBar {...defaultProps} logsByDate={logsByDate} />)

    // 10 active days out of ~167 elapsed days (Jan 1 - Jun 15)
    expect(screen.getByText('10')).toBeInTheDocument()
    expect(screen.getByText(/days so far/)).toBeInTheDocument()
  })

  // "N of M days" has the days gone by on the right, so a day still to
  // come on the left would be claiming more active days than there have been. An imported
  // file can carry dates in the future.
  it('does not count a day still to come among the active ones', () => {
    const logsByDate = new Map<string, number>()
    logsByDate.set('2024-06-14', 1)
    logsByDate.set('2024-12-01', 1)

    render(<YearProgressBar {...defaultProps} logsByDate={logsByDate} />)

    expect(screen.getByText(/days so far/).textContent).toMatch(/^1 of /)
  })

  it('should show best month', () => {
    const logsByDate = new Map<string, number>([['2024-02-03', 1]])
    // Add many logs in March
    for (let d = 1; d <= 20; d++) {
      logsByDate.set(`2024-03-${String(d).padStart(2, '0')}`, 1)
    }

    render(<YearProgressBar {...defaultProps} logsByDate={logsByDate} />)

    expect(screen.getByText('Mar')).toBeInTheDocument()
    expect(screen.getByText(/Best:/)).toBeInTheDocument()
  })

  // "Best: Nov" in the first month of using Daylo names the only month there is. Best
  // means something once there are two months to choose between.
  describe('the best month, while there is only one', () => {
    it('is not named when only one month has a day done', () => {
      const logsByDate = new Map<string, number>()
      for (let d = 1; d <= 20; d++) {
        logsByDate.set(`2024-03-${String(d).padStart(2, '0')}`, 1)
      }

      render(<YearProgressBar {...defaultProps} logsByDate={logsByDate} />)

      expect(screen.getByTestId('year-progress-bar')).not.toHaveTextContent(/Best/)
    })

    it('is named from the second month on, even with a single day in it', () => {
      const logsByDate = new Map<string, number>([['2024-04-02', 1]])
      for (let d = 1; d <= 20; d++) {
        logsByDate.set(`2024-03-${String(d).padStart(2, '0')}`, 1)
      }

      render(<YearProgressBar {...defaultProps} logsByDate={logsByDate} />)

      expect(screen.getByText(/Best:/).textContent).toBe('Best: Mar')
    })

    // "Only one month with data" is the first month of using Daylo, not the first month of
    // every year. Somebody with years behind them would otherwise lose "Best" all January.
    it('is named in a January that follows months done in the years before', () => {
      vi.setSystemTime(new Date(2025, 0, 20))
      const logsByDate = new Map<string, number>([
        ['2024-11-05', 1],
        ['2024-12-10', 1],
      ])
      for (let d = 1; d <= 15; d++) {
        logsByDate.set(`2025-01-${String(d).padStart(2, '0')}`, 1)
      }

      render(<YearProgressBar {...defaultProps} year={2025} logsByDate={logsByDate} />)

      expect(screen.getByText(/Best:/).textContent).toBe('Best: Jan')
    })

    // Months done in other years let "Best" be named, but only a month of the year on
    // screen can be it: a year with nothing done in it has no best month.
    it('is not named for a year with nothing done, whatever came before', () => {
      const logsByDate = new Map<string, number>([
        ['2023-03-05', 1],
        ['2023-04-10', 1],
      ])

      render(<YearProgressBar {...defaultProps} logsByDate={logsByDate} />)

      expect(screen.getByTestId('year-progress-bar')).not.toHaveTextContent(/Best/)
    })

    // A day still to come is not a month with data: it is not counted anywhere else.
    it('does not count a month only a day still to come is in', () => {
      const logsByDate = new Map<string, number>([['2024-09-02', 1]])
      for (let d = 1; d <= 20; d++) {
        logsByDate.set(`2024-03-${String(d).padStart(2, '0')}`, 1)
      }

      render(<YearProgressBar {...defaultProps} logsByDate={logsByDate} />)

      expect(screen.getByTestId('year-progress-bar')).not.toHaveTextContent(/Best/)
    })
  })

  it('should have proper aria attributes on progress bar', () => {
    render(<YearProgressBar {...defaultProps} />)

    const progressbar = screen.getByRole('progressbar')
    expect(progressbar).toHaveAttribute('aria-valuenow', '0')
    expect(progressbar).toHaveAttribute('aria-valuemin', '0')
    expect(progressbar).toHaveAttribute('aria-valuemax', '100')
  })

  // The year the person started in is counted from their first day, as the month is (lib/
  // monthCompletion): on 15 June, somebody who began on the 9th with six of seven days done
  // read "6 of 167 days so far · 4%" beside a month card saying 6 of 7.
  describe('in the year the person started', () => {
    const week = () => {
      const logsByDate = new Map<string, number>()
      for (const d of [9, 10, 11, 13, 14, 15])
        logsByDate.set(`2024-06-${String(d).padStart(2, '0')}`, 1)
      return logsByDate
    }

    it('counts from the first day, with "so far" while the year runs', () => {
      render(<YearProgressBar {...defaultProps} logsByDate={week()} firstDay="2024-06-09" />)

      expect(screen.getByText(/days so far/).textContent).toBe('6 of 7 days so far · 86%')
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '86')
    })

    // The first day itself, with something done: one day, and the word agrees with it.
    it('says 1 of 1 day on the first day', () => {
      const logsByDate = new Map([['2024-06-15', 1]])
      render(<YearProgressBar {...defaultProps} logsByDate={logsByDate} firstDay="2024-06-15" />)

      expect(screen.getByText(/so far/).textContent).toBe('1 of 1 day so far · 100%')
    })

    it('counts a year already over from the first day to its end', () => {
      render(<YearProgressBar {...defaultProps} year={2023} firstDay="2023-12-01" />)

      expect(screen.getByText(/of 31 days/).textContent).toBe('0 of 31 days · 0%')
    })

    it('leaves the years after it as they were', () => {
      render(<YearProgressBar {...defaultProps} firstDay="2023-12-01" />)

      expect(screen.getByText(/days so far/).textContent).toBe('0 of 167 days so far · 0%')
    })

    it('leaves the years before it as they were', () => {
      render(<YearProgressBar {...defaultProps} year={2023} firstDay="2024-06-09" />)

      expect(screen.getByText(/of 365 days/).textContent).toBe('0 of 365 days · 0%')
    })
  })
})
