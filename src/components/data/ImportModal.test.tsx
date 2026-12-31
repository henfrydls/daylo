import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ImportModal } from './ImportModal'
import { useCalendarStore } from '../../store'
import { onAndroidApp } from '../../lib/reminders'

// Off the Android app unless a test says otherwise: the rest of this file is the desktop
// and the web.
vi.mock('../../lib/reminders', async (original) => ({
  ...(await original<typeof import('../../lib/reminders')>()),
  onAndroidApp: vi.fn(() => false),
}))

const NOW = '2026-09-14T12:00:00.000Z'

const backup = () =>
  new File(
    [
      JSON.stringify({
        version: '1.0',
        exportedAt: NOW,
        activities: [{ id: 'b1', name: 'Walk', color: '#3B82F6', createdAt: NOW, updatedAt: NOW }],
        logs: [
          { id: 'bl1', activityId: 'b1', date: '2026-09-10', completed: true, createdAt: NOW },
        ],
      }),
    ],
    'daylo-backup.json',
    { type: 'application/json' }
  )

/** What a device that has been here a while and said yes to the check-in looks like. */
const settled = {
  activities: [{ id: 'a1', name: 'Read', color: '#10B981', createdAt: NOW, updatedAt: NOW }],
  logs: [{ id: 'l1', activityId: 'a1', date: '2026-09-01', completed: true, createdAt: NOW }],
  firstOpenedAt: '2026-08-01',
  feedbackInviteSeen: true,
  checkinEnabled: true,
  checkinId: '4f9c2a7e1b60d3a8c5e2f1b74a9d0c6e',
  checkinLastAttempt: { date: '2026-09-14', at: NOW, ok: true },
}

const load = async (file: File) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [file] } })
  // The title says "Import Data" as well, so the button is found by its role.
  await waitFor(() => expect(screen.getByRole('button', { name: /Import Data/ })).toBeEnabled())
}

beforeEach(() => {
  useCalendarStore.setState(settled)
})

// A backup carries what somebody made and nothing about how long they have been here or
// what they agreed to. Restoring one onto a device must not answer questions that device
// was never asked, and must not hand it a random number that belongs to another install.
describe('what restoring a backup does not touch', () => {
  it('leaves the six preferences exactly as they were', async () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)
    await load(backup())

    await userEvent.click(screen.getByRole('button', { name: /Import Data/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Import' }))

    await waitFor(() => expect(useCalendarStore.getState().activities).toHaveLength(2))
    const state = useCalendarStore.getState()
    expect(state.firstOpenedAt).toBe('2026-08-01')
    expect(state.feedbackInviteSeen).toBe(true)
    expect(state.checkinEnabled).toBe(true)
    expect(state.checkinId).toBe('4f9c2a7e1b60d3a8c5e2f1b74a9d0c6e')
    expect(state.checkinLastAttempt).toEqual({ date: '2026-09-14', at: NOW, ok: true })
  })
})

/**
 * Restoring a backup without a mouse.
 *
 * The drop zone was a div with an onClick, carrying no role, no tabIndex and no key
 * handler, and the file input beside it was `hidden`, which is display:none: not focusable
 * and not in the accessibility tree at all. So somebody using a keyboard or a screen reader
 * opened Import and found nothing to activate. The only enabled control was Cancel. The
 * whole point of a backup is the day you need it, and on that day they could not reach it.
 *
 * The fix is the plain HTML one rather than a widget: the zone is a label, the input lives
 * inside it, and the input is visually hidden instead of removed. Tab reaches it, a screen
 * reader reads the zone's own words as its name, and Enter opens the picker because that is
 * what a focused file input does.
 */
describe('restoring a backup without a mouse', () => {
  const theInput = () => document.querySelector('input[type="file"]') as HTMLInputElement

  // Tabbed to rather than focused by hand: calling .focus() would pass on a control the
  // browser skips, which is precisely what display:none produced. Where it sits in the
  // order is not the point; that the order contains it at all is.
  it('puts the file control where a keyboard can reach it', async () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)

    let reached = false
    for (let press = 0; press < 10 && !reached; press++) {
      await userEvent.tab()
      reached = document.activeElement === theInput()
    }

    expect(reached).toBe(true)
  })

  // display:none is the thing that made it unreachable, and it is the thing a later tidy
  // would put back while meaning well.
  it('does not take the control out of the page to hide it', () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)

    expect(theInput()).not.toHaveClass('hidden')
  })

  it('gives it a name a screen reader can read out', () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)

    expect(theInput()).toHaveAccessibleName(/backup/i)
  })

  it('still restores the file once one is chosen', async () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)
    await load(backup())

    await userEvent.click(screen.getByRole('button', { name: /Import Data/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Import' }))

    await waitFor(() => expect(useCalendarStore.getState().activities).toHaveLength(2))
  })
})

