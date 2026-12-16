import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CouldNotOpen } from './CouldNotOpen'
import source from './CouldNotOpen.tsx?raw'
import boundarySource from '../ui/ErrorBoundary.tsx?raw'
import sharedSource from '../../lib/rescueCopy.ts?raw'
import { useRescueStore } from '../../store/rescue'
import { STORAGE_KEY } from '../../store'

const reopen = vi.hoisted(() => vi.fn())
vi.mock('../../lib/reopen', () => ({ reopen }))

const disableReminder = vi.hoisted(() => vi.fn())
vi.mock('../../lib/reminders', () => ({ disableReminder }))

const openMailto = vi.hoisted(() => vi.fn())
vi.mock('../../lib/feedbackInvite', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/feedbackInvite')>()),
  openMailto,
}))

const saveTextFile = vi.hoisted(() => vi.fn())
vi.mock('../../lib/fileSave', () => ({
  saveTextFile,
  formatSavedMessage: (path: string) => `Saved to ${path}`,
}))

const STORED = '{"state":{"activities":[{"id":"a","name":"Run"}],"logs":[truncated'

beforeEach(() => {
  saveTextFile.mockReset().mockResolvedValue({ saved: true, viaDialog: false })
  reopen.mockReset()
  disableReminder.mockReset().mockResolvedValue(undefined)
  openMailto.mockReset().mockResolvedValue('opened')
  useRescueStore.setState({ failure: null, copied: null, startingAgain: false })
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

/**
 * The screen somebody sees when Daylo cannot open what it saved.
 *
 * Everything here has to work while the calendar store is the thing that failed, so this
 * component reads nothing from it. The bytes it offers come off the disk, through the
 * rescue store, exactly as they were found.
 */
describe('when the data will not open', () => {
  it('says what happened without blaming the person', () => {
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED } })
    render(<CouldNotOpen />)

    expect(screen.getByTestId('could-not-open')).toBeInTheDocument()
    expect(screen.getByText(/could not open/i)).toBeInTheDocument()
    // The one fact that matters to somebody reading this: it is not gone.
    expect(screen.getByText(/still on this device, unchanged/i)).toBeInTheDocument()
  })

  /**
   * The point of the whole screen.
   *
   * Before this, a device whose stored data would not parse showed the loading skeleton
   * for ever: no menu, so no Settings, so no Export. The data was on the disk and there
   * was no way to reach it. What goes out here is the raw text, never anything parsed,
   * because parsing it is the thing that did not work.
   */
  it('hands back exactly the bytes that are on the disk', async () => {
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED } })
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))

    // Awaited because the saving half is loaded on demand now, so the call lands a tick
    // after the press rather than inside it.
    await waitFor(() => expect(saveTextFile).toHaveBeenCalledOnce())
    expect(saveTextFile.mock.calls[0][0]).toBe(STORED)
  })

  it('names the file so it is recognisable a week later', async () => {
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED } })
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))

    await waitFor(() => expect(saveTextFile).toHaveBeenCalledOnce())
    expect(saveTextFile.mock.calls[0][1]).toMatch(/^daylo-unopened-\d{4}-\d{2}-\d{2}\.json$/)
  })

  /**
   * Only as much as Daylo knows. A browser download is the browser's: Daylo asked, and does
   * not learn whether a file arrived. The save window of the app says where it put it.
   */
  it('says the browser was asked, when the copy went to the browser', async () => {
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED } })
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))

    expect(await screen.findByTestId('could-not-open-saved')).toHaveTextContent(
      /^Your browser was asked to save a copy as daylo-unopened-\d{4}-\d{2}-\d{2}\.json\.$/
    )
  })

  it('says where the copy is, when the save window says so', async () => {
    saveTextFile.mockResolvedValue({ saved: true, viaDialog: true, path: '/home/someone/x.json' })
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED } })
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))

    expect(await screen.findByTestId('could-not-open-saved')).toHaveTextContent(
      'Saved to /home/someone/x.json'
    )
  })

  it('says a copy was saved, when the save window saved it and did not say where', async () => {
    saveTextFile.mockResolvedValue({ saved: true, viaDialog: true })
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED } })
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))

    expect(await screen.findByTestId('could-not-open-saved')).toHaveTextContent(
      /^A copy was saved as daylo-unopened-\d{4}-\d{2}-\d{2}\.json\.$/
    )
  })

  // The same link as everywhere else that asks somebody to write.
  it('makes the address next to the copy a mailto link', () => {
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED } })
    render(<CouldNotOpen />)

    expect(screen.getByRole('link', { name: 'daylo@henfrydls.com' })).toHaveAttribute(
      'href',
      'mailto:daylo@henfrydls.com'
    )
  })

  // Nothing may throw on this screen. It is the last one left.
  it('says so when the copy could not be made, instead of breaking', async () => {
    saveTextFile.mockRejectedValue(new Error('Could not open the save window.'))
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED } })
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))

    expect(await screen.findByTestId('could-not-open-failed')).toBeInTheDocument()
  })

  /**
   * The other failure, which is not a damaged file and must not be described as one.
   * Storage blocked by the browser means there is nothing to hand back and nothing wrong.
   */
  it('offers no copy when there is nothing on the disk to copy', () => {
    useRescueStore.setState({ failure: { reason: 'unreachable', raw: null } })
    render(<CouldNotOpen />)

    expect(screen.queryByTestId('could-not-open-save')).not.toBeInTheDocument()
    expect(screen.getByText(/cannot reach its storage/i)).toBeInTheDocument()
  })

  /**
   * The address is only worth having where there is something to attach to it.
   *
   * It used to sit at the foot of the screen, under both failures, and under the one where
   * storage cannot be reached there is no copy to send and nothing wrong with the file: it
   * was asking somebody to write to us about a problem they do not have, and to send a
   * thing that does not exist. It belongs with the copy, so it lives on that branch.
   */
  /**
   * The address goes where there is something to write about: with the copy, and in the
   * installed app, where storage that cannot be reached is a problem nobody can fix by
   * changing a setting (#220; until then it was kept out of every "unreachable" case). In
   * a browser that case is a setting the person can change, and the screen says which.
   */
  it('gives the address with the copy and in the installed app, not for a browser setting', () => {
    useRescueStore.setState({ failure: { reason: 'unreachable', raw: null } })
    const { unmount } = render(<CouldNotOpen />)
    expect(screen.queryByText(/daylo@henfrydls\.com/)).not.toBeInTheDocument()
    unmount()

    vi.stubGlobal('isTauri', true)
    const installed = render(<CouldNotOpen />)
    expect(screen.getByRole('link', { name: 'daylo@henfrydls.com' })).toBeInTheDocument()
    installed.unmount()
    vi.unstubAllGlobals()

    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED } })
    render(<CouldNotOpen />)
    expect(screen.getByText(/daylo@henfrydls\.com/)).toBeInTheDocument()
  })

  it('draws nothing at all when nothing went wrong', () => {
    render(<CouldNotOpen />)

    expect(screen.queryByTestId('could-not-open')).not.toBeInTheDocument()
  })
})

