import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ImportModal } from './ImportModal'
import { useCalendarStore } from '../../store'
import { useToastStore } from '../../store/toast'
import type { Activity, ActivityLog } from '../../types'

const saveTextFile = vi.hoisted(() => vi.fn())
vi.mock('../../lib/fileSave', async () => ({
  ...(await vi.importActual<typeof import('../../lib/fileSave')>('../../lib/fileSave')),
  saveTextFile,
}))

const NOW = '2026-09-14T12:00:00.000Z'
const activity = (id: string, name: string): Activity => ({
  id,
  name,
  color: '#3B82F6',
  createdAt: NOW,
  updatedAt: NOW,
})
const entry = (id: string, activityId: string, date: string): ActivityLog => ({
  id,
  activityId,
  date,
  completed: true,
  createdAt: NOW,
})
const backupOf = (activities: Activity[], logs: ActivityLog[]) =>
  new File(
    [JSON.stringify({ version: '1.0', exportedAt: NOW, activities, logs })],
    'daylo-backup.json',
    {
      type: 'application/json',
    }
  )
const backup = () =>
  backupOf(
    [activity('b1', 'Walk'), activity('b2', 'Swim')],
    [
      entry('x1', 'b1', '2026-09-10'),
      entry('x2', 'b1', '2026-09-11'),
      entry('x3', 'b2', '2026-09-12'),
    ]
  )

async function load(file: File) {
  render(<ImportModal isOpen onClose={() => {}} />)
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [file] } })
}

async function askTo(mode: 'merge' | 'replace', file = backup()) {
  await load(file)
  const button = await screen.findByRole('button', { name: /Import Data/ })
  await waitFor(() => expect(button).toBeEnabled())
  if (mode === 'replace') await userEvent.click(screen.getByRole('radio', { name: /Replace all/ }))
  await userEvent.click(button)
  return screen.findByRole('alertdialog')
}

const paragraphs = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByText((_, el) => el?.tagName === 'P' && el.closest('#confirm-dialog-message') !== null)
    .map((p) => p.textContent)

beforeEach(() => {
  saveTextFile.mockReset()
  useToastStore.setState({ toasts: [] })
  useCalendarStore.setState({
    activities: [activity('a1', 'Read')],
    logs: [entry('l1', 'a1', '2026-09-01')],
  })
})

describe('what it found in the file', () => {
  it('counts entries, the word Settings uses', async () => {
    await load(backup())
    expect(await screen.findByText(/^3 entries$/)).toBeInTheDocument()
  })
})

// The count first and on its own, then what happens to what is here: on a phone it was
// four lines run together and centered.
describe('the question before merging', () => {
  it('asks to import this backup, the count on a line of its own', async () => {
    const dialog = await askTo('merge')
    expect(within(dialog).getByRole('heading')).toHaveTextContent('Import this backup?')
    expect(paragraphs(dialog)).toEqual([
      '2 activities and 3 entries will be added to what is here.',
      'Entries already here stay as they are.',
    ])
    expect(within(dialog).getByRole('button', { name: 'Import' })).toBeInTheDocument()
  })

  it('offers no copy: merging takes nothing away', async () => {
    const dialog = await askTo('merge')
    expect(within(dialog).queryByRole('button', { name: /Save a copy/ })).not.toBeInTheDocument()
  })
})

describe('the question before replacing', () => {
  it('says what goes and what comes, and that it cannot be undone', async () => {
    const dialog = await askTo('replace')
    expect(within(dialog).getByRole('heading')).toHaveTextContent('Replace everything?')
    expect(paragraphs(dialog)).toEqual([
      'The 1 activity and 1 entry here will be replaced by the 2 activities and 3 entries in this file.',
      'This cannot be undone.',
    ])
    expect(within(dialog).getByRole('button', { name: 'Replace all' })).toBeInTheDocument()
  })

  it('says nothing will be lost when nothing is here, and offers no copy', async () => {
    useCalendarStore.setState({ activities: [], logs: [] })
    const dialog = await askTo('replace')
    expect(paragraphs(dialog)).toEqual([
      'Nothing is here yet. The 2 activities and 3 entries in this file will be imported.',
    ])
    expect(within(dialog).queryByRole('button', { name: /Save a copy/ })).not.toBeInTheDocument()
  })
})