/**
 * On a phone there is nothing to drop and nothing to click. "Drop your backup file here",
 * "or click to browse" and "Click to select a different file" asked for a mouse on a
 * screen that only has a finger. A device whose only pointer is a finger reads verbs that
 * fit it; a computer keeps the words it had.
 */
describe('the words on a phone', () => {
  const zone = () => document.querySelector('label') as HTMLLabelElement
  const touchOnly = (yes: boolean) =>
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: yes && query === '(hover: none) and (pointer: coarse)',
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList
    )

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('asks for the backup without dropping or clicking', () => {
    touchOnly(true)
    render(<ImportModal isOpen onClose={vi.fn()} />)

    expect(zone()).toHaveTextContent('Choose your backup file')
    expect(zone()).not.toHaveTextContent(/drop|click/i)
  })

  it('offers another file without clicking once one is in', async () => {
    touchOnly(true)
    render(<ImportModal isOpen onClose={vi.fn()} />)
    await load(backup())

    expect(zone()).toHaveTextContent('Choose a different file')
    expect(zone()).not.toHaveTextContent(/click/i)
  })

  // Empty, a computer keeps the words it had: a file can be dropped there and a mouse can
  // click. Once a file is in, it offers another in the same words as a phone.
  it('keeps the empty words a computer had, and offers another file as a phone does', async () => {
    touchOnly(false)
    render(<ImportModal isOpen onClose={vi.fn()} />)

    expect(zone()).toHaveTextContent('Drop your backup file here')
    expect(zone()).toHaveTextContent('or click to browse')
    expect(zone()).not.toHaveTextContent('Choose your backup file')

    await load(backup())
    expect(zone()).toHaveTextContent('Choose a different file')
    expect(zone()).not.toHaveTextContent(/click/i)
  })
})

// "1 activities, 1 logs" in the very question that asks whether to overwrite everything.
describe('the counts it speaks of', () => {
  it('says one activity and one entry in what it found', async () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)
    await load(backup())

    expect(screen.getByText(/^1 activity$/)).toBeInTheDocument()
    expect(screen.getByText(/^1 entry$/)).toBeInTheDocument()
  })

  it('says one of each when asking to merge', async () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)
    await load(backup())
    await userEvent.click(screen.getByRole('button', { name: /Import Data/ }))

    expect(
      await screen.findByText('1 activity and 1 entry will be added to what is here.')
    ).toBeInTheDocument()
  })

  it('says one of each, on both sides, when asking to replace', async () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)
    await load(backup())
    await userEvent.click(screen.getByRole('radio', { name: /Replace all/ }))
    await userEvent.click(screen.getByRole('button', { name: /Import Data/ }))

    expect(
      await screen.findByText(
        'The 1 activity and 1 entry here will be replaced by the 1 activity and 1 entry in this file.'
      )
    ).toBeInTheDocument()
  })

  it('still says activities and entries when there are more', async () => {
    useCalendarStore.setState({
      ...settled,
      activities: [...settled.activities, { ...settled.activities[0], id: 'a2', name: 'Run' }],
      logs: [...settled.logs, { ...settled.logs[0], id: 'l2', date: '2026-09-02' }],
    })
    render(<ImportModal isOpen onClose={vi.fn()} />)
    await load(backup())
    await userEvent.click(screen.getByRole('radio', { name: /Replace all/ }))
    await userEvent.click(screen.getByRole('button', { name: /Import Data/ }))

    expect(await screen.findByText(/^The 2 activities and 2 entries here/)).toBeInTheDocument()
  })
})

// Confirming closes the confirmation and the Import dialog in the same commit. The
// confirmation is drawn through a portal and is the dialog's sibling, so the dialog let go
// first, saw the focus outside itself and kept it, and the confirmation then sent it to the
// Import Data button of the dialog that had just closed.
describe('the focus after confirming an import', () => {
  it('goes back to what opened Import', async () => {
    function Page() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button data-testid="opener" onClick={() => setOpen(true)}>
            Import…
          </button>
          <ImportModal isOpen={open} onClose={() => setOpen(false)} />
        </>
      )
    }
    render(<Page />)
    const opener = screen.getByTestId('opener')
    opener.focus()
    fireEvent.click(opener)
    await load(backup())
    const importData = screen.getByRole('button', { name: /Import Data/ })
    importData.focus()
    fireEvent.click(importData)
    const yes = await screen.findByRole('button', { name: 'Import' })
    yes.focus()

    fireEvent.click(yes)

    await waitFor(() => expect(useCalendarStore.getState().activities).toHaveLength(2))
    await waitFor(() => expect(opener).toHaveFocus())
  })
})

/**
 * Closed from outside: a tap on the reminder closes Import by its prop, without Cancel
 * (#277). That close has to be as complete as Cancel's, or what was half done stays alive
 * behind today's sheet and comes back the next time Import opens.
 */
