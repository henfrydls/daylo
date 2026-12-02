import { describe, it, expect, vi, onTestFinished } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { Modal } from './Modal'
import { followInputModality } from '../../lib/quietFocus'

/**
 * WebKit after a click, which gives no ring to focus moved by script: :focus-visible never
 * matches, so a ring the page owes shows only as `data-focus-keyboard`. Same as in
 * useFocusTrap.test.tsx.
 */
const asWebKitAfterAClick = () => {
  const matches = Element.prototype.matches
  const engine = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
    this: Element,
    selector: string
  ) {
    return selector !== ':focus-visible' && matches.call(this, selector)
  })
  onTestFinished(() => engine.mockRestore())
}

describe('Modal', () => {
  it('should not render when isOpen is false', () => {
    render(
      <Modal isOpen={false} onClose={() => {}} title="Test Modal">
        Content
      </Modal>
    )
    expect(screen.queryByText('Test Modal')).not.toBeInTheDocument()
  })

  it('should render when isOpen is true', () => {
    render(
      <Modal isOpen={true} onClose={() => {}} title="Test Modal">
        Content
      </Modal>
    )
    expect(screen.getByText('Test Modal')).toBeInTheDocument()
    expect(screen.getByText('Content')).toBeInTheDocument()
  })

  it('should call onClose when close button is clicked', () => {
    const handleClose = vi.fn()
    render(
      <Modal isOpen={true} onClose={handleClose} title="Test Modal">
        Content
      </Modal>
    )

    fireEvent.click(screen.getByLabelText('Close modal'))
    expect(handleClose).toHaveBeenCalledTimes(1)
  })

  it('should call onClose when backdrop is clicked', () => {
    const handleClose = vi.fn()
    render(
      <Modal isOpen={true} onClose={handleClose} title="Test Modal">
        Content
      </Modal>
    )

    // Click on the backdrop (the element with aria-hidden="true")
    const backdrop = document.querySelector('[aria-hidden="true"]')
    fireEvent.click(backdrop!)
    expect(handleClose).toHaveBeenCalledTimes(1)
  })

  it('should call onClose when Escape key is pressed', () => {
    const handleClose = vi.fn()
    render(
      <Modal isOpen={true} onClose={handleClose} title="Test Modal">
        Content
      </Modal>
    )

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(handleClose).toHaveBeenCalledTimes(1)
  })

  it('should have proper accessibility attributes', () => {
    render(
      <Modal isOpen={true} onClose={() => {}} title="Test Modal">
        Content
      </Modal>
    )

    const dialog = screen.getByRole('dialog', { name: 'Test Modal' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
  })

  // The title is the first thing heard now that the focus goes to the dialog. One closing
  // while the next opens (Export leaving as Import arrives) are on the page together for a
  // moment, and with one id for every title the second was named after the first.
  it('names each dialog after its own title, with two on the page at once', () => {
    render(
      <>
        <Modal isOpen={true} onClose={() => {}} title="Export Your Data">
          Leaving
        </Modal>
        <Modal isOpen={true} onClose={() => {}} title="Import Data">
          Arriving
        </Modal>
      </>
    )

    expect(screen.getByRole('dialog', { name: 'Export Your Data' })).toHaveTextContent('Leaving')
    expect(screen.getByRole('dialog', { name: 'Import Data' })).toHaveTextContent('Arriving')
  })

  // A dialog that arrives by itself has to say why it is there, and the sentence under the
  // title is that. Without it TalkBack reads the title and the first button and stops.
  it('is described by the sentence it is given', () => {
    render(
      <Modal isOpen={true} onClose={() => {}} title="Test Modal" describedBy="the-body">
        <p id="the-body">Why it is here.</p>
      </Modal>
    )

    expect(screen.getByRole('dialog')).toHaveAccessibleDescription('Why it is here.')
  })

  it('is described by nothing when it is given nothing', () => {
    render(
      <Modal isOpen={true} onClose={() => {}} title="Test Modal">
        Content
      </Modal>
    )

    expect(screen.getByRole('dialog')).not.toHaveAttribute('aria-describedby')
  })

  // Opened by nobody: what had the focus was the page itself, and the page is not
  // somewhere to give it back to. The caller says where it goes instead.
  it('gives the focus to the fallback when it was opened from nowhere', async () => {
    const fallback = document.createElement('button')
    document.body.appendChild(fallback)
    const { rerender } = render(
      <Modal isOpen={true} onClose={() => {}} title="Test Modal" fallbackFocus={() => fallback}>
        <button>Inside</button>
      </Modal>
    )
    screen.getByText('Inside').focus()

    rerender(
      <Modal isOpen={false} onClose={() => {}} title="Test Modal" fallbackFocus={() => fallback}>
        <button>Inside</button>
      </Modal>
    )

    expect(document.activeElement).toBe(fallback)
    fallback.remove()
  })

  // Import, Export and the form that edits an activity were opened by somebody who then
  // was not in them: the focus stayed on what opened them, behind the dialog (#246).
  // Opened again after closing, the dialog is put on the page a render after it opens, so
  // the first focus waits for it.
  describe('the focus as it opens', () => {
    const dialog = (isOpen: boolean, takeFocus?: boolean) => (
      <Modal isOpen={isOpen} onClose={() => {}} title="Test Modal" takeFocus={takeFocus}>
        <button>Inside</button>
      </Modal>
    )

    // To the dialog itself, which says its title, and not to the close button: on the X a
    // reader heard "Close modal" before anything said what had opened, and an Enter pressed
    // a moment too late closed what had just opened.
    it('goes to the dialog itself when it takes the focus', async () => {
      const opener = document.createElement('button')
      document.body.appendChild(opener)
      opener.focus()
      const { rerender } = render(dialog(false, true))

      rerender(dialog(true, true))

      await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus())
      opener.remove()
    })

    // The dialog is not a control, and the ring is for a control: opened with a key, the
    // focus is in it without the mark that draws one.
    it('puts no ring on the dialog when a key opened it', async () => {
      asWebKitAfterAClick()
      const stop = followInputModality(window)
      onTestFinished(stop)
      const opener = document.createElement('button')
      document.body.appendChild(opener)
      onTestFinished(() => opener.remove())
      opener.focus()
      fireEvent.keyDown(opener, { key: 'Enter' })
      const { rerender } = render(dialog(false, true))

      rerender(dialog(true, true))

      await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus())
      expect(screen.getByRole('dialog')).not.toHaveAttribute('data-focus-keyboard')
    })

    // From the dialog the first Tab goes to its first control, the close button, and shows
    // where it is.
    it('sends the first Tab to the close button, with its ring', async () => {
      asWebKitAfterAClick()
      const stop = followInputModality(window)
      onTestFinished(stop)
      const opener = document.createElement('button')
      document.body.appendChild(opener)
      onTestFinished(() => opener.remove())
      opener.focus()
      fireEvent.keyDown(opener, { key: 'Enter' })
      const { rerender } = render(dialog(false, true))
      rerender(dialog(true, true))
      await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus())

      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Tab' })

      expect(screen.getByLabelText('Close modal')).toHaveFocus()
      expect(screen.getByLabelText('Close modal')).toHaveAttribute('data-focus-keyboard')
    })

    // And Shift+Tab from the dialog goes the other way round, to its last control, rather
    // than out of the dialog or nowhere.
    it('sends the first Shift+Tab to the last control', async () => {
      const opener = document.createElement('button')
      document.body.appendChild(opener)
      onTestFinished(() => opener.remove())
      opener.focus()
      const { rerender } = render(dialog(false, true))
      rerender(dialog(true, true))
      await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus())

      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Tab', shiftKey: true })

      expect(screen.getByRole('button', { name: 'Inside' })).toHaveFocus()
    })

    // The question with stars and the update sheet arrive by themselves and do not take the
    // focus: they are not made focusable either.
    it('leaves a dialog that does not take the focus out of the focus altogether', () => {
      render(dialog(true))

      expect(screen.getByRole('dialog')).not.toHaveAttribute('tabindex')
    })

    // A field that takes the focus by itself keeps it: the dialog only puts the focus in
    // when it is not in already.
    it('leaves it on a field inside that took it first', async () => {
      const { rerender } = render(
        <Modal isOpen={false} onClose={() => {}} title="Test Modal" takeFocus>
          <input aria-label="Name" />
        </Modal>
      )

      rerender(
        <Modal isOpen onClose={() => {}} title="Test Modal" takeFocus>
          <input aria-label="Name" autoFocus />
        </Modal>
      )
      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(screen.getByLabelText('Name')).toHaveFocus()
    })

    it('stays where it was for a dialog that does not take it', async () => {
      const opener = document.createElement('button')
      document.body.appendChild(opener)
      opener.focus()
      const { rerender } = render(dialog(false))

      rerender(dialog(true))
      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(opener).toHaveFocus()
      opener.remove()
    })
  })
})