describe('saving a copy of what is here first', () => {
  it('saves what is here, as Export saves a JSON backup, and says so', async () => {
    saveTextFile.mockResolvedValue({ saved: true })
    const dialog = await askTo('replace')
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Save a copy of what is here first' })
    )

    await waitFor(() => expect(saveTextFile).toHaveBeenCalledTimes(1))
    const [content, name, type] = saveTextFile.mock.calls[0]
    expect(JSON.parse(content).activities.map((a: Activity) => a.id)).toEqual(['a1'])
    expect(JSON.parse(content).logs.map((l: ActivityLog) => l.id)).toEqual(['l1'])
    expect(name).toMatch(/^daylo-backup-\d{4}-\d{2}-\d{2}\.json$/)
    expect(type).toBe('application/json')

    expect(await within(dialog).findByText('Saved a copy.')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: /Save a copy/ })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Replace all' })).toBeInTheDocument()
    // Nothing was replaced by saving.
    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['a1'])
  })

  it('stays as it was when the picker is cancelled', async () => {
    saveTextFile.mockResolvedValue({ saved: false })
    const dialog = await askTo('replace')
    await userEvent.click(within(dialog).getByRole('button', { name: /Save a copy/ }))
    await waitFor(() => expect(saveTextFile).toHaveBeenCalled())
    expect(within(dialog).getByRole('button', { name: /Save a copy/ })).toBeInTheDocument()
    expect(within(dialog).queryByText('Saved a copy.')).not.toBeInTheDocument()
  })

  it('says what went wrong, in red, and can be tried again', async () => {
    saveTextFile.mockRejectedValue(new Error('The disk is full.'))
    const dialog = await askTo('replace')
    await userEvent.click(within(dialog).getByRole('button', { name: /Save a copy/ }))
    expect(await within(dialog).findByText('The disk is full.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /Save a copy/ })).toBeInTheDocument()
  })

  it('is not needed to replace', async () => {
    const dialog = await askTo('replace')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Replace all' }))
    expect(useCalendarStore.getState().activities.map((a) => a.id)).toEqual(['b1', 'b2'])
    expect(saveTextFile).not.toHaveBeenCalled()
  })

  it('is offered again the next time, not left saying it saved', async () => {
    saveTextFile.mockResolvedValue({ saved: true })
    let dialog = await askTo('replace')
    await userEvent.click(within(dialog).getByRole('button', { name: /Save a copy/ }))
    await within(dialog).findByText('Saved a copy.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())

    await userEvent.click(screen.getByRole('button', { name: /Import Data/ }))
    dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByRole('button', { name: /Save a copy/ })).toBeInTheDocument()
  })
})

// The dialog used to close without a word, and whether anything had happened was left to
// be found out.
describe('when the import is done', () => {
  const said = () => useToastStore.getState().toasts.map((t) => t.message)

  it('says how many there are now, after a merge', async () => {
    const dialog = await askTo('merge')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import' }))
    expect(said()).toEqual(['Imported. You now have 3 activities and 4 entries.'])
  })

  it('says how many there are now, after replacing', async () => {
    const dialog = await askTo('replace')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Replace all' }))
    expect(said()).toEqual(['Imported. You now have 2 activities and 3 entries.'])
  })
})

describe('a file that cannot be imported', () => {
  it('is a CSV export, said as such', async () => {
    await load(new File(['Date,Activity'], 'daylo-backup-2026-12-28.csv', { type: 'text/csv' }))
    expect(
      await screen.findByText(
        'A CSV export cannot be imported. Look for the file called daylo-backup, ending in .json.'
      )
    ).toBeInTheDocument()
  })

  it('cannot be read, with the technical words folded under Details', async () => {
    await load(new File(['{"activities": ['], 'daylo-backup.json', { type: 'application/json' }))
    expect(
      await screen.findByText(
        'Daylo could not read this file. It may be damaged, or it may not be a Daylo backup.'
      )
    ).toBeInTheDocument()
    const details = screen.getByText('Details').closest('details')!
    expect(details).not.toHaveAttribute('open')
    expect(details).toHaveTextContent('Invalid JSON format')
  })

  it('is not a backup, and has no Details to show', async () => {
    await load(new File(['{"a": 1}'], 'daylo-backup.json', { type: 'application/json' }))
    expect(await screen.findByText(/^That is not a Daylo backup\./)).toBeInTheDocument()
    expect(screen.queryByText('Details')).not.toBeInTheDocument()
  })
})