/**
 * The way forward, and the only place in Daylo that deletes on purpose.
 *
 * Before, the screen had a copy and an address and nothing else: on every launch until
 * somebody answered, the same screen, and no way to keep using Daylo meanwhile. Starting
 * again empty is that way, and it is only safe once the bytes are somewhere else, so it does
 * not exist until the copy has been saved.
 */
describe('starting again with an empty Daylo', () => {
  const START_AGAIN = 'Start again with an empty Daylo'
  const STAYS =
    'The copy you saved stays where you put it. You can import it later if it can be repaired.'
  const HAVE_IT = 'I have the saved file'

  const stranded = () => {
    localStorage.setItem(STORAGE_KEY, STORED)
    useRescueStore.setState({ failure: { reason: 'unreadable', raw: STORED } })
  }

  /** The save window of the installed app answered with where the file went. */
  const throughTheDialog = () =>
    saveTextFile.mockResolvedValue({
      saved: true,
      viaDialog: true,
      path: '/home/someone/daylo-unopened.json',
    })

  it('is not offered before the copy is saved', () => {
    stranded()
    render(<CouldNotOpen />)

    expect(screen.queryByTestId('could-not-open-start-again')).not.toBeInTheDocument()
    expect(screen.queryByText(START_AGAIN)).not.toBeInTheDocument()
    expect(screen.queryByText(STAYS)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(HAVE_IT)).not.toBeInTheDocument()
  })

  it('is offered once the save window says where the copy went', async () => {
    throughTheDialog()
    stranded()
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))

    expect(await screen.findByTestId('could-not-open-start-again')).toHaveTextContent(START_AGAIN)
    expect(screen.getByText(STAYS)).toBeInTheDocument()
    // Nothing to confirm: the app wrote the file itself and knows where.
    expect(screen.queryByLabelText(HAVE_IT)).not.toBeInTheDocument()
  })

  /**
   * A browser download, and Android without a save window, answer "saved" the moment the
   * download starts, whether or not a file ever arrives: the save prompt can be cancelled
   * and the download can fail, and nothing comes back to say so. Deleting on the strength
   * of that could delete the only copy, so the person says they have the file first.
   */
  it('is not offered after a download until the person says they have the file', async () => {
    stranded()
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))

    const haveIt = await screen.findByLabelText(HAVE_IT)
    expect(haveIt).not.toBeChecked()
    expect(screen.queryByTestId('could-not-open-start-again')).not.toBeInTheDocument()
    expect(screen.queryByText(STAYS)).not.toBeInTheDocument()

    await userEvent.click(haveIt)

    expect(await screen.findByTestId('could-not-open-start-again')).toHaveTextContent(START_AGAIN)
    expect(screen.getByText(STAYS)).toBeInTheDocument()

    // And taken back, it goes again.
    await userEvent.click(haveIt)
    expect(screen.queryByTestId('could-not-open-start-again')).not.toBeInTheDocument()
  })

  // A dialog that says it saved and does not say where is a download for this purpose.
  it('asks the same when the save window does not say where the copy went', async () => {
    saveTextFile.mockResolvedValue({ saved: true, viaDialog: true })
    stranded()
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))

    expect(await screen.findByLabelText(HAVE_IT)).toBeInTheDocument()
    expect(screen.queryByTestId('could-not-open-start-again')).not.toBeInTheDocument()
  })

  // Closing the save window is not a copy.
  it('is not offered when the save window was closed', async () => {
    saveTextFile.mockResolvedValue({ saved: false, viaDialog: true })
    stranded()
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))

    await waitFor(() => expect(saveTextFile).toHaveBeenCalledOnce())
    expect(screen.queryByTestId('could-not-open-start-again')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(HAVE_IT)).not.toBeInTheDocument()
  })

  it('is not offered when the copy could not be made', async () => {
    saveTextFile.mockRejectedValue(new Error('Could not open the save window.'))
    stranded()
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))

    expect(await screen.findByTestId('could-not-open-failed')).toBeInTheDocument()
    expect(screen.queryByTestId('could-not-open-start-again')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(HAVE_IT)).not.toBeInTheDocument()
  })

  /**
   * Only the one key. Everything else Daylo or anybody keeps on this origin is not what
   * failed and is not this button's to take.
   */
  it('replaces only the stored data, then opens Daylo again', async () => {
    throughTheDialog()
    stranded()
    localStorage.setItem('something-else', 'kept')
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))
    await userEvent.click(await screen.findByTestId('could-not-open-start-again'))

    const left = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    expect(left.state.activities).toBeUndefined()
    expect(left.state.checkinEnabled).toBe(false)
    expect(localStorage.getItem('something-else')).toBe('kept')
    expect(reopen).toHaveBeenCalledOnce()
  })

  it('works the same after a download the person confirmed', async () => {
    stranded()
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))
    await userEvent.click(await screen.findByLabelText(HAVE_IT))
    await userEvent.click(await screen.findByTestId('could-not-open-start-again'))

    expect(localStorage.getItem(STORAGE_KEY)).not.toBe(STORED)
    expect(reopen).toHaveBeenCalledOnce()
  })

  /**
   * A second press while the first is still finishing (cancelling the old reminder waits
   * its turn on Android). The first has already written; the screen must not then say
   * nothing was done.
   */
  it('takes two presses in a row as one, and says nothing went wrong', async () => {
    throughTheDialog()
    stranded()
    let cancelled = () => {}
    disableReminder.mockImplementation(() => new Promise<void>((done) => (cancelled = done)))
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))
    const button = await screen.findByTestId('could-not-open-start-again')
    const writes = vi.spyOn(Storage.prototype, 'setItem')
    fireEvent.click(button)
    fireEvent.click(button)

    expect(button).toBeDisabled()
    cancelled()
    await waitFor(() => expect(reopen).toHaveBeenCalledOnce())
    expect(screen.queryByTestId('could-not-open-failed')).not.toBeInTheDocument()
    expect(writes.mock.calls.filter(([key]) => key === STORAGE_KEY)).toHaveLength(1)
    // Still pressed, until the page goes.
    expect(button).toBeDisabled()
  })

  /**
   * When starting again refuses, nothing was removed, and the screen says so rather than
   * leave a pressed button that did nothing.
   */
  it('says so when it could not start again, and leaves the data where it was', async () => {
    throughTheDialog()
    stranded()
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByTestId('could-not-open-save'))
    const button = await screen.findByTestId('could-not-open-start-again')
    // Something wrote to the disk after the copy was made: the copy is no longer of it.
    localStorage.setItem(STORAGE_KEY, `${STORED}, and more since`)
    await userEvent.click(button)

    expect(screen.getByTestId('could-not-open-failed')).toHaveTextContent(
      'Daylo could not start again. Your data is still on this device.'
    )
    expect(localStorage.getItem(STORAGE_KEY)).toBe(`${STORED}, and more since`)
    expect(reopen).not.toHaveBeenCalled()
  })
})

