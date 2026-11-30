import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { UpdateSheet } from './UpdateSheet'
import { useCalendarStore } from '../../store'

const onDownload = vi.fn()
const onLater = vi.fn()

beforeEach(() => {
  onDownload.mockReset()
  onLater.mockReset()
  useCalendarStore.setState({ updateNoticeSeenFor: null })
})

const show = (isOpen = true) =>
  render(<UpdateSheet isOpen={isOpen} version="1.6.2" onDownload={onDownload} onLater={onLater} />)

describe('what it says', () => {
  it('names the version, says the days are safe, and offers two answers', () => {
    show()

    const sheet = screen.getByTestId('update-sheet')
    expect(sheet).toHaveTextContent('Daylo 1.6.2 is out')
    expect(sheet).toHaveTextContent('Your habits and your days stay as they are.')
    expect(screen.getByRole('button', { name: 'Later' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument()
  })

  // TalkBack reads a dialog by its name and its description when the focus goes in. The
  // name is the title and the description is the sentence, so the whole of it is heard
  // before the first button.
  it('is a dialog named by its title and described by its sentence', () => {
    show()

    const dialog = screen.getByRole('dialog', { name: 'Daylo 1.6.2 is out' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleDescription('Your habits and your days stay as they are.')
  })
})

describe('the memory', () => {
  // The same memory the card used: seen because it was shown, by version.
  it('marks the version seen once it is up', () => {
    show()

    expect(useCalendarStore.getState().updateNoticeSeenFor).toBe('1.6.2')
  })

  it('marks nothing while it is closed', () => {
    show(false)

    expect(useCalendarStore.getState().updateNoticeSeenFor).toBeNull()
  })
})

describe('the answers', () => {
  it('downloads on Download', async () => {
    show()

    await userEvent.click(screen.getByRole('button', { name: 'Download' }))

    expect(onDownload).toHaveBeenCalledOnce()
    expect(onLater).not.toHaveBeenCalled()
  })

  it('closes on Later, on the cross and on Escape, and downloads on none of them', async () => {
    show()

    await userEvent.click(screen.getByRole('button', { name: 'Later' }))
    await userEvent.click(screen.getByLabelText('Close modal'))
    await userEvent.keyboard('{Escape}')

    expect(onLater).toHaveBeenCalledTimes(3)
    expect(onDownload).not.toHaveBeenCalled()
  })
})

describe('the focus', () => {
  // It arrives by itself, so nothing put the focus anywhere. It goes in, to the answer that
  // changes nothing, so the keyboard and TalkBack start inside it and not behind the veil.
  it('goes to Later when it comes up', async () => {
    show()

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Later' }))
    )
  })

  it('takes nothing when it is closed', async () => {
    const before = document.activeElement
    show(false)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })

    expect(document.activeElement).toBe(before)
  })
})
