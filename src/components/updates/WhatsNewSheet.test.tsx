import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WhatsNewSheet } from './WhatsNewSheet'
import { changesUrlFor } from '../../lib/whatsNew'
import type { Local, Scene } from '../../whatsNew/types'
import type { News } from '../../whatsNew/registry'

/**
 * The sheet that opens from the pill. With something drawn for its version it draws it,
 * and offers to show where it is; with nothing drawn it is the sheet it always was: the
 * one sentence, All changes and Got it.
 */

// Outside the app unless a test says otherwise, and the opener only recorded.
let inTauri = false
vi.mock('@tauri-apps/api/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tauri-apps/api/core')>()),
  isTauri: () => inTauri,
}))
const openLink = vi.fn<(url: string) => Promise<'opened'>>(async () => 'opened')
vi.mock('../../lib/openLink', () => ({ openLink: (url: string) => openLink(url) }))

// The repository's own files, unless a test puts others in their place.
let replaced: ((version: string, local: Local) => News) | null = null
vi.mock('../../whatsNew/registry', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../whatsNew/registry')>()
  return {
    ...actual,
    newsFor: (version: string, local: Local) =>
      replaced ? replaced(version, local) : actual.newsFor(version, local),
  }
})

const local: Local = {
  platform: 'web',
  wide: false,
  weekStart: 'sunday',
  doneColor: 'green',
  activities: [],
  logs: [],
  today: '2026-12-29',
}

const onClose = vi.fn()
const onShowMe = vi.fn()

interface Recorded {
  finish: () => void
}
let recorded: Recorded[] = []
const original = Element.prototype.animate
let reduce = false
const originalMatchMedia = window.matchMedia