/**
 * The other failure, worded for where Daylo is running.
 *
 * "Private windows" and "site data" are things a browser has. In the installed app they
 * describe nothing the person can find, so there it says what to do instead.
 */
describe('when the storage cannot be reached', () => {
  const INSTALLED =
    'Daylo cannot reach the place it keeps your data. Close Daylo and open it again. If it stays like this, write to us at daylo@henfrydls.com.'
  const BROWSER =
    'Daylo cannot reach its storage. This happens in some private windows or with site data turned off. Nothing is lost: allow storage again and everything will be there.'

  // The sentence as it reads, link and all.
  const reading = (text: string) => (_: string, node: Element | null) =>
    node?.tagName === 'P' && node.textContent === text

  it('speaks of closing and opening Daylo in the installed app', () => {
    vi.stubGlobal('isTauri', true)
    useRescueStore.setState({ failure: { reason: 'unreachable', raw: null } })
    render(<CouldNotOpen />)

    expect(screen.getByText(reading(INSTALLED))).toBeInTheDocument()
    expect(screen.queryByText(/private windows/i)).not.toBeInTheDocument()
  })

  /**
   * "Write to us" with an address to write to, as a link: a bare address on a screen with
   * nothing else on it would have to be copied by hand. Nothing filled in for the person,
   * no subject and no body, and above all nothing about their data.
   */
  it('makes the address a plain mailto link, with nothing filled in', () => {
    vi.stubGlobal('isTauri', true)
    useRescueStore.setState({ failure: { reason: 'unreachable', raw: null } })
    render(<CouldNotOpen />)

    expect(screen.getByRole('link', { name: 'daylo@henfrydls.com' })).toHaveAttribute(
      'href',
      'mailto:daylo@henfrydls.com'
    )
  })

  // A webview that follows a mailto replaces Daylo with nothing, so the app hands it over.
  it('opens the letter through the app rather than in its own window', async () => {
    vi.stubGlobal('isTauri', true)
    useRescueStore.setState({ failure: { reason: 'unreachable', raw: null } })
    render(<CouldNotOpen />)

    await userEvent.click(screen.getByRole('link', { name: 'daylo@henfrydls.com' }))

    expect(openMailto).toHaveBeenCalledWith('mailto:daylo@henfrydls.com')
  })

  it('keeps speaking of private windows and site data in the browser', () => {
    useRescueStore.setState({ failure: { reason: 'unreachable', raw: null } })
    render(<CouldNotOpen />)

    expect(screen.getByText(BROWSER)).toBeInTheDocument()
    expect(screen.queryByText(reading(INSTALLED))).not.toBeInTheDocument()
  })
})

