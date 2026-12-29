import { describe, it, expect } from 'vitest'
import { mergeData } from './dataExport'
import { habitsThatExistedOn } from './activityYear'
import { calculateHeatmapLevel } from './colors'
import type { Activity, ActivityLog } from '../types'

const activity = (id: string, name: string): Activity => ({
  id,
  name,
  color: '#10B981',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})
const day = (id: string, activityId: string, date: string, more: Partial<ActivityLog> = {}) => ({
  id,
  activityId,
  date,
  completed: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...more,
})
const daysOf = (logs: ActivityLog[], activityId: string) =>
  logs
    .filter((l) => l.activityId === activityId)
    .map((l) => l.date)
    .sort()

// Somebody reinstalls, makes "Read" again, ticks a few days, and then imports the backup
// with Merge: one "Read" with every day, not two (#195).
describe('an imported activity with the name of one already here', () => {
  it('is not added again: its days go to the one already here', () => {
    const result = mergeData(
      [activity('new', 'Read')],
      [day('n1', 'new', '2026-12-20')],
      [activity('old', 'Read')],
      [day('o1', 'old', '2026-10-01'), day('o2', 'old', '2026-10-02')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['new'])
    expect(daysOf(result.logs, 'new')).toEqual(['2026-10-01', '2026-10-02', '2026-12-20'])
    expect(result.logs.every((l) => l.activityId === 'new')).toBe(true)
    expect(result.joinedByName).toBe(1)
  })

  it('is the same name with other capitals or spaces around it', () => {
    const result = mergeData(
      [activity('new', 'Read')],
      [],
      [activity('old', '  read ')],
      [day('o1', 'old', '2026-10-01')]
    )
    expect(result.activities).toHaveLength(1)
    expect(daysOf(result.logs, 'new')).toEqual(['2026-10-01'])
  })

  it('is added as it always was when the name is another', () => {
    const result = mergeData(
      [activity('new', 'Read')],
      [],
      [activity('old', 'Reading')],
      [day('o1', 'old', '2026-10-01')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['new', 'old'])
    expect(daysOf(result.logs, 'old')).toEqual(['2026-10-01'])
    expect(result.joinedByName).toBe(0)
  })

  // The id says it is the same activity, whatever it is called now.
  it('goes by its id first, when the id is one already here', () => {
    const result = mergeData(
      [activity('a', 'Gym'), activity('b', 'Read')],
      [],
      [activity('a', 'Read')],
      [day('o1', 'a', '2026-10-01')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['a', 'b'])
    expect(daysOf(result.logs, 'a')).toEqual(['2026-10-01'])
    expect(daysOf(result.logs, 'b')).toEqual([])
    expect(result.joinedByName).toBe(0)
  })
})

// Two different activities can share a name: Daylo lets somebody make them. Which one the
// days belong to cannot be told, so nothing is joined and nothing is lost.
describe('a name shared by two activities', () => {
  it('joins nothing when two activities here have the name', () => {
    const result = mergeData(
      [activity('a', 'Read'), activity('b', 'Read')],
      [],
      [activity('old', 'Read')],
      [day('o1', 'old', '2026-10-01')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['a', 'b', 'old'])
    expect(daysOf(result.logs, 'old')).toEqual(['2026-10-01'])
    expect(result.joinedByName).toBe(0)
  })

  it('joins nothing when two activities in the file have the name', () => {
    const result = mergeData(
      [activity('a', 'Read')],
      [],
      [activity('x', 'Read'), activity('y', 'read')],
      [day('x1', 'x', '2026-10-01'), day('y1', 'y', '2026-10-02')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['a', 'x', 'y'])
    expect(daysOf(result.logs, 'x')).toEqual(['2026-10-01'])
    expect(daysOf(result.logs, 'y')).toEqual(['2026-10-02'])
    expect(result.joinedByName).toBe(0)
  })
})

// Joined, the same day can be on both sides. It stays one day, and what either side says
// about it is kept.
describe('a day on both sides', () => {
  const join = (here: Partial<ActivityLog>, there: Partial<ActivityLog>) =>
    mergeData(
      [activity('new', 'Read')],
      [day('n1', 'new', '2026-10-01', here)],
      [activity('old', 'Read')],
      [day('o1', 'old', '2026-10-01', there)]
    ).logs

  it('is one day, the one already here', () => {
    const logs = join({}, {})
    expect(logs).toHaveLength(1)
    expect(logs[0].id).toBe('n1')
  })

  it('takes the note from the file when the day here has none', () => {
    expect(join({}, { notes: 'Chapter 3' })[0].notes).toBe('Chapter 3')
  })

  it('keeps both notes when they differ, the one here first', () => {
    expect(join({ notes: 'Finished it' }, { notes: 'Chapter 3' })[0].notes).toBe(
      'Finished it\n\nChapter 3'
    )
  })

  it('keeps a note once when both say the same', () => {
    expect(join({ notes: 'Chapter 3' }, { notes: 'Chapter 3' })[0].notes).toBe('Chapter 3')
  })

  // Unticked here on purpose and kept for its note (toggleLog): an older backup that has it
  // done does not tick it again. The entries already here stay as they are.
  it('stays as done or not done as it is here', () => {
    expect(join({ completed: false, notes: 'Tired' }, {})[0].completed).toBe(false)
    expect(join({}, { completed: false })[0].completed).toBe(true)
  })

  // Not here at all, and twice in the file: nothing here to keep as it is.
  it('is done when either of two entries of it in the file is, and it is not here', () => {
    const logs = mergeData(
      [activity('a', 'Read')],
      [],
      [],
      [
        day('o1', 'a', '2026-10-01', { completed: false, notes: 'Tired' }),
        day('o2', 'a', '2026-10-01', { completed: true }),
      ]
    ).logs
    expect(logs).toHaveLength(1)
    expect(logs[0].completed).toBe(true)
    expect(logs[0].notes).toBe('Tired')
  })

  it('keeps the note here when the file has none', () => {
    expect(join({ notes: 'Finished it' }, {})[0].notes).toBe('Finished it')
  })

  it("takes the file's note when it already holds the one here", () => {
    expect(join({ notes: 'Chapter 3' }, { notes: 'Finished it\n\nChapter 3' })[0].notes).toBe(
      'Finished it\n\nChapter 3'
    )
  })

  // Only as a whole block: "run" is not in "long run".
  it('adds a note that is only part of a line of the one here', () => {
    expect(join({ notes: 'long run' }, { notes: 'run' })[0].notes).toBe('long run\n\nrun')
  })

  it('is the same for an activity matched by its id', () => {
    const logs = mergeData(
      [activity('a', 'Read')],
      [day('n1', 'a', '2026-10-01')],
      [activity('a', 'Read')],
      [day('o1', 'a', '2026-10-01', { notes: 'Chapter 3' })]
    ).logs
    expect(logs).toHaveLength(1)
    expect(logs[0].notes).toBe('Chapter 3')
  })
})

describe('a day whose id is already taken by another day', () => {
  // Two entries with one id break the lists' keys, so one of them used to be dropped,
  // with its day. It comes in under an id of its own instead.
  it('comes in under a new id instead of being dropped', () => {
    const result = mergeData(
      [activity('a', 'Read')],
      [day('log-1', 'a', '2026-03-01')],
      [],
      [day('log-1', 'a', '2026-03-02')]
    )
    expect(daysOf(result.logs, 'a')).toEqual(['2026-03-01', '2026-03-02'])
    expect(new Set(result.logs.map((l) => l.id)).size).toBe(2)
    expect(result.logs.find((l) => l.date === '2026-03-01')!.id).toBe('log-1')
  })
})

// Importing the same file again changes nothing the second time, or the third.
describe('the same file, imported again', () => {
  const here = [activity('new', 'Read')]
  const hereDays = [
    day('n1', 'new', '2026-10-01', { notes: 'Finished it' }),
    day('log-1', 'new', '2026-10-05'),
  ]
  const file = [activity('old', 'Read')]
  const fileDays = [
    day('o1', 'old', '2026-10-01', { notes: 'Chapter 3\n\nOn the train' }),
    // The same day twice in the file, with two notes.
    day('o2', 'old', '2026-10-02', { notes: 'Morning' }),
    day('o3', 'old', '2026-10-02', { notes: 'Evening' }),
    // An id already taken here, by another day: it comes in under a new id.
    day('log-1', 'old', '2026-10-03', { notes: 'Short' }),
  ]

  const again = (times: number) => {
    let activities = here
    let logs: ActivityLog[] = hereDays
    for (let i = 0; i < times; i++) {
      const merged = mergeData(activities, logs, file, fileDays)
      activities = merged.activities
      logs = merged.logs
    }
    return { activities, logs }
  }
  const shape = (logs: ActivityLog[]) =>
    logs.map((l) => `${l.activityId} ${l.date} ${l.completed} ${l.notes ?? ''}`).sort()

  it('is the same after two and three imports as after one', () => {
    const once = again(1)
    expect(shape(again(2).logs)).toEqual(shape(once.logs))
    expect(shape(again(3).logs)).toEqual(shape(once.logs))
    expect(again(3).activities).toEqual(once.activities)
  })

  it('is what one import should make', () => {
    expect(shape(again(1).logs)).toEqual([
      'new 2026-10-01 true Finished it\n\nChapter 3\n\nOn the train',
      'new 2026-10-02 true Morning\n\nEvening',
      'new 2026-10-03 true Short',
      'new 2026-10-05 true ',
    ])
  })
})

describe('what the merge says it did', () => {
  it('counts the notes it added to entries already here', () => {
    const result = mergeData(
      [activity('a', 'Read')],
      [day('n1', 'a', '2026-10-01'), day('n2', 'a', '2026-10-02', { notes: 'Same' })],
      [],
      [
        day('o1', 'a', '2026-10-01', { notes: 'New' }),
        day('o2', 'a', '2026-10-02', { notes: 'Same' }),
      ]
    )
    expect(result.notesAdded).toBe(1)
  })

  it('adds no note that would make one longer than an import takes', () => {
    const long = 'x'.repeat(99_990)
    const result = mergeData(
      [activity('a', 'Read')],
      [day('n1', 'a', '2026-10-01', { notes: long })],
      [],
      [day('o1', 'a', '2026-10-01', { notes: 'Another note' })]
    )
    expect(result.logs[0].notes).toBe(long)
    expect(result.notesAdded).toBe(0)
    expect(result.notesTooLong).toBe(1)
  })
})

// The app's activity was renamed: what the file calls "Books" is here as "Read", and the
// file's "Read" is another habit. The id says which is which, so the name joins nothing.
describe('an activity here whose id is in the file too', () => {
  it('is not joined by name with another of the file', () => {
    const result = mergeData(
      [activity('a', 'Read')],
      [day('n1', 'a', '2026-10-01')],
      [activity('a', 'Books'), activity('b', 'Read')],
      [day('o1', 'a', '2026-09-01'), day('o2', 'b', '2026-09-02')]
    )
    expect(result.activities.map((x) => x.id)).toEqual(['a', 'b'])
    expect(daysOf(result.logs, 'a')).toEqual(['2026-09-01', '2026-10-01'])
    expect(daysOf(result.logs, 'b')).toEqual(['2026-09-02'])
    expect(result.joinedByName).toBe(0)
  })
})

// Somebody who reinstalls makes the habit again today. The year counts each day's habits by
// when they were made, so joined it keeps the older of the two dates, or a past day with
// one of three done would show as all done.
describe('the date a joined activity was made', () => {
  const made = (id: string, name: string, createdAt: string): Activity => ({
    ...activity(id, name),
    createdAt,
  })
  const names = ['Read', 'Gym', 'Walk']
  const here = names.map((n, i) => made(`new${i}`, n, '2026-12-28T15:00:00.000Z'))
  const file = names.map((n, i) => made(`old${i}`, n, '2026-01-05T15:00:00.000Z'))
  const fileDays = [day('o1', 'old0', '2026-02-10')]

  it('is the older of the two, and the rest is the one here', () => {
    const { activities } = mergeData(here, [], file, fileDays)
    expect(activities.map((a) => [a.id, a.name, a.createdAt])).toEqual(
      names.map((n, i) => [`new${i}`, n, '2026-01-05T15:00:00.000Z'])
    )
  })

  it('keeps the one here when it is older', () => {
    const { activities } = mergeData(
      [made('new', 'Read', '2025-03-01T00:00:00.000Z')],
      [],
      [made('old', 'Read', '2026-01-05T00:00:00.000Z')],
      []
    )
    expect(activities[0].createdAt).toBe('2025-03-01T00:00:00.000Z')
  })

  // A string comparison says "2026-01-05T10:00:00+09:00" is later; it is earlier.
  it('is compared as an instant, not as text', () => {
    const { activities } = mergeData(
      [made('new', 'Read', '2026-01-05T02:00:00.000Z')],
      [],
      [made('old', 'Read', '2026-01-05T10:00:00+09:00')],
      []
    )
    expect(activities[0].createdAt).toBe('2026-01-05T10:00:00+09:00')
  })

  it('gives an old day the level it had in the backup, once or twice imported', () => {
    const level = (activities: Activity[], logs: ActivityLog[]) => {
      const done = logs.filter((l) => l.date === '2026-02-10' && l.completed).length
      return calculateHeatmapLevel(done, habitsThatExistedOn(activities)('2026-02-10', done))
    }
    const inTheBackup = level(file, fileDays)
    const once = mergeData(here, [], file, fileDays)
    const twice = mergeData(once.activities, once.logs, file, fileDays)
    expect(level(once.activities, once.logs)).toBe(inTheBackup)
    expect(level(twice.activities, twice.logs)).toBe(inTheBackup)
    expect(twice.activities).toEqual(once.activities)
  })
})

// Joined by name once, and renamed afterwards on either side (#195). The name no longer
// says it is the same activity, and the file's id was never kept here, but the file's
// entries are: they came in with the join under their own ids. Those say which activity
// here the file's one is, so its history is not added a second time as a new activity.
describe('an activity joined by name and renamed afterwards', () => {
  const days = (prefix: string, activityId: string, from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => {
      const n = from + i
      return day(`${prefix}${n}`, activityId, `2026-10-${String(n).padStart(2, '0')}`)
    })
  // The computer has an empty "Read"; the phone's "Read" has 20 days. Imported, they join.
  const phoneBefore = days('p', 'phone', 1, 20)
  const first = mergeData([activity('pc', 'Read')], [], [activity('phone', 'Read')], phoneBefore)

  it('starts joined: one "Read" with the 20 days', () => {
    expect(first.activities.map((a) => a.id)).toEqual(['pc'])
    expect(daysOf(first.logs, 'pc')).toHaveLength(20)
  })

  it('takes only the new days when the file renamed it', () => {
    // The phone renames it "Reading" and adds 7 days; the computer imports again.
    const phoneAfter = days('p', 'phone', 1, 27)
    const again = mergeData(
      first.activities,
      first.logs,
      [activity('phone', 'Reading')],
      phoneAfter
    )
    expect(again.activities.map((a) => [a.id, a.name])).toEqual([['pc', 'Read']])
    expect(daysOf(again.logs, 'pc')).toHaveLength(27)
    expect(again.logs).toHaveLength(27)
    expect(again.activitiesAdded).toBe(0)
    expect(again.entriesAdded).toBe(7)
    // Said as nothing joined by name: it was joined the first time.
    expect(again.joinedByName).toBe(0)
  })

  it('adds nothing when it was renamed here and the same file comes again', () => {
    const renamed = first.activities.map((a) => ({ ...a, name: 'Reading' }))
    const again = mergeData(renamed, first.logs, [activity('phone', 'Read')], phoneBefore)
    expect(again.activities).toEqual(renamed)
    expect(again.logs).toEqual(first.logs)
    expect(again.activitiesAdded).toBe(0)
    expect(again.entriesAdded).toBe(0)
  })

  // Renamed here and a new "Read" made: the file's "Read" is the one its entries are in,
  // not the new one that only shares the name now.
  it('goes by the entries before the name', () => {
    const renamed = first.activities.map((a) => ({ ...a, name: 'Reading' }))
    const again = mergeData(
      [...renamed, activity('fresh', 'Read')],
      first.logs,
      [activity('phone', 'Read')],
      days('p', 'phone', 1, 22)
    )
    expect(again.activities.map((a) => a.id)).toEqual(['pc', 'fresh'])
    expect(daysOf(again.logs, 'pc')).toHaveLength(22)
    expect(daysOf(again.logs, 'fresh')).toEqual([])
    expect(again.joinedByName).toBe(0)
  })

  it('is the same after two and three imports as after one', () => {
    const file = [activity('phone', 'Reading')]
    const phoneAfter = days('p', 'phone', 1, 27)
    const once = mergeData(first.activities, first.logs, file, phoneAfter)
    const twice = mergeData(once.activities, once.logs, file, phoneAfter)
    const thrice = mergeData(twice.activities, twice.logs, file, phoneAfter)
    expect(twice).toMatchObject({ activities: once.activities, logs: once.logs })
    expect(thrice).toMatchObject({ activities: once.activities, logs: once.logs })
    expect(twice.entriesAdded).toBe(0)
  })

  // An entry is the same one only with the same id on the same day.
  it('does not take an id on another day as the same entry', () => {
    const result = mergeData(
      [activity('a', 'Gym')],
      [day('x1', 'a', '2026-10-01')],
      [activity('b', 'Read')],
      [day('x1', 'b', '2026-10-02')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['a', 'b'])
    expect(daysOf(result.logs, 'b')).toEqual(['2026-10-02'])
  })

  // Entries of one activity of the file found under two here: which one cannot be told,
  // so it comes in as it always did.
  it('joins nothing when its entries here are under two activities', () => {
    const result = mergeData(
      [activity('a', 'Gym'), activity('b', 'Walk')],
      [day('x1', 'a', '2026-10-01'), day('x2', 'b', '2026-10-02')],
      [activity('c', 'Read')],
      [day('x1', 'c', '2026-10-01'), day('x2', 'c', '2026-10-02')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['a', 'b', 'c'])
  })

  // The same, with a name that settles it: not one of the two picked by its entries, but
  // the join by name, as before.
  it('joins by name when its entries here are under two activities', () => {
    const result = mergeData(
      [activity('a', 'Gym'), activity('b', 'Read')],
      [day('x1', 'a', '2026-10-01'), day('x2', 'b', '2026-10-02')],
      [activity('c', 'Read')],
      [day('x1', 'c', '2026-10-01'), day('x2', 'c', '2026-10-02'), day('x3', 'c', '2026-10-03')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['a', 'b'])
    expect(daysOf(result.logs, 'b')).toEqual(['2026-10-01', '2026-10-02', '2026-10-03'])
    expect(result.joinedByName).toBe(1)
  })

  // The file holds the activity here under its own id too: its entries belong to that one,
  // and the other of the file is another habit.
  it('joins nothing to an activity the file also has under its own id', () => {
    const result = mergeData(
      [activity('a', 'Read')],
      [day('x1', 'a', '2026-10-01')],
      [activity('a', 'Read'), activity('c', 'Books')],
      [day('x1', 'c', '2026-10-01')]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['a', 'c'])
  })
})

// One activity here, joined before with one of the file. The file has since renamed that one
// and made a new habit with the old name. Two habits of the file must not end up in one here:
// that cannot be undone, and it is worse than a copy too many. The entries say which one is
// the activity here; the name is only for what the entries have not taken.
describe('an activity here found by its entries, and another of the file with its name', () => {
  const here = [activity('h1', 'Read')]
  const hereDays = [day('l1', 'h1', '2026-02-01')]
  const renamed = activity('f1', 'Novels')
  const fresh = activity('f2', 'Read')
  const fileDays = [
    day('l1', 'f1', '2026-02-01'),
    day('l2', 'f1', '2026-02-02'),
    day('l3', 'f2', '2026-03-01'),
  ]

  it.each([
    ['the renamed one first', [renamed, fresh]],
    ['the new one first', [fresh, renamed]],
  ])('keeps them apart, with %s', (_, file) => {
    const result = mergeData(here, hereDays, file, fileDays)
    expect(result.activities.map((a) => a.id)).toEqual(['h1', 'f2'])
    expect(daysOf(result.logs, 'h1')).toEqual(['2026-02-01', '2026-02-02'])
    expect(daysOf(result.logs, 'f2')).toEqual(['2026-03-01'])
    expect(result.activitiesAdded).toBe(1)
    expect(result.entriesAdded).toBe(2)
    expect(result.joinedByName).toBe(0)
  })
})

// Two activities of the file whose entries are both under the same one here: they were put
// together before, and that cannot be told apart now. They both go on to it, as they are
// already together there; neither comes in again as a copy of what is here, and no third
// habit is added to it by name.
describe('two activities of the file found by their entries under one here', () => {
  it('both go to that one, and the name joins nothing else to it', () => {
    const result = mergeData(
      [activity('h1', 'Read')],
      [day('l1', 'h1', '2026-02-01'), day('l3', 'h1', '2026-03-01')],
      [activity('f1', 'Novels'), activity('f2', 'Poems'), activity('f3', 'Read')],
      [
        day('l1', 'f1', '2026-02-01'),
        day('l2', 'f1', '2026-02-02'),
        day('l3', 'f2', '2026-03-01'),
        day('l4', 'f2', '2026-03-02'),
        day('l5', 'f3', '2026-04-01'),
      ]
    )
    expect(result.activities.map((a) => a.id)).toEqual(['h1', 'f3'])
    expect(daysOf(result.logs, 'h1')).toEqual([
      '2026-02-01',
      '2026-02-02',
      '2026-03-01',
      '2026-03-02',
    ])
    expect(daysOf(result.logs, 'f3')).toEqual(['2026-04-01'])
    expect(result.activitiesAdded).toBe(1)
    expect(result.entriesAdded).toBe(3)
    expect(result.joinedByName).toBe(0)
  })
})
