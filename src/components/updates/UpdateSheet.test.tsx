import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { UpdateSheet } from './UpdateSheet'

const onDownload = vi.fn()
const onLater = vi.fn()

beforeEach(() => {
  onDownload.mockReset()
  onLater.mockReset()
})

const show = (isOpen = true, action?: 'Download' | 'Update' | 'Downloads page') =>
  render(
    <UpdateSheet
      isOpen={isOpen}
      version="1.6.2"
      action={action}
      onDownload={onDownload}
      onLater={onLater}
    />
  )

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

  // A desktop that replaces itself says Update; a .deb, which cannot, sends to the page
  // with the files, in words that fit half the sheet (#325).
  it('says what its button does on a desktop', () => {
    show(true, 'Update')
    expect(screen.getByTestId('update-sheet-download')).toHaveTextContent(/^Update$/)
  })

  it('names the downloads page on a .deb', () => {
    show(true, 'Downloads page')
    expect(screen.getByTestId('update-sheet-download')).toHaveTextContent(/^Downloads page$/)
  })
})

describe('the answers', () => {
  // Opened by a press on the pill, it takes presses at once: no finger can be on its way
  // to something else when it comes.
  it('downloads on Download, straight away', () => {
    show()

    fireEvent.click(screen.getByRole('button', { name: 'Download' }))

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
  // Asked for, as Export is: the focus goes to the sheet itself, so the keyboard and
  // TalkBack start inside it and read it from its title.
  it('goes into the sheet when it opens', async () => {
    show()

    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('update-sheet')))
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
