import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import { StreakChip as Chip } from './StreakChip'

const nothing = () => {}

/** The chip as the tests below need it, pressing it doing nothing unless asked to. */
function StreakChip(props: {
  streak: number
  todayDone: boolean
  onOpen?: () => void
  expanded?: boolean
}) {
  return <Chip onOpen={nothing} expanded={false} {...props} />
}

/** jsdom has no matchMedia, and the chip asks it whether anybody wants movement. */
function wants(movement: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? !movement : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  })
}

describe('the streak chip', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    wants(true)
  })
  afterEach(() => vi.useRealTimers())

  it('says the run and whether today is in it', () => {
    render(<StreakChip streak={4} todayDone={false} />)

    expect(screen.getByTestId('streak-chip')).toHaveTextContent('4 days')
    expect(screen.getByTestId('streak-chip')).toHaveAccessibleName(
      '4 days in a row, today not logged yet. Show your streak'
    )
  })

  // One day is not a run yet. The pill comes from the second day in a row, at every width,
  // so the first thing it ever says is "2 days", and the hollow ember that sat in the header
  // the morning after a single day is gone with it.
  it.each([true, false])('is not there with a run of one day (today in: %s)', (todayDone) => {
    render(<StreakChip streak={1} todayDone={todayDone} />)

    expect(screen.queryByTestId('streak-chip')).not.toBeInTheDocument()
  })

  it('is there from two days in a row', () => {
    render(<StreakChip streak={2} todayDone />)

    expect(screen.getByTestId('streak-chip')).toHaveTextContent(/^2 days$/)
    expect(screen.getByTestId('streak-chip')).toHaveAccessibleName(
      '2 days in a row, today included. Show your streak'
    )
  })

  // The second day is where the pill arrives, and it arrives saying 2. Walking up from a
  // 1 that was never on screen would show "1 day" for a tenth of a second.
  it('says 2 from its first frame when a run of one becomes two', () => {
    const { rerender } = render(<StreakChip streak={1} todayDone={false} />)
    rerender(<StreakChip streak={2} todayDone />)

    expect(screen.getByTestId('streak-chip')).toHaveTextContent(/^2 days$/)
    act(() => void vi.advanceTimersByTime(2000))
    expect(screen.getByTestId('streak-chip')).toHaveTextContent(/^2 days$/)
  })

  // Not for a single frame either. The walk would be put right by the effect before jsdom
  // could be asked, so this watches the DOM itself for a 1 being drawn and then replaced.
  it('never draws the 1 it is not showing, on the way to 2', () => {
    const { container, rerender } = render(<StreakChip streak={1} todayDone={false} />)
    const watching = new MutationObserver(() => {})
    watching.observe(container, {
      subtree: true,
      childList: true,
      characterData: true,
      characterDataOldValue: true,
    })
    rerender(<StreakChip streak={2} todayDone />)
    const replaced = watching
      .takeRecords()
      .filter((record) => record.type === 'characterData')
      .map((record) => record.oldValue)
    watching.disconnect()

    expect(replaced).not.toContain('1')
    expect(screen.getByTestId('streak-chip')).toHaveTextContent(/^2 days$/)
  })

  // Yesterday and today logged together take a run of one to three. Nothing walks up from
  // a number that was never on screen: it says 3 and stays there.
  it('jumps from a run of one, rather than walking through 2', () => {
    const { rerender } = render(<StreakChip streak={1} todayDone={false} />)
    rerender(<StreakChip streak={3} todayDone />)

    expect(screen.getByTestId('streak-chip')).toHaveTextContent(/^3 days$/)
    act(() => void vi.advanceTimersByTime(100))
    expect(screen.getByTestId('streak-chip')).toHaveTextContent(/^3 days$/)
    act(() => void vi.advanceTimersByTime(1000))
    expect(screen.getByTestId('streak-chip')).toHaveTextContent(/^3 days$/)
  })

  // Nothing to say and nothing said. A chip reading "0 days" tells somebody who has just
  // missed a day that they have nothing, in the one place they cannot look away from.
  it('is not there at all with no run', () => {
    render(<StreakChip streak={0} todayDone={false} />)

    expect(screen.queryByTestId('streak-chip')).not.toBeInTheDocument()
  })

  // The number walks rather than jumping, so a change is noticed without anything being
  // interrupted. It is the whole of the movement Henfry asked for.
  it('counts up to the new number instead of replacing it', () => {
    const { rerender } = render(<StreakChip streak={4} todayDone={false} />)
    rerender(<StreakChip streak={6} todayDone />)

    expect(screen.getByTestId('streak-chip')).toHaveTextContent('4 days')
    act(() => void vi.advanceTimersByTime(100))
    expect(screen.getByTestId('streak-chip')).toHaveTextContent('5 days')
    act(() => void vi.advanceTimersByTime(100))
    expect(screen.getByTestId('streak-chip')).toHaveTextContent('6 days')
  })

  // And it stops there. A counter that walks past its target is a counter that was written
  // with a timer and never watched.
  it('stops at the number it was given', () => {
    const { rerender } = render(<StreakChip streak={2} todayDone={false} />)
    rerender(<StreakChip streak={3} todayDone />)

    act(() => void vi.advanceTimersByTime(2000))
    expect(screen.getByTestId('streak-chip')).toHaveTextContent('3 days')
  })

  // The accessible name is the real number from the first frame. Somebody listening should
  // not have to wait out an animation to hear what their streak is.
  it('tells a screen reader the real number while the digits are still walking', () => {
    const { rerender } = render(<StreakChip streak={4} todayDone={false} />)
    rerender(<StreakChip streak={6} todayDone />)

    expect(screen.getByTestId('streak-chip')).toHaveAccessibleName(
      '6 days in a row, today included. Show your streak'
    )
  })

  // Henfry's pick, D: the soft green it always had, no border, a pill. The drawing is 36px
  // and the area that takes a press the 48px he asked for, so it is easy to press; the
  // button itself is the gear's 44px, so the header does not move. jsdom has no layout, so
  // the sizes are measured in e2e/header-steady.spec.ts; this keeps the classes honest.
  it('is the soft green pill with no border, pressable over 48px', () => {
    render(<StreakChip streak={9} todayDone />)
    const button = screen.getByRole('button')
    const pill = screen.getByTestId('streak-pill')

    expect(button.className).toContain('h-11')
    expect(button.className).toContain('before:-inset-y-0.5')
    expect(pill.className).toContain('bg-emerald-50')
    expect(pill.className).toContain('rounded-full')
    expect(pill.className).toContain('h-9')
    expect(pill.className).not.toMatch(/(^|\s)border(\s|-)/)
  })

  it('is a button that opens the streak, and says so', () => {
    const onOpen = vi.fn()
    render(<StreakChip streak={4} todayDone={false} onOpen={onOpen} />)
    const button = screen.getByRole('button', { name: /4 days in a row/ })

    expect(button).toHaveAttribute('aria-haspopup', 'dialog')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(button)
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('says when what it opens is open', () => {
    render(<StreakChip streak={4} todayDone={false} expanded />)

    expect(screen.getByRole('button')).toHaveAttribute('aria-expanded', 'true')
  })

  // The ring is for the keyboard only, so a tap does not leave one behind, and it is
  // emerald-700: the emerald-500 the rest of the app uses is 2.47:1 on white, and a focus
  // indicator needs 3.
  it('shows a focus ring for the keyboard only, in emerald-700', () => {
    render(<StreakChip streak={4} todayDone={false} />)
    const pill = screen.getByTestId('streak-pill')

    expect(pill.className).toContain('group-focus-visible:ring-emerald-700')
    expect(pill.className).not.toMatch(/(^|\s)ring-/)
    expect(screen.getByRole('button').className).toContain('focus:outline-none')
  })

  // Hollow while today is missing and filled once it is in: a difference of shape, not
  // only of colour.
  it('draws the flame hollow while today is missing and filled once it is in', () => {
    const { rerender } = render(<StreakChip streak={4} todayDone={false} />)
    expect(screen.getByTestId('streak-flame')).toHaveAttribute('data-lit', 'false')
    expect(screen.getByTestId('streak-flame').querySelector('path')).toHaveAttribute('fill', 'none')

    rerender(<StreakChip streak={4} todayDone />)
    expect(screen.getByTestId('streak-flame')).toHaveAttribute('data-lit', 'true')
    expect(screen.getByTestId('streak-flame').querySelector('path')).toHaveAttribute(
      'fill',
      'currentColor'
    )
  })

  // A digit at a time is a nice touch over a step or two and a hostage situation over a
  // hundred. Importing a backup takes the run from 0 to whatever it was, and at a tenth of
  // a second a digit, 128 days is twelve and a half seconds of a number ticking in the
  // header while somebody waits to find out what they have.
  it('jumps when the distance is more than a few days', () => {
    const { rerender } = render(<StreakChip streak={0} todayDone={false} />)
    rerender(<StreakChip streak={128} todayDone />)

    expect(screen.getByTestId('streak-chip')).toHaveTextContent('128 days')
  })

  // The same the other way: deleting an old log can break a run of 30 into 3, and counting
  // down 27 steps is almost three seconds of watching a number fall.
  it('jumps down too, rather than counting the loss out loud', () => {
    const { rerender } = render(<StreakChip streak={30} todayDone />)
    rerender(<StreakChip streak={3} todayDone />)

    expect(screen.getByTestId('streak-chip')).toHaveTextContent('3 days')
  })

  // The flame grows with the run, and says whether today is in at every size: filled once it
  // is, hollow in the same colour while it is not.
  it.each([
    [2, 'ember'],
    [3, 'flame'],
    [7, 'heart'],
    [14, 'big-heart'],
    [30, 'fire'],
    [60, 'two-flames'],
    [100, 'three-flames'],
    [180, 'bonfire'],
    [270, 'bonfire-embers'],
    [365, 'blue-bonfire'],
    [730, 'double-bonfire'],
    [5000, 'double-bonfire'],
  ])('draws the flame of %i days as %s, hollow or filled', (streak, level) => {
    const { rerender } = render(<StreakChip streak={streak} todayDone />)
    const flame = () => screen.getByTestId('streak-flame')
    expect(flame()).toHaveAttribute('data-level', level)
    expect(flame()).toHaveAttribute('data-lit', 'true')

    rerender(<StreakChip streak={streak} todayDone={false} />)
    expect(flame()).toHaveAttribute('data-level', level)
    expect(flame()).toHaveAttribute('data-lit', 'false')
    // Hollow: nothing outside the masks is filled, apart from the embers, which are too small
    // to be drawn as an outline.
    const drawn = [...flame().querySelectorAll('path')].filter(
      (path) => !path.closest('mask') && path.getAttribute('data-part') !== 'embers'
    )
    expect(drawn.length).toBeGreaterThan(0)
    drawn.forEach((path) => expect(path).toHaveAttribute('fill', 'none'))
  })

  // The flame follows the number on screen, not the one it is walking to, so the two change
  // together and never disagree during the walk.
  it.each([
    [5, 7, 'flame', 'heart'],
    [28, 30, 'big-heart', 'fire'],
    [98, 100, 'two-flames', 'three-flames'],
    [728, 730, 'blue-bonfire', 'double-bonfire'],
  ])('changes the flame in the same frame as the number, %i to %i', (from, to, was, is) => {
    const { rerender } = render(<StreakChip streak={from} todayDone />)
    rerender(<StreakChip streak={to} todayDone />)
    const flame = () => screen.getByTestId('streak-flame')

    act(() => void vi.advanceTimersByTime(100))
    expect(screen.getByTestId('streak-chip')).toHaveTextContent(`${to - 1} days`)
    expect(flame()).toHaveAttribute('data-level', was)
    act(() => void vi.advanceTimersByTime(100))
    expect(screen.getByTestId('streak-chip')).toHaveTextContent(`${to} days`)
    expect(flame()).toHaveAttribute('data-level', is)
  })

  // The embers belong to the bonfire: drawn inside the group that places and scales the one
  // in front, so they follow it if its size or its place ever changes.
  it.each([270, 365, 730])('draws the embers of %i days inside the bonfire in front', (streak) => {
    render(<StreakChip streak={streak} todayDone />)
    const embers = screen.getByTestId('streak-flame').querySelector('[data-part="embers"]')
    const front = [...screen.getByTestId('streak-flame').querySelectorAll(':scope > g')].at(-1)

    expect(embers).not.toBeNull()
    expect(embers!.parentElement).toHaveAttribute('transform', expect.stringContaining('scale('))
    expect(front!.contains(embers)).toBe(true)
  })

  // A broken run goes back to the first step, at once and without a word: the pill goes,
  // and comes back on the ember once there are two days again.
  it('goes back to the ember when the run breaks', () => {
    const { rerender } = render(<StreakChip streak={730} todayDone />)
    rerender(<StreakChip streak={1} todayDone />)
    expect(screen.queryByTestId('streak-chip')).not.toBeInTheDocument()

    rerender(<StreakChip streak={2} todayDone />)
    expect(screen.getByTestId('streak-chip')).toHaveTextContent(/^2 days$/)
    expect(screen.getByTestId('streak-flame')).toHaveAttribute('data-level', 'ember')
  })

  // The movement is JavaScript, so the CSS rule that turns animation off does not reach it
  // and it has to ask for itself.
  it('does not walk at all for somebody who asked for less movement', () => {
    wants(false)
    const { rerender } = render(<StreakChip streak={4} todayDone={false} />)
    rerender(<StreakChip streak={6} todayDone />)

    expect(screen.getByTestId('streak-chip')).toHaveTextContent('6 days')
  })
})
