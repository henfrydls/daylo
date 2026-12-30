import { useState, useCallback, useEffect, useLayoutEffect, useRef, memo } from 'react'
import { Button, ConfirmDialog, PencilIcon, TrashIcon } from '../ui'
import { ActivityForm } from './ActivityForm'
import { useCalendarStore, placeFor } from '../../store'
import { useUndoDelete } from '../../store/undoDelete'
import { useMediaQuery } from '../../hooks'
import { count } from '../../lib/plural'
import { giveFocusBack } from '../../lib/quietFocus'
import type { Activity } from '../../types'
import { useShallow } from 'zustand/react/shallow'

/** What the question before deleting says: the activity by its name, and its days. */
interface Asked {
  id: string
  name: string
  days: number
}

/** Where the focus goes after a commit that took away the button holding it. */
type FocusNext = { to: 'undo'; id: string } | { to: 'row'; id: string } | { to: 'add' } | null

/**
 * A deleted activity, in the place it had, for as long as it can be put back (#208). Its
 * row is the news: no toast, which on a phone covered the round button and cut the name
 * short. Same height as the row it was, so nothing moves under the finger until it goes.
 */
function GoneRow({
  activity,
  onUndo,
  onGone,
}: {
  activity: Activity
  onUndo: () => void
  /** Told as it leaves the page, with whether it held the focus then. */
  onGone: (id: string, hadFocus: boolean) => void
}) {
  const undoRef = useRef<HTMLButtonElement>(null)
  const goneRef = useRef(onGone)
  useLayoutEffect(() => {
    goneRef.current = onGone
  })
  // A layout effect's cleanup runs while the row is still on the page, so whether Undo
  // held the focus can still be read; once it is gone the focus is on <body> either way.
  useLayoutEffect(() => {
    const undo = undoRef.current
    return () => goneRef.current(activity.id, undo !== null && undo === document.activeElement)
    // The id of a row never changes: it is the row's key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <li
      className="flex items-center justify-between gap-3 touch:gap-0 p-2 sm:p-3 rounded-lg bg-gray-50"
      data-testid="activity-gone"
      data-activity-id={activity.id}
    >
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
        <div
          className="w-4 h-4 rounded-full flex-shrink-0 border-2 border-dashed border-gray-300"
          aria-hidden="true"
        />
        {/* Struck through for whoever is looking; "deleted" for whoever is listening. */}
        {/* On two lines where the living row has them, so it keeps that row's height too. */}
        <span className="min-w-0 truncate touch:whitespace-normal touch:text-balance touch:break-words touch:line-clamp-2 text-sm sm:text-base font-medium text-gray-500 line-through">
          {activity.name}
        </span>
        <span className="sr-only"> deleted</span>
      </div>
      <button
        ref={undoRef}
        type="button"
        onClick={onUndo}
        // What it undoes, after the word it shows, so a voice control saying "Undo" still
        // finds it. The focus lands here after Delete, and "Undo" alone said nothing.
        // Where there is a touch screen, the room of the pencil it replaces: 44 by 44, not at
        // least 44 (with some fonts the word and its padding are a little wider), and nothing
        // between it and the name, so the name breaks where it did and the two rows are the
        // same height. Smaller only with a mouse, where the row's buttons are too: 32 high,
        // pulled 4 into the padding above and below, so it takes the 24 of the name's line
        // and the row keeps its 48. At 32 it made the row 56, and everything under it moved.
        aria-label={`Undo deleting ${activity.name}`}
        className="shrink-0 rounded-lg px-2 touch:px-0 touch:w-11 text-sm font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 min-h-[44px] sm:no-touch:min-h-[32px] sm:no-touch:-my-1"
        data-testid="activity-undo"
      >
        Undo
      </button>
    </li>
  )
}

/** The row's bin where it is shown; on a touch screen it is not, and the pencil is. */
function rowButton(list: HTMLElement | null, id: string) {
  const row = list?.querySelector<HTMLElement>(`[data-activity-id="${id}"]`)
  const bin = row?.querySelector<HTMLElement>('[data-testid="activity-delete"]')
  return bin && getComputedStyle(bin).display !== 'none'
    ? bin
    : row?.querySelector<HTMLElement>('[data-testid="activity-edit"]')
}

export const ActivityList = memo(function ActivityList() {
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const maxVisible = isDesktop ? 8 : 5
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [editingActivity, setEditingActivity] = useState<Activity | undefined>()
  // Kept past the answer, so the words do not change while the dialog is leaving.
  const [asked, setAsked] = useState<Asked | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)

  // Use individual selectors to prevent over-subscription
  const activities = useCalendarStore(useShallow((state) => state.activities))
  const pending = useUndoDelete(useShallow((state) => state.pending))
  const removeWithUndo = useUndoDelete((state) => state.remove)
  const undo = useUndoDelete((state) => state.undo)

  const listRef = useRef<HTMLUListElement>(null)
  const addRef = useRef<HTMLButtonElement>(null)
  const focusNext = useRef<FocusNext>(null)
  // After every commit, and not on a dependency: the button to go to is drawn in the same
  // commit that takes away the one that had the focus. Effects run after the trap of the
  // closing question has given the focus back, so this has the last word.
  useEffect(() => {
    const next = focusNext.current
    if (next === null) return
    focusNext.current = null
    const target =
      next.to === 'add'
        ? addRef.current
        : next.to === 'undo'
          ? listRef.current?.querySelector<HTMLElement>(
              `[data-activity-id="${next.id}"] [data-testid="activity-undo"]`
            )
          : rowButton(listRef.current, next.id)
    if (target) giveFocusBack(target)
  })

  const handleEdit = useCallback((activity: Activity) => {
    setEditingActivity(activity)
    setIsFormOpen(true)
  }, [])

  const handleCloseForm = useCallback(() => {
    setIsFormOpen(false)
    // Don't clear editingActivity here — it causes a flash of "New Activity"
    // during the exit animation. It gets cleared when "+ Add" is clicked.
  }, [])

  const handleDeleteClick = useCallback((id: string) => {
    const { activities, logs } = useCalendarStore.getState()
    // Days, not records: an old import can leave two records for one day.
    const days = new Set(logs.filter((l) => l.activityId === id && l.completed).map((l) => l.date))
      .size
    setAsked({ id, name: activities.find((a) => a.id === id)?.name ?? '', days })
    setDeleteOpen(true)
  }, [])

  const handleConfirmDelete = useCallback(() => {
    if (asked === null) return
    // Deleted now and saved now, as before. What is new is the way back for a few seconds,
    // offered on the row itself, and the focus goes there: the bin that was pressed is gone.
    if (removeWithUndo(asked.id) !== null) focusNext.current = { to: 'undo', id: asked.id }
    // Asked from the form that edits it, on a touch screen: the form goes with it.
    setIsFormOpen(false)
  }, [asked, removeWithUndo])

  const handleCloseDeleteConfirm = useCallback(() => {
    setDeleteOpen(false)
  }, [])

  const handleUndo = useCallback((id: string) => undo(id), [undo])

  // The struck row has left the page. If Undo held the focus it must go somewhere rather
  // than fall to the page: to the row that came back, whether Undo or Ctrl+Z brought it,
  // or to "+ Add", which is always there, if its time ran out.
  const handleGone = useCallback((id: string, hadFocus: boolean) => {
    if (!hadFocus || focusNext.current !== null) return
    const back = useCalendarStore.getState().activities.some((a) => a.id === id)
    focusNext.current = back ? { to: 'row', id } : { to: 'add' }
  }, [])

  // The list as it was, with the rows just deleted still in their places.
  type Row = { gone: boolean; activity: Activity }
  const rows: Row[] = activities.map((activity) => ({ gone: false, activity }))
  for (const removed of pending) {
    const at = placeFor(
      removed,
      rows.map((r) => r.activity.id)
    )
    rows.splice(at, 0, { gone: true, activity: removed.activity })
  }
  // Folded, the cut counts living activities only. A struck row stands where it was, and
  // counted it would push a living one out of sight, and with five left take away the
  // button that shows the rest.
  let shown = rows
  if (!showAll) {
    let living = 0
    shown = rows.filter((row) => (row.gone ? living < maxVisible : ++living <= maxVisible))
  }

  // Said out loud: the toast this replaces was an alert, and a struck row is not news to
  // somebody who cannot see it. A region in the page from the start, because one that
  // arrives with its words is one most screen readers do not read.
  const said = useUndoDelete((state) => state.said)
  const words =
    said === null
      ? ''
      : said.kind === 'deleted'
        ? `${said.activity.name} deleted.`
        : `${said.activity.name} is back.`
  // Every other turn ends in a no-break space, which nobody hears and which makes the same
  // words new to the region (see Said.turn).
  const saying = said !== null && said.turn % 2 === 0 ? `${words}\u00a0` : words

  const daysGo =
    asked === null
      ? ''
      : asked.days === 0
        ? 'It has no logged days.'
        : `Its ${count(asked.days, 'logged day', 'logged days')} will be deleted too.`

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-3 sm:p-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base sm:text-lg font-semibold text-gray-900">Activities</h2>
        {/* Grey while there is nothing yet: the green to press then is the door on the
            calendar, and two greens are two things to choose between. */}
        <Button
          ref={addRef}
          size="sm"
          variant={activities.length === 0 ? 'secondary' : 'primary'}
          onClick={() => {
            setEditingActivity(undefined)
            setIsFormOpen(true)
          }}
          data-testid="add-activity-button"
        >
          + Add
        </Button>
      </div>

      {rows.length === 0 ? (
        // Below lg this panel is a sheet from the bottom edge, and toasts come up in that
        // corner: pb-24 keeps the words above them. In the desktop sidebar they are nowhere
        // near.
        <p
          className="text-gray-500 text-sm text-center pt-8 pb-24 lg:pb-8"
          data-testid="activity-list-empty"
        >
          No activities yet.
        </p>
      ) : (
        <ul ref={listRef} className="space-y-2" role="list" aria-label="Activities list">
          {shown.map(({ gone, activity }, index) =>
            gone ? (
              <GoneRow
                key={`gone-${activity.id}`}
                activity={activity}
                onUndo={() => handleUndo(activity.id)}
                onGone={handleGone}
              />
            ) : (
              <li
                key={activity.id}
                className="relative flex items-center justify-between p-2 sm:p-3 rounded-lg hover:bg-gray-50 has-focus-visible:bg-gray-50 transition-colors group"
                style={{
                  animation: 'view-fade 200ms var(--ease-emphasized-decel) both',
                  animationDelay: `${index * 30}ms`,
                }}
                data-testid="activity-item"
                data-activity-id={activity.id}
              >
                <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                  {/* forced-color-adjust-none: in Windows' high contrast the dot took the
                      system's background, and nothing said which colour is whose. */}
                  <div
                    className="w-4 h-4 rounded-full flex-shrink-0 forced-color-adjust-none"
                    style={{ backgroundColor: activity.color }}
                    aria-hidden="true"
                  />
                  {/* The whole name on hover, for one long enough to be cut anyway. A finger
                      cannot hover, and its row is already as tall as its button: there a
                      long name goes on to a second line instead. */}
                  <span
                    className="text-gray-900 font-medium text-sm sm:text-base truncate touch:whitespace-normal touch:text-balance touch:break-words touch:line-clamp-2"
                    title={activity.name}
                  >
                    {activity.name}
                  </span>
                </div>
                {/* On a phone and wherever there is a touch screen, as on a tablet or a touch
                    laptop, one button is shown, the pencil, which keeps its own place and a
                    finger's size; deleting is in the form it opens (#333). On a computer
                    without one, edit and delete are both there, hover-only from sm: they sit
                    over the end of the row on a fade of the row's hover color instead of
                    keeping their width, so a name has the whole row while nothing is hovered
                    (#216). Hidden for a finger, they were invisible and still took a tap, over
                    the end of the name. */}
                <div className="flex items-center gap-1 opacity-100 sm:no-touch:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity flex-shrink-0 sm:no-touch:absolute sm:no-touch:inset-y-0 sm:no-touch:right-0 sm:no-touch:rounded-r-lg sm:no-touch:pr-3 sm:no-touch:pl-8 sm:no-touch:bg-linear-to-l sm:no-touch:from-gray-50 sm:no-touch:from-70% sm:no-touch:to-transparent">
                  <button
                    onClick={() => handleEdit(activity)}
                    className="p-2.5 sm:no-touch:p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus:opacity-100 min-h-[44px] min-w-[44px] sm:no-touch:min-h-0 sm:no-touch:min-w-0 flex items-center justify-center"
                    aria-label={`Edit ${activity.name}`}
                    data-testid="activity-edit"
                  >
                    <PencilIcon className="w-4 h-4" />
                  </button>
                  {/* Only with a mouse. Where there is a touch screen the pencil is the one
                      button on the row, so the name keeps the room of this one, and
                      deleting is in the form the pencil opens. */}
                  <button
                    onClick={() => handleDeleteClick(activity.id)}
                    className="p-2.5 sm:no-touch:p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus:opacity-100 min-h-[44px] min-w-[44px] sm:no-touch:min-h-0 sm:no-touch:min-w-0 hidden no-touch:flex items-center justify-center"
                    aria-label={`Delete ${activity.name}`}
                    data-testid="activity-delete"
                  >
                    <TrashIcon className="w-4 h-4" />
                  </button>
                </div>
              </li>
            )
          )}
        </ul>
      )}

      <p className="sr-only" aria-live="polite" data-testid="activity-list-said">
        {saying}
      </p>

      {activities.length > maxVisible && (
        <button
          onClick={() => setShowAll((prev) => !prev)}
          className="w-full min-h-[44px] mt-2 text-sm font-medium text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          data-testid="show-more-button"
        >
          {showAll ? 'Show less' : `Show all (${activities.length})`}
        </button>
      )}

      <ActivityForm
        isOpen={isFormOpen}
        onClose={handleCloseForm}
        activity={editingActivity}
        onDelete={handleDeleteClick}
      />

      <ConfirmDialog
        isOpen={deleteOpen}
        onClose={handleCloseDeleteConfirm}
        onConfirm={handleConfirmDelete}
        title={asked === null ? 'Delete activity' : `Delete "${asked.name}"?`}
        message={daysGo}
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
        data-testid="delete-activity-confirm"
      />
    </div>
  )
})
