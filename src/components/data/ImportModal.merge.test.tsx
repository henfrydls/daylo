import { describe, it, expect, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ImportModal } from './ImportModal'
import { useCalendarStore } from '../../store'
import type { Activity, ActivityLog } from '../../types'

const NOW = '2026-09-14T12:00:00.000Z'
const activity = (id: string, name: string): Activity => ({
  id,
  name,
  color: '#3B82F6',
  createdAt: NOW,
  updatedAt: NOW,
})
const entry = (id: string, activityId: string, date: string, notes?: string): ActivityLog => ({
  id,
  activityId,
  date,
  completed: true,
  createdAt: NOW,
  ...(notes ? { notes } : {}),
})
const file = (activities: Activity[], logs: ActivityLog[]) =>
  new File(
    [JSON.stringify({ version: '1.0', exportedAt: NOW, activities, logs })],
    'daylo-backup.json',
    {
      type: 'application/json',
    }
  )

async function askToMerge(backup: File) {
  render(<ImportModal isOpen onClose={() => {}} />)
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [backup] } })
  const button = await screen.findByRole('button', { name: /Import Data/ })
  await waitFor(() => expect(button).toBeEnabled())
  await userEvent.click(button)
  return screen
    .findByRole('alertdialog')
    .catch(() => screen.findByRole('dialog', { name: 'Import this backup?' }))
}

describe('what the merge says before it is confirmed (#195)', () => {
  beforeEach(() => {
    useCalendarStore.setState({
      activities: [activity('here-read', 'Read'), activity('here-gym', 'Gym')],
      logs: [entry('h1', 'here-read', '2026-09-01')],
    })
  })

  it('says entries already here stay as they are, when nothing joins and no note is added', async () => {
    await askToMerge(file([activity('b1', 'Walk')], [entry('b1-1', 'b1', '2026-09-10')]))
    expect(await screen.findByText('Entries already here stay as they are.')).toBeInTheDocument()
  })

  it('says one has the name of one already here, and its entries go to it', async () => {
    await askToMerge(file([activity('old-read', 'read')], [entry('o1', 'old-read', '2026-09-10')]))
    expect(
      await screen.findByText(
        '1 of these has the same name as one you already have. Its entries will be added to yours. Entries already here stay as they are.'
      )
    ).toBeInTheDocument()
  })

  it('says how many, for two', async () => {
    await askToMerge(
      file(
        [activity('old-read', 'Read'), activity('old-gym', 'Gym')],
        [entry('o1', 'old-read', '2026-09-10'), entry('o2', 'old-gym', '2026-09-11')]
      )
    )
    expect(
      await screen.findByText(
        /2 of these have the same name as ones you already have\. Their entries will be added to yours\./
      )
    ).toBeInTheDocument()
  })

  // Joined, with no day of their own that is not here: nothing goes in, and that is said.
  it('says everything is already here when the joined ones bring no new entry', async () => {
    await askToMerge(file([activity('old-read', 'Read'), activity('old-gym', 'Gym')], []))
    expect(await screen.findByText('Everything in this file is already here.')).toBeInTheDocument()
  })

  it('says notes from the file are added, only when one is', async () => {
    await askToMerge(
      file([activity('old-read', 'Read')], [entry('o1', 'old-read', '2026-09-01', 'Chapter 3')])
    )
    expect(
      await screen.findByText(
        /Entries already here stay, and notes from the file are added to them\.$/
      )
    ).toBeInTheDocument()
  })

  it('merges what it said, through the store', async () => {
    await askToMerge(
      file([activity('old-read', 'Read')], [entry('o1', 'old-read', '2026-09-01', 'Chapter 3')])
    )
    await userEvent.click(screen.getByRole('button', { name: 'Import' }))
    const { activities, logs } = useCalendarStore.getState()
    expect(activities.map((a) => a.id)).toEqual(['here-read', 'here-gym'])
    expect(logs).toEqual([{ ...entry('h1', 'here-read', '2026-09-01'), notes: 'Chapter 3' }])
  })
})