describe('closed from outside, by its prop', () => {
  function Host() {
    const [open, setOpen] = useState(true)
    return (
      <>
        <button onClick={() => setOpen((o) => !o)}>toggle from outside</button>
        <ImportModal isOpen={open} onClose={() => setOpen(false)} />
      </>
    )
  }
  const fromOutside = () =>
    fireEvent.click(screen.getByRole('button', { name: 'toggle from outside' }))
  const pastTheLeaving = () => new Promise((resolve) => setTimeout(resolve, 500))

  it('takes the replace confirmation with it, and it does not come back', async () => {
    render(<Host />)
    await load(backup())
    await userEvent.click(screen.getByRole('radio', { name: /Replace all/ }))
    await userEvent.click(screen.getByRole('button', { name: /Import Data/ }))
    expect(await screen.findByText('Replace everything?')).toBeInTheDocument()

    fromOutside()
    await waitFor(() => expect(screen.queryByText('Replace everything?')).not.toBeInTheDocument())
    await pastTheLeaving()

    expect(screen.queryByRole('button', { name: 'Replace all' })).not.toBeInTheDocument()
    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['a1'])
  })

  it('forgets a file that was loaded', async () => {
    render(<Host />)
    await load(backup())
    expect(screen.getByText(/^1 activity$/)).toBeInTheDocument()

    fromOutside()
    await pastTheLeaving()
    fromOutside()

    expect(await screen.findByText(/Drop your backup file here/)).toBeInTheDocument()
    expect(screen.queryByText(/^1 activity$/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Import Data/ })).toBeDisabled()
  })

  it('opens again empty, on merge, with nothing waiting to be confirmed', async () => {
    render(<Host />)
    await load(backup())
    await userEvent.click(screen.getByRole('radio', { name: /Replace all/ }))
    await userEvent.click(screen.getByRole('button', { name: /Import Data/ }))
    await screen.findByText('Replace everything?')

    fromOutside()
    await pastTheLeaving()
    fromOutside()
    await pastTheLeaving()

    expect(screen.queryByText('Replace everything?')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Import Data/ })).toBeDisabled()
    expect((document.querySelector('input[type="file"]') as HTMLInputElement).value).toBe('')

    // A new file starts on merge, as on a first open, not on the replace left from before.
    await load(backup())
    expect(screen.getByRole('radio', { name: /Merge with existing/ })).toBeChecked()
  })
})

/**
 * Import did not take the focus as it opened (#246): it stayed on what opened it, Settings'
 * row or the line under the empty month, and Tab went on behind the dialog. Somebody on a
 * keyboard or a screen reader opened Import and was not in it.
 */
describe('the focus as Import opens', () => {
  it('goes into the dialog', async () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const { rerender } = render(<ImportModal isOpen={false} onClose={vi.fn()} />)

    rerender(<ImportModal isOpen onClose={vi.fn()} />)

    // To the dialog itself, which says "Import Data", rather than somewhere inside it.
    // It used to accept any control inside, which was the close button.
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Import Data' })).toHaveFocus())
    opener.remove()
  })

  // On the close button an Enter pressed a moment after the one that opened Import, a key
  // held a little long, closed it again. On the dialog it does nothing, and does not open
  // the file picker either.
  it('does nothing with an Enter pressed right after it opens', async () => {
    const onClose = vi.fn()
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const { rerender } = render(<ImportModal isOpen={false} onClose={onClose} />)
    rerender(<ImportModal isOpen onClose={onClose} />)
    await waitFor(() =>
      expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
    )
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const picker = vi.spyOn(input, 'click')

    await userEvent.keyboard('{Enter}')

    expect(onClose).not.toHaveBeenCalled()
    expect(picker).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    opener.remove()
  })
})

// As in Export: the platform's radio took the colour of the desktop theme. See .app-radio.
describe('the import mode choice', () => {
  it('draws both radios as the app does', async () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)
    await load(backup())

    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(2)
    for (const radio of radios) expect(radio).toHaveClass('app-radio')
  })
})

/**
 * What the system's file picker is asked for (#205, #357). Older Android does not know
 * ".json": on Android 9 the picker turned it into an empty list of types and the app
 * closed. In the Android app the types a backup is given on those phones go with it, so
 * the picker has one it knows. What is actually let in is still decided by the name, once
 * a file is chosen (importProblemBefore): a text file not named .json is refused as before.
 *
 * Only there: on Windows, macOS and Linux the types become the dialog's filter, and text
 * and any file would offer far more than backups.
 */