beforeEach(() => {
  onClose.mockReset()
  onShowMe.mockReset()
  replaced = null
  reduce = false
  inTauri = false
  openLink.mockClear()
  recorded = []
  Element.prototype.animate = function () {
    let finish = () => {}
    const finished = new Promise<Animation>((resolve) => {
      finish = () => resolve(animation)
    })
    const animation = { finished, cancel: () => {} } as unknown as Animation
    recorded.push({ finish })
    return animation
  }
  window.matchMedia = (query: string) =>
    ({
      matches: reduce && query.includes('prefers-reduced-motion: reduce'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList
})

afterEach(() => {
  Element.prototype.animate = original
  window.matchMedia = originalMatchMedia
})

const show = (version: string, isOpen = true) => (
  <WhatsNewSheet
    isOpen={isOpen}
    version={version}
    note="The one sentence of this version."
    local={local}
    onClose={onClose}
    onShowMe={onShowMe}
  />
)

const finishDrawing = async () => {
  await act(async () => {
    recorded.forEach((one) => one.finish())
    await Promise.resolve()
  })
}

describe('a version with nothing drawn', () => {
  it('is the sheet as it always was', () => {
    render(show('1.6.5'))
    const sheet = screen.getByTestId('whats-new-sheet')
    expect(sheet).toHaveTextContent("What's new in 1.6.5")
    expect(screen.getByTestId('whats-new-note')).toHaveTextContent(
      'The one sentence of this version.'
    )
    expect(screen.getByTestId('whats-new-sheet-all')).toHaveTextContent('All changes')
    expect(screen.getByTestId('whats-new-sheet-close')).toHaveTextContent('Got it')
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Show me' })).toBeNull()
  })

  it('is also that sheet when nothing drawn applies to this device', () => {
    replaced = () => ({ scenes: [], also: 'Also: a line that goes with drawings.' })
    render(show('1.6.6'))
    expect(screen.getByTestId('whats-new-note')).toBeInTheDocument()
    expect(screen.queryByText('Also: a line that goes with drawings.')).toBeNull()
  })
})

describe('a version with something drawn', () => {
  it('draws it where the sentence was, with its title and the line for the rest', () => {
    render(show('1.6.6'))
    expect(screen.queryByTestId('whats-new-note')).toBeNull()
    expect(screen.queryByText('The one sentence of this version.')).toBeNull()

    const image = screen.getByRole('img', {
      name: 'A calendar where each week starts on Sunday. Monday is picked in Settings, and Sunday moves to the end of the week.',
    })
    const title = screen.getByRole('heading', { name: 'Start your week on Monday' })
    // The drawing comes first, then its title.
    expect(image.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(
      screen.getByText(
        /Also: importing a backup no longer duplicates activities you already have\./
      )
    ).toBeInTheDocument()
  })

  it('keeps All changes, as a link inside the line, to the whole list', () => {
    render(show('1.6.6'))
    const all = screen.getByTestId('whats-new-sheet-all')
    expect(all).toHaveRole('link')
    expect(all).toHaveAccessibleName('All changes')
    expect(all).toHaveAttribute('href', changesUrlFor('1.6.6'))
    expect(screen.getByText(/^Also:/)).toContainElement(all)
  })

  it('answers Got it and Show me', () => {
    render(show('1.6.6'))
    expect(screen.getByTestId('whats-new-sheet-close')).toHaveTextContent('Got it')
    expect(screen.getByRole('button', { name: 'Show me' })).toBeInTheDocument()
  })

  it('closes on Got it without going anywhere', async () => {
    render(show('1.6.6'))
    await userEvent.click(screen.getByTestId('whats-new-sheet-close'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onShowMe).not.toHaveBeenCalled()
  })

  it('closes on Show me and takes the person to where the new thing is', async () => {
    render(show('1.6.6'))
    await userEvent.click(screen.getByRole('button', { name: 'Show me' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onShowMe).toHaveBeenCalledWith('week-start')
    expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(onShowMe.mock.invocationCallOrder[0])
  })

  it('offers Play again only once the drawing has ended, and plays it again', async () => {
    render(show('1.6.6'))
    expect(recorded.length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Play again' })).toBeNull()

    await finishDrawing()
    const again = screen.getByRole('button', { name: 'Play again' })
    // An icon, with no words of its own.
    expect(again).toHaveTextContent('')

    const before = recorded.length
    await userEvent.click(again)
    expect(recorded.length).toBe(before * 2)
    // It stays where it is, so the focus is not lost from under a key.
    expect(screen.getByRole('button', { name: 'Play again' })).toBe(again)
  })

  it('plays once on its own and does not start again', async () => {
    render(show('1.6.6'))
    const once = recorded.length
    await finishDrawing()
    expect(recorded.length).toBe(once)
  })

  it('plays again each time it is opened', async () => {
    const { rerender } = render(show('1.6.6'))
    await finishDrawing()
    rerender(show('1.6.6', false))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400))
    })
    const count = recorded.length
    rerender(show('1.6.6', true))
    expect(recorded.length).toBeGreaterThan(count)
    expect(screen.queryByRole('button', { name: 'Play again' })).toBeNull()
  })
})

describe('with less movement asked for', () => {
  it('shows Before and Now, still, and no Play again', async () => {
    reduce = true
    render(show('1.6.6'))
    expect(recorded).toHaveLength(0)
    expect(screen.getByRole('img')).toHaveTextContent(/Before.*Now/)
    await finishDrawing()
    expect(screen.queryByRole('button', { name: 'Play again' })).toBeNull()
  })
})

describe('more than one thing drawn', () => {
  const scene = (title: string): Scene => ({
    id: 'week-start',
    target: 'week-start',
    title,
    alt: `${title}, drawn.`,
    applies: () => true,
    duration: 1000,
    gestures: [
      [
        {
          part: 'thing',
          prop: 'opacity',
          keys: [
            { at: 0, value: '0' },
            { at: 1000, value: '1' },
          ],
        },
      ],
    ],
    draw: () => <span data-part="thing" />,
  })

  beforeEach(() => {
    replaced = () => ({ scenes: [scene('First'), scene('Second')], also: null })
  })

  it('shows one at a time, with Next and Back between them', async () => {
    render(show('2.0.0'))
    expect(screen.getByRole('heading', { name: 'First' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()

    const played = recorded.length
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('heading', { name: 'Second' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Second, drawn.' })).toBeInTheDocument()
    expect(screen.getByText('2 of 2')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    // The second one plays when it is shown.
    expect(recorded.length).toBeGreaterThan(played)

    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('heading', { name: 'First' })).toBeInTheDocument()
  })

  it('has its All changes link even without a line of its own', () => {
    render(show('2.0.0'))
    expect(screen.getByTestId('whats-new-sheet-all')).toHaveAttribute(
      'href',
      changesUrlFor('2.0.0')
    )
  })
})

/**
 * All changes opens the whole list wherever the sheet runs. It used to be a button calling
 * openLink, which in a browser does nothing and leaves the work to an anchor: on the web
 * build the button did nothing at all.
 */
describe('All changes', () => {
  const click = (element: HTMLElement) => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    element.dispatchEvent(event)
    return event
  }

  it.each([
    ['with nothing drawn', '1.6.5'],
    ['with something drawn', '1.6.6'],
  ])('is a link to the list in a new tab, %s', (_name, version) => {
    render(show(version))
    const all = screen.getByTestId('whats-new-sheet-all')
    expect(all).toHaveRole('link')
    expect(all).toHaveAttribute('href', changesUrlFor(version))
    expect(all).toHaveAttribute('target', '_blank')
    expect(all).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it.each([
    ['with nothing drawn', '1.6.5'],
    ['with something drawn', '1.6.6'],
  ])('in a browser is left to the link, %s', (_name, version) => {
    render(show(version))
    const event = click(screen.getByTestId('whats-new-sheet-all'))
    expect(event.defaultPrevented).toBe(false)
    expect(openLink).not.toHaveBeenCalled()
  })

  // Inside the app an anchor would take the webview itself away from Daylo.
  it.each([
    ['with nothing drawn', '1.6.5'],
    ['with something drawn', '1.6.6'],
  ])('in the app is handed to the system, %s', (_name, version) => {
    inTauri = true
    render(show(version))
    const event = click(screen.getByTestId('whats-new-sheet-all'))
    expect(event.defaultPrevented).toBe(true)
    expect(openLink).toHaveBeenCalledWith(changesUrlFor(version))
  })
})
