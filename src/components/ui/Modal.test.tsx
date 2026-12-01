import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Modal } from './Modal'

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

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAttribute('aria-labelledby', 'modal-title')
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
})