/**
 * What this screen costs when it never appears, which is almost always.
 *
 * App imports it directly, because it has to draw when the store it would otherwise read
 * has failed. That static import used to carry fileSave with it, and fileSave imports
 * downloadFile from dataExport, six hundred lines of export and import machinery that is
 * otherwise reached only from two lazy dialogs. So every launch on every device paid about
 * nine kilobytes for a screen almost nobody will ever meet. Measured on 2026-11-02: the
 * main chunk went from 354.16 kB to 363.56 kB when this screen landed, and dataExport
 * stopped being a chunk of its own.
 *
 * The screen stays static. Only the saving waits, and by the time it is wanted somebody has
 * pressed a button and the chunk is on the same disk the app was loaded from.
 */
describe('what it costs when nothing has gone wrong', () => {
  /**
   * This reads the source rather than the bundle, and it is worth being plain about what
   * that does and does not prove.
   *
   * What it proves: this file has no top level import of fileSave, which is the exact
   * shape of the regression. What it does not prove: that the built main chunk is smaller,
   * which only a build can say, and which was measured by hand instead (354.16 kB against
   * 363.56 kB, with dataExport back as a chunk of its own).
   *
   * A behavioural version was tried first and was worse than useless: a mock factory runs
   * once per file, not once per test, so after any earlier test had touched fileSave the
   * flag read the same whether the import was static or not. It would have passed on the
   * defect.
   */
  it('does not import the saving half at the top of the file', () => {
    const topLevelImports = (text: string) =>
      text
        .split('\n')
        .filter((line: string) => line.startsWith('import '))
        .join('\n')

    // The screen, the error boundary that shares its copy (both drawn by every launch),
    // and the code they share.
    expect(topLevelImports(source)).not.toContain('fileSave')
    expect(topLevelImports(boundarySource)).not.toContain('fileSave')
    expect(topLevelImports(sharedSource)).not.toContain('fileSave')
    // And it is reached, just later: pressing the button is what loads it.
    expect(sharedSource).toContain("await import('./fileSave')")
  })
})
