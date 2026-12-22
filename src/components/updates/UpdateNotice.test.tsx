import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { UpdateNotice, type Narration } from './UpdateNotice'

const onAct = vi.fn()
const onLater = vi.fn()

beforeEach(() => {
  onAct.mockReset()
  onLater.mockReset()
})

const show = (state: Narration) =>
  render(<UpdateNotice state={state} onAct={onAct} onLater={onLater} />)

const card = () => screen.getByTestId('update-notice')
const action = () => screen.queryByTestId('update-notice-action')
const later = () => screen.queryByTestId('update-notice-later')

describe('what each state says', () => {
  it('counts while it can and says nothing more when it cannot', () => {
    const { unmount } = show({ kind: 'downloading', percent: 42 })
    expect(card()).toHaveTextContent('Downloading… 42%')
    unmount()

    show({ kind: 'downloading', percent: null })
    expect(card()).toHaveTextContent('Downloading…')
  })

  // One sentence for the three systems. On Windows the installer closes the app and opens
  // it again; on macOS and the AppImage the app relaunches itself. Saying it only on
  // Windows would be true and would leave the other two closing with no warning.
  it('warns that the app will close, on every system', () => {
    show({ kind: 'installing' })

    expect(card()).toHaveTextContent('Installing. Daylo will close and open again.')
  })

  // Only reached when the relaunch did not happen. A net, not a step.
  it('offers a restart only as the thing that did not happen by itself', () => {
    show({ kind: 'restart' })

    expect(card()).toHaveTextContent('Done. Restart Daylo to finish.')
    expect(action()).toHaveTextContent('Restart')
  })

  // The second sentence is the one that matters: "could not be verified" on its own
  // leaves somebody wondering whether their app is now half replaced.
  it('says what did not happen when a download was not signed by our key', () => {
    show({ kind: 'unverified' })

    expect(card()).toHaveTextContent('That update could not be verified, so nothing was installed.')
    expect(action()).toBeNull()
  })

  it('tells the two failures apart', () => {
    const { unmount } = show({ kind: 'download-failed' })
    expect(card()).toHaveTextContent('That did not download. You can try again later.')
    unmount()

    show({ kind: 'install-failed' })
    expect(card()).toHaveTextContent('That did not install. Daylo is still on the version you had.')
  })
})

describe('the cross', () => {
  it('is there once there is nothing under way', async () => {
    show({ kind: 'download-failed' })

    await userEvent.click(screen.getByLabelText('Later'))

    expect(onLater).toHaveBeenCalledOnce()
    expect(onAct).not.toHaveBeenCalled()
  })

  // Nothing to dismiss in the middle of a download or an install: the work carries on
  // either way, and a cross there would suggest it can be called off.
  it('is not there while something is happening', () => {
    const { unmount } = show({ kind: 'downloading', percent: 10 })
    expect(later()).toBeNull()
    unmount()

    show({ kind: 'installing' })
    expect(later()).toBeNull()
  })
})
