import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ErrorBoundary } from './ErrorBoundary'
import { STORAGE_KEY, useCalendarStore } from '../../store'

const saveTextFile = vi.hoisted(() => vi.fn())
vi.mock('../../lib/fileSave', () => ({
  saveTextFile,
  formatSavedMessage: (path: string) => `Saved to ${path}`,
}))

const reopen = vi.hoisted(() => vi.fn())
vi.mock('../../lib/reopen', () => ({ reopen }))

const openMailto = vi.hoisted(() => vi.fn())
vi.mock('../../lib/feedbackInvite', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/feedbackInvite')>()),
  openMailto,
}))

// Not valid JSON on purpose: what goes out is the text, never anything parsed from it.
const STORED = '{"state":{"activities":[{"id":"a","name":"Run"}],"logs":[]},"version":3} '

function Broken(): never {
  throw new Error('Something in the data this build did not expect')
}

const fall = () =>
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>
  )

beforeEach(() => {
  saveTextFile.mockReset().mockResolvedValue({ saved: true, viaDialog: false })
  reopen.mockReset()
  openMailto.mockReset().mockResolvedValue('opened')
  localStorage.clear()
  // React reports every error a boundary catches; that report is not what is under test.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

/**
 * The screen for whatever broke while Daylo was drawing.
 *
 * It used to say "An unexpected error occurred. Please try reloading the page." with
 * "Reload Page" and "Try Again": there is no page in an app, it did not say the data was
 * still there, and since Settings is inside this boundary, a failure that depends on the
 * data put Export out of reach on every launch. So it says the data is safe, and it hands
 * the stored data over itself.
 */
describe('when Daylo runs into a problem', () => {
  it('says the data is still there and what to do', () => {
    fall()

    expect(screen.getByRole('heading', { name: 'Daylo ran into a problem' })).toBeInTheDocument()
    expect(
      screen.getByText(
        (_, node) =>
          node?.tagName === 'P' &&
          node.textContent ===
            'Your data is still on this device. Open Daylo again. If this keeps happening, save a copy and send it to us at daylo@henfrydls.com.'
      )
    ).toBeInTheDocument()
    expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/page/i)).not.toBeInTheDocument()
  })

  it('offers to open again and to save a copy, and nothing else', () => {
    localStorage.setItem(STORAGE_KEY, STORED)
    fall()

    const buttons = screen.getAllByRole('button').map((button) => button.textContent?.trim())
    expect(buttons).toEqual(['Open again', 'Save a copy'])
  })

  // Where to send it, as a link with nothing filled in: no subject, no body, no data.
  it('says where to send it', () => {
    fall()

    expect(screen.getByRole('link', { name: 'daylo@henfrydls.com' })).toHaveAttribute(
      'href',
      'mailto:daylo@henfrydls.com'
    )
  })

  it('opens the letter through the app rather than in its own window', async () => {
    vi.stubGlobal('isTauri', true)
    fall()

    await userEvent.click(screen.getByRole('link', { name: 'daylo@henfrydls.com' }))

    expect(openMailto).toHaveBeenCalledWith('mailto:daylo@henfrydls.com')
  })

  // In a browser there is no app to hand it to: the link opens the mail client itself.
  it('leaves the link to the browser in a browser', () => {
    fall()

    const followed = fireEvent.click(screen.getByRole('link', { name: 'daylo@henfrydls.com' }))

    expect(followed).toBe(true)
    expect(openMailto).not.toHaveBeenCalled()
  })

  it('opens Daylo again', async () => {
    fall()

    await userEvent.click(screen.getByRole('button', { name: 'Open again' }))

    expect(reopen).toHaveBeenCalledOnce()
  })

  /**
   * The same copy the could-not-open screen makes: the stored text as it is on the disk.
   * Whatever broke may be in the data, so nothing that reads the data is trusted to make it.
   */
  it('saves exactly what is stored', async () => {
    localStorage.setItem(STORAGE_KEY, STORED)
    fall()

    await userEvent.click(screen.getByRole('button', { name: 'Save a copy' }))

    await waitFor(() => expect(saveTextFile).toHaveBeenCalledOnce())
    expect(saveTextFile.mock.calls[0][0]).toBe(STORED)
    expect(saveTextFile.mock.calls[0][1]).toMatch(/^daylo-copy-\d{4}-\d{2}-\d{2}\.json$/)
    // A browser download: Daylo asked, and does not know that a file arrived.
    expect(await screen.findByTestId('ran-into-a-problem-saved')).toHaveTextContent(
      /^Your browser was asked to save a copy as daylo-copy-\d{4}-\d{2}-\d{2}\.json\.$/
    )
  })

  /**
   * A day ticked, and Daylo breaking before the store had written it (it waits up to a
   * second). The copy is of what the person did, not of what had reached the disk.
   */
  it('copies a tick that had not reached the disk yet', async () => {
    const { addActivity } = useCalendarStore.getState()
    addActivity('Stretch', '#10B981')
    await new Promise((done) => setTimeout(done, 20))
    const id = useCalendarStore.getState().activities.at(-1)!.id
    useCalendarStore.getState().toggleLog(id, '2026-03-04')
    expect(localStorage.getItem(STORAGE_KEY) ?? '').not.toContain('2026-03-04')

    fall()
    await userEvent.click(screen.getByRole('button', { name: 'Save a copy' }))

    await waitFor(() => expect(saveTextFile).toHaveBeenCalledOnce())
    expect(saveTextFile.mock.calls[0][0]).toContain('"date":"2026-03-04"')
  })

  it('says so when the copy could not be made, instead of breaking', async () => {
    saveTextFile.mockRejectedValue(new Error('Could not open the save window.'))
    localStorage.setItem(STORAGE_KEY, STORED)
    fall()

    await userEvent.click(screen.getByRole('button', { name: 'Save a copy' }))

    expect(await screen.findByTestId('ran-into-a-problem-failed')).toHaveTextContent(
      'Could not open the save window.'
    )
  })

  it('offers no copy when nothing is stored', () => {
    fall()

    expect(screen.getByRole('button', { name: 'Open again' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save a copy' })).not.toBeInTheDocument()
  })

  it('draws what it wraps when nothing broke', () => {
    render(
      <ErrorBoundary>
        <p>The calendar</p>
      </ErrorBoundary>
    )

    expect(screen.getByText('The calendar')).toBeInTheDocument()
    expect(screen.queryByText('Daylo ran into a problem')).not.toBeInTheDocument()
  })
})
