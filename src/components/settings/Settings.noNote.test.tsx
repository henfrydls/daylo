import { it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Settings } from './Settings'

/** A build with no release note: changelog.d/RELEASE-NOTE.md missing or empty. */
vi.mock('../../lib/whatsNew', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/whatsNew')>()),
  RELEASE_NOTE: '',
}))

// A row with a title and nothing under it would be a promise of news with none to give.
it('leaves the "What\'s new" row out of About when there is no note', () => {
  render(
    <Settings
      isOpen
      onClose={vi.fn()}
      onExport={vi.fn()}
      onImport={vi.fn()}
      onFeedback={vi.fn()}
      hasReminders={false}
      canCheckIn={false}
      version="1.6.3"
      updates={{ supported: false, status: { kind: 'idle' }, check: vi.fn(), install: vi.fn() }}
    />
  )
  expect(screen.getByText('Made by DLSLabs')).toBeInTheDocument()
  expect(screen.queryByTestId('settings-whats-new')).not.toBeInTheDocument()
})
