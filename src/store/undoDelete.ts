import { create } from 'zustand'
import { useCalendarStore, type RemovedActivity } from './index'
import { earliest, oldestDone } from '../lib/firstDay'
import type { Activity } from '../types'

/**
 * The activities deleted a moment ago, for as long as Undo is offered (#208).
 *
 * Memory only, on purpose. The deletion itself is real and is saved at once, as it always
 * was: the question named the activity and counted its days before anybody said yes. What
 * is kept here is the way back for the next few seconds, so closing Daylo in those seconds
 * leaves the deletion as it is, and nothing new is written to disk.
 */

/** How long Undo is offered. */
export const UNDO_FOR = 8000

/** The last thing that happened here, for the list to say out loud and to place the focus. */
export interface Said {
  kind: 'deleted' | 'back'
  activity: Activity
  /**
   * Counts up with every one. A live region says nothing when its words do not change, and
   * two activities with the same name deleted one after the other are the same words.
   */
  turn: number
}

interface UndoDeleteState {
  pending: RemovedActivity[]
  said: Said | null
  /** Deletes it, and remembers what went. Null when there is no such activity. */
  remove: (id: string) => RemovedActivity | null
  /** Puts it back, while it can still be put back. */
  undo: (id: string) => void
  /** Drops every way back at once; the deletions stand. */
  clear: () => void
}

/**
 * Each deletion's own clock, keyed by what it removed rather than by the activity's id: an
 * activity deleted, put back and deleted again within the time has two clocks, and the
 * first one running out must not take the second deletion's Undo with it.
 */
const clocks = new Map<RemovedActivity, ReturnType<typeof setTimeout>>()

/**
 * The first day kept as it stands without any deletion still waiting: what it was before
 * the oldest of them, and since then every deletion whose time ran out, which stands for
 * good and so does the day it kept. Each waiting deletion adds its own oldest day on top
 * (deleteActivity). Putting one back is then this, with the others still waiting, and no
 * single deletion's before-and-after can say that once two have overlapped.
 */
let standing: string | null = null

const keptWith = (deletions: RemovedActivity[]) =>
  earliest(standing, ...deletions.map((d) => oldestDone(d.logs)))

export const useUndoDelete = create<UndoDeleteState>((set, get) => {
  const drop = (removed: RemovedActivity) => {
    clearTimeout(clocks.get(removed))
    clocks.delete(removed)
    set((state) => ({ pending: state.pending.filter((r) => r !== removed) }))
  }

  const expire = (removed: RemovedActivity) => {
    standing = earliest(standing, oldestDone(removed.logs))
    drop(removed)
  }

  return {
    pending: [],
    said: null,

    remove: (id) => {
      const before = useCalendarStore.getState()
      const index = before.activities.findIndex((a) => a.id === id)
      if (index === -1) return null
      // Again from what is there now when nothing is waiting, or when something other than
      // these deletions has moved it since (an import that replaces everything): then what
      // stands is what that left, and the deletions before it are part of it.
      const waiting = get().pending
      if (waiting.length === 0 || before.firstDayKept !== keptWith(waiting)) {
        standing = before.firstDayKept
      }
      before.deleteActivity(id)
      const removed: RemovedActivity = {
        activity: before.activities[index],
        after: before.activities.slice(index + 1).map((a) => a.id),
        before: before.activities
          .slice(0, index)
          .map((a) => a.id)
          .reverse(),
        logs: before.logs.filter((l) => l.activityId === id),
      }
      clocks.set(
        removed,
        setTimeout(() => expire(removed), UNDO_FOR)
      )
      set((state) => ({
        pending: [...state.pending, removed],
        said: { kind: 'deleted', activity: removed.activity, turn: (state.said?.turn ?? 0) + 1 },
      }))
      return removed
    },

    undo: (id) => {
      const removed = get().pending.find((r) => r.activity.id === id)
      if (removed === undefined) return
      const { pending } = get()
      useCalendarStore.getState().restoreActivity(removed, {
        from: keptWith(pending),
        to: keptWith(pending.filter((r) => r !== removed)),
      })
      drop(removed)
      set((state) => ({
        said: { kind: 'back', activity: removed.activity, turn: (state.said?.turn ?? 0) + 1 },
      }))
    },

    clear: () => {
      for (const clock of clocks.values()) clearTimeout(clock)
      clocks.clear()
      standing = null
      set({ pending: [], said: null })
    },
  }
})

/**
 * Ctrl+Z, or Cmd+Z on a Mac, undoes the last deletion while it can still be undone. Not
 * while somebody is writing in a field, where the same keys undo what they typed. Listened
 * for once, here, and not by the list: there are two lists on some screens, and two
 * listeners would undo two deletions with one press.
 */
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey)) return
    if (event.shiftKey || event.altKey || event.defaultPrevented) return
    const target = event.target
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || target.matches('input, textarea, select'))
    ) {
      return
    }
    const { pending, undo } = useUndoDelete.getState()
    const last = pending[pending.length - 1]
    if (last === undefined) return
    event.preventDefault()
    undo(last.activity.id)
  })
}
