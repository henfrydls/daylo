import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WhatsNew } from './WhatsNew'

const NOTE = 'Deleting an activity can be undone for a few seconds.'

describe('the card that says what changed', () => {
  it('on a wide screen says the version and the whole note, with nothing to press but Close', () => {
    render(<WhatsNew version="1.6.3" note={NOTE} drawing="full" onClose={() => {}} />)
    const card = screen.getByTestId('whats-new')
    expect(card).toHaveTextContent(`Daylo is now 1.6.3. ${NOTE}`)
    expect(screen.queryByRole('button', { name: "What's new" })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Daylo is now 1.6.3.' })).toBe(card)
  })

  it('on a phone says one line, and the note only when asked for', async () => {
    render(<WhatsNew version="1.6.3" note={NOTE} drawing="line" onClose={() => {}} />)
    expect(screen.getByTestId('whats-new')).not.toHaveTextContent(NOTE)

    await userEvent.click(screen.getByRole('button', { name: "What's new" }))

    const note = screen.getByTestId('whats-new-note')
    expect(note).toHaveTextContent(NOTE)
    // The button pressed is gone; the focus goes to what was asked for.
    expect(note).toHaveFocus()
    expect(screen.queryByRole('button', { name: "What's new" })).not.toBeInTheDocument()
  })

  it('closes with its cross', async () => {
    const onClose = vi.fn()
    render(<WhatsNew version="1.6.3" note={NOTE} drawing="line" onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})
