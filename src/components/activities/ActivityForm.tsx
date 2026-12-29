import { useState, useCallback, useMemo, memo } from 'react'
import { Button, Checkbox, ColorPicker, Modal, TrashIcon } from '../ui'
import { ACTIVITY_COLORS, firstFreeColor } from '../../lib/colors'
import { useCalendarStore } from '../../store'
import { useToday } from '../../lib/today'
import type { Activity } from '../../types'
import { LONGEST_NAME } from '../../lib/limits'
import { isValidDateFormat } from '../../lib/recordShape'

interface ActivityFormProps {
  isOpen: boolean
  onClose: () => void
  activity?: Activity
  /**
   * Asks before deleting the activity being edited. Where there is a touch screen the row
   * shows only its pencil, so the name keeps the room of the bin, and this is the way to
   * delete: the same question and the same Undo as the bin.
   */
  onDelete?: (id: string) => void
}

/**
 * The submit button lives in the modal's pinned footer, which is outside the form
 * element, so it is tied back to it with the form attribute. Without this the button
 * renders fine and does nothing, which is how four tests caught it.
 */
const FORM_ID = 'activity-form'

/** What an open form with no activity was opened for: making a new one. Not an id. */
const NEW_ACTIVITY = '<new>'

export const ActivityForm = memo(function ActivityForm({
  isOpen,
  onClose,
  activity,
  onDelete,
}: ActivityFormProps) {
  const [name, setName] = useState('')
  // Only what the person picked. Until they pick, the form shows the activity's own color,
  // or for a new one the first color nobody wears yet, worked out as it is drawn.
  const [pickedColor, setPickedColor] = useState<string | null>(null)
  const [logForDate, setLogForDate] = useState(false)
  // The app's day and not the clock's. Opened just after midnight while the new day is
  // still waiting, the form would otherwise offer tomorrow beside a calendar on today, and
  // a habit logged from it would land on a day the screen is not showing.
  const today = useToday()
  const [selectedDate, setSelectedDate] = useState(today)

  // Use individual selectors to prevent over-subscription
  const activities = useCalendarStore((state) => state.activities)

  // The colors other activities already wear. The one being edited is left out, so its
  // own color is not reported back to it as taken.
  const colorsInUse = useMemo(
    () => activities.filter((a) => a.id !== activity?.id).map((a) => a.color),
    [activities, activity?.id]
  )

  // Painted with the same rule the store uses when it is not handed a color, over the same
  // activities, so a new activity is saved in the color it was shown in without the form
  // passing it on: the store is the one place that decides.
  const color = pickedColor ?? activity?.color ?? firstFreeColor(colorsInUse)

  // Fill the form in each time it opens, or opens onto another activity. Done while
  // rendering rather than in an effect, so the first frame of an open form is already
  // right. Keyed on the activity's id: never on the list of activities, and not on the
  // activity object either, so neither another activity changing nor this one coming
  // back as a new object counts as opening the form again and wipes what was typed.
  // Nothing is reset on the way out, so the form does not empty itself while the dialog
  // is still leaving.
  const openedFor = isOpen ? (activity?.id ?? NEW_ACTIVITY) : null
  const [filledFor, setFilledFor] = useState<string | null>(null)
  if (openedFor !== filledFor) {
    setFilledFor(openedFor)
    if (openedFor !== null) {
      setName(activity?.name || '')
      setPickedColor(null)
      // The first activity is made to be done today, so it opens logged on today: in
      // sight, and one tick away from not. From the second on, as it always was.
      setLogForDate(!activity && activities.length === 0)
      setSelectedDate(today)
    }
  }

  const addActivity = useCalendarStore((state) => state.addActivity)
  const updateActivity = useCalendarStore((state) => state.updateActivity)
  const toggleLog = useCalendarStore((state) => state.toggleLog)

  const isEditing = Boolean(activity)
  // The date field can be emptied (Chrome and Android put a button for it) or given a year
  // typed as 26 or with five digits. None of those is a day Daylo can keep, and a log on
  // one used to stop Daylo from opening its data, so the form waits for a real one. The
  // same rule a stored log is read with.
  const dateIsWrong = !isEditing && logForDate && !isValidDateFormat(selectedDate)

  const handleSubmit = useCallback(
    (e: React.FormEvent): void => {
      e.preventDefault()
      if (!name.trim() || dateIsWrong) return

      if (isEditing && activity) {
        updateActivity(activity.id, { name: name.trim(), color })
      } else {
        // The color only if somebody picked one; otherwise the store gives it the free
        // one, which is what the form has been showing.
        addActivity(name.trim(), pickedColor ?? undefined)

        // If logForDate is enabled, log for the selected date. Except a day after today
        // (#211): the activity is made and the day is left as it is, as on that day's
        // sheet. Compared as text: both are YYYY-MM-DD, and today is the app's day.
        if (logForDate && selectedDate <= today) {
          // Get the newly created activity (it's the last one in the array after addActivity)
          const newActivity = useCalendarStore.getState().activities.at(-1)
          if (newActivity) {
            toggleLog(newActivity.id, selectedDate)
          }
        }
      }

      // Don't reset state here: it is filled in again when the modal reopens
      // Resetting before onClose causes a flash of "New Activity" during exit animation
      onClose()
    },
    [
      name,
      dateIsWrong,
      color,
      pickedColor,
      isEditing,
      activity,
      logForDate,
      selectedDate,
      today,
      addActivity,
      updateActivity,
      toggleLog,
      onClose,
    ]
  )

  const handleClose = useCallback((): void => {
    // Don't reset state here: it is filled in again when the modal reopens
    onClose()
  }, [onClose])

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={activity ? 'Edit Activity' : 'New Activity'}
      data-testid="activity-form-modal"
      // New, the name field takes the focus by itself (its autoFocus); editing, the dialog.
      takeFocus={isEditing}
      footer={
        <div className="flex justify-end gap-3">
          <Button type="button" variant="ghost" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={FORM_ID}
            disabled={!name.trim() || dateIsWrong}
            data-testid="activity-form-submit"
          >
            {/* A day after today is not logged (#211), so the button does not say Log. */}
            {isEditing
              ? 'Save Changes'
              : logForDate && selectedDate <= today
                ? 'Create & Log'
                : 'Create Activity'}
          </Button>
        </div>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit}>
        <div className="mb-4">
          <label htmlFor="activity-name" className="block text-sm font-medium text-gray-700 mb-1">
            Activity Name
          </label>
          <input
            id="activity-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Exercise, Read, Meditate"
            // The same number an import will take back, enforced where somebody can see it
            // happen. It used to be checked only on the way in, which is the one direction
            // where it could not help: a name long enough to be refused could only exist
            // because this form had allowed it, and refusing it there threw out the whole
            // backup rather than the name.
            maxLength={LONGEST_NAME}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent min-h-[44px] sm:min-h-0"
            autoFocus={!isEditing}
            data-testid="activity-name-input"
          />
        </div>

        <ColorPicker
          value={color}
          onChange={setPickedColor}
          colors={ACTIVITY_COLORS}
          colorsInUse={colorsInUse}
          label="Color"
          size="md"
          className="mb-4"
          autoCollapse
        />

        {/* Only where the row has no bin: with a mouse the bin is on the row, as it was. */}
        {activity && onDelete && (
          <button
            type="button"
            onClick={() => onDelete(activity.id)}
            className="no-touch:hidden -mx-1 px-1 inline-flex items-center gap-2 rounded-lg min-h-[44px] text-sm font-medium text-red-600 active:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
            data-testid="activity-form-delete"
          >
            <TrashIcon className="w-4 h-4" aria-hidden="true" />
            Delete activity
          </button>
        )}

        {/* Date logging section - only show when creating new activity */}
        {!isEditing && (
          <div className="mb-4">
            <div className="flex items-center gap-2 mb-2 min-h-[44px] sm:min-h-0">
              <Checkbox
                id="log-for-date"
                checked={logForDate}
                onChange={(e) => setLogForDate(e.target.checked)}
                data-testid="log-for-date-checkbox"
              />
              <label htmlFor="log-for-date" className="text-sm font-medium text-gray-700">
                Also log for a date
              </label>
            </div>

            {logForDate && (
              <div className="mt-2">
                <label
                  htmlFor="selected-date"
                  className="block text-sm font-medium text-gray-700 mb-1"
                >
                  Date
                </label>
                <input
                  id="selected-date"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  required
                  aria-invalid={dateIsWrong}
                  aria-describedby={dateIsWrong ? 'selected-date-problem' : undefined}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent min-h-[44px] sm:min-h-0"
                  data-testid="selected-date-input"
                />
                {dateIsWrong && (
                  <p
                    id="selected-date-problem"
                    className="mt-1 text-sm text-red-600"
                    data-testid="selected-date-problem"
                  >
                    Pick a date to log it on, or untick the box.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </form>
    </Modal>
  )
})
