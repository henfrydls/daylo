import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Settings } from './Settings'
import { useCalendarStore } from '../../store'

/**
 * What a version made new, marked where it is in Settings (the visual what's new): New beside
 * Week starts on, Show me opening on it, and About's row opening the sheet. As 1.6.6, the
 * version whose scene is the week on Monday.
 */
vi.mock('../../lib/whatsNew', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/whatsNew')>()),
  THIS_VERSION: '1.6.6',
  RELEASE_NOTE: 'You can now start the week on Monday.',
}))

const fresh = { version: '1.6.6', visits: 0, done: false, seen: [] as string[] }

function show(props: { isOpen?: boolean; at?: 'week-start'; onWhatsNew?: () => void } = {}) {
  const { isOpen = true, ...rest } = props
  const element = (open: boolean) => (
    <Settings
      isOpen={open}
      onClose={vi.fn()}
      onExport={vi.fn()}
      onImport={vi.fn()}
      onFeedback={vi.fn()}
      hasReminders={false}
      canCheckIn={false}
      version="1.6.6"
      updates={{ supported: false, status: { kind: 'idle' }, check: vi.fn(), install: vi.fn() }}
      {...rest}
    />
  )
  const view = render(element(isOpen))
  return { ...view, setOpen: (open: boolean) => view.rerender(element(open)) }
}

const group = () => screen.getByRole('group', { name: 'Week starts on' })
const mark = () => document.querySelector('[data-new-here="week-start"]')

/** An IntersectionObserver that says everything is on screen, as soon as it is watched. */
function everythingInSight() {
  class Sees {
    private readonly told: IntersectionObserverCallback
    constructor(told: IntersectionObserverCallback) {
      this.told = told
    }
    observe(element: Element) {
      this.told(
        [{ isIntersecting: true, target: element } as IntersectionObserverEntry],
        this as never
      )
    }
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return []
    }
  }
  vi.stubGlobal('IntersectionObserver', Sees)
}

beforeEach(() => {
  useCalendarStore.setState({
    activities: [],
    logs: [],
    weekStart: 'sunday',
    checkinEnabled: false,
    news: { ...fresh },
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('New beside what this version made new', () => {
  it('is beside Week starts on, as its description, and the name stays the same', () => {
    show()
    expect(mark()).toHaveTextContent('New')
    expect(group()).toHaveAccessibleName('Week starts on')
    expect(group()).toHaveAccessibleDescription('New')
  })

  it('is not there for a new installation, nor for news of another version', () => {
    useCalendarStore.setState({ news: null })
    const { unmount } = show()
    expect(mark()).toBeNull()
    unmount()
    useCalendarStore.setState({ news: { ...fresh, version: '1.6.5' } })
    show()
    expect(mark()).toBeNull()
  })

  it('is there with no habit at all, and whether or not the pill was pressed', () => {
    useCalendarStore.setState({ activities: [], news: { ...fresh, visits: 1, done: true } })
    show()
    expect(mark()).toHaveTextContent('New')
  })

  it('goes at once when either card is chosen, and does not come back', async () => {
    const { unmount } = show()
    await userEvent.click(screen.getByTestId('week-start-sunday'))
    expect(mark()).toBeNull()
    expect(useCalendarStore.getState().news).toMatchObject({ seen: ['week-start'] })
    unmount()
    show()
    expect(mark()).toBeNull()
  })

  it('goes once Settings closes after it was in sight for 1.5 s, not while it is looked at', () => {
    vi.useFakeTimers()
    everythingInSight()
    const { setOpen } = show()
    act(() => vi.advanceTimersByTime(1500))
    expect(mark()).not.toBeNull()
    expect(useCalendarStore.getState().news).toMatchObject({ seen: [] })

    setOpen(false)
    expect(useCalendarStore.getState().news).toMatchObject({ seen: ['week-start'] })
  })

  it('waits for the next time when it never came into sight', () => {
    const { setOpen } = show()
    setOpen(false)
    expect(useCalendarStore.getState().news).toMatchObject({ seen: [] })
  })
})

describe('opened from Show me', () => {
  it('puts the focus on the choice made, and the ring around the row', async () => {
    useCalendarStore.setState({ weekStart: 'monday', news: { ...fresh, seen: ['week-start'] } })
    show({ at: 'week-start' })
    await act(async () => {})
    expect(screen.getByTestId('week-start-monday')).toHaveFocus()
    expect(group().querySelector('.news-ring')).not.toBeNull()
  })
})

describe("About's What's new", () => {
  it('opens the sheet the pill opens', async () => {
    const onWhatsNew = vi.fn()
    show({ onWhatsNew })
    await userEvent.click(screen.getByTestId('settings-whats-new'))
    expect(onWhatsNew).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('settings-whats-new').tagName).toBe('BUTTON')
  })
})