describe('what the file picker is asked for', () => {
  const accepted = () =>
    (document.querySelector('input[type="file"]') as HTMLInputElement).accept
      .split(',')
      .map((type) => type.trim())

  afterEach(() => {
    vi.mocked(onAndroidApp).mockReturnValue(false)
  })

  it('in the Android app, names the types a backup is given on older Android, and .json', () => {
    vi.mocked(onAndroidApp).mockReturnValue(true)
    render(<ImportModal isOpen onClose={vi.fn()} />)

    expect(accepted()).toEqual([
      '.json',
      'application/json',
      'text/plain',
      'application/octet-stream',
    ])
  })

  it('on the desktop and the web, asks for .json alone, as before', () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)

    expect(accepted()).toEqual(['.json'])
  })
})

/**
 * A backup dropped from a Linux desktop. WebKitGTK hands the page such a file with no
 * file in it, only its address (WebKit bugs 323277 and 320301), so the zone cannot read
 * it; a file input still takes it by the engine's own default. The input covers the zone,
 * unseen, and the zone leaves it that default for a file. Windows and the Mac carry the
 * file and keep the zone's own reading. jsdom has no DragEvent: plain cancelable events
 * with a dataTransfer.
 */
describe('a backup dropped on the zone', () => {
  const theInput = () => document.querySelector('input[type="file"]') as HTMLInputElement
  const zone = () => theInput().closest('label') as HTMLLabelElement
  const BACKUP = 'file:///home/someone/daylo-backup.json'

  const drag = (
    type: 'dragover' | 'drop',
    { types, files = [], uris = '' }: { types: string[]; files?: File[]; uris?: string }
  ) => {
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', {
      value: {
        dropEffect: 'copy',
        types,
        files,
        getData: (format: string) => (format === 'text/uri-list' ? uris : ''),
      },
    })
    theInput().dispatchEvent(event)
    return event
  }

  let reads: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    reads = vi.spyOn(FileReader.prototype, 'readAsText')
  })
  afterEach(() => reads.mockRestore())

  it('covers the whole zone with the file input, unseen and with no tooltip', () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)
    expect(theInput()).toHaveClass('absolute', '-inset-0.5', 'opacity-0')
    expect(theInput()).toHaveAttribute('title', '')
    expect(theInput()).toHaveAttribute('data-backup-drop')
    expect(theInput().parentElement).toBe(zone())
  })

  it('from Windows or the Mac, carrying the file, is read by the zone once', async () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)
    const types = ['Files']
    expect(drag('dragover', { types }).defaultPrevented).toBe(true)
    const drop = drag('drop', { types, files: [backup()] })
    expect(drop.defaultPrevented).toBe(true)
    expect(await screen.findByText('File validated')).toBeInTheDocument()
    expect(reads).toHaveBeenCalledTimes(1)
  })

  it('from a Linux desktop, is left to the input, which reads it once', async () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)
    const types = ['text/uri-list', 'text/html']

    const over = drag('dragover', { types })
    expect(over.defaultPrevented).toBe(false)
    // Lit while it is over the zone, as it is with the file in hand.
    await waitFor(() => expect(zone()).toHaveClass('border-emerald-500'))

    // Its address unreadable too, as WebKitGTK gives it.
    const drop = drag('drop', { types })
    expect(drop.defaultPrevented).toBe(false)
    await waitFor(() => expect(zone()).not.toHaveClass('border-emerald-500'))
    expect(reads).not.toHaveBeenCalled()

    // What the engine does next with the input's default.
    fireEvent.change(theInput(), { target: { files: [backup()] } })
    expect(await screen.findByText('File validated')).toBeInTheDocument()
    expect(reads).toHaveBeenCalledTimes(1)
  })

  it('a link let go there is kept from opening, and read as nothing', () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)
    const types = ['text/plain', 'text/html', 'text/uri-list']
    expect(drag('dragover', { types }).defaultPrevented).toBe(true)
    expect(drag('drop', { types }).defaultPrevented).toBe(true)
    expect(reads).not.toHaveBeenCalled()
  })

  it('the same file twice is read twice', async () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)
    fireEvent.change(theInput(), { target: { files: [backup()] } })
    await screen.findByText('File validated')
    // Emptied once read: an engine sends no change for a file the input already holds.
    // jsdom keeps no value for a file input, so this one reads clear either way; what
    // keeps it honest is the e2e in a real engine.
    fireEvent.change(theInput(), { target: { files: [backup()] } })
    await waitFor(() => expect(reads).toHaveBeenCalledTimes(2))
  })

  it('still says something that is not JSON cannot be imported', async () => {
    render(<ImportModal isOpen onClose={vi.fn()} />)
    fireEvent.change(theInput(), {
      target: { files: [new File(['a,b'], 'daylo.csv', { type: 'text/csv' })] },
    })
    expect(await screen.findByText(/A CSV export cannot be imported/)).toBeInTheDocument()
    expect(screen.queryByText('File validated')).not.toBeInTheDocument()
  })
})
