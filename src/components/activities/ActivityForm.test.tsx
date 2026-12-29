import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ActivityForm } from './ActivityForm'
import { useCalendarStore } from '../../store'
import { ACTIVITY_COLORS } from '../../lib/colors'
import type { Activity } from '../../types'
import { formatDate } from '../../lib/dates'

// Mock the store
vi.mock('../../store', () => ({
  useCalendarStore: vi.fn(),
}))

const mockAddActivity = vi.fn()
const mockUpdateActivity = vi.fn()
const mockToggleLog = vi.fn()

const mockActivity: Activity = {
  id: 'test-id-1',
  name: 'Test Activity',
  color: '#3B82F6',
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
}

/** The store as the form sees it, with these activities already made. */
function storeWith(activities: Activity[]) {
  const mockStore = vi.mocked(useCalendarStore)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mockStore.mockImplementation((selector?: (state: any) => any) => {
    const state = {
      addActivity: mockAddActivity,
      updateActivity: mockUpdateActivity,
      toggleLog: mockToggleLog,
      activities,
    }
    if (typeof selector === 'function') {
      return selector(state)
    }
    return state
  })
}

describe('ActivityForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    // Setup default store mock. One activity already exists, so the form is the ordinary
    // one; the first activity's form is tested on its own below.
    const mockStore = vi.mocked(useCalendarStore)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockStore.mockImplementation((selector?: (state: any) => any) => {
      const state = {
        addActivity: mockAddActivity,
        updateActivity: mockUpdateActivity,
        toggleLog: mockToggleLog,
        activities: [{ ...mockActivity, id: 'existing', color: '#EC4899' }],
      }
      if (typeof selector === 'function') {
        return selector(state)
      }
      return state
    })

    // Mock getState for the toggleLog functionality
    ;(useCalendarStore as unknown as { getState: () => { activities: Activity[] } }).getState =
      () => ({
        activities: [{ ...mockActivity, id: 'new-activity-id' }],
      })
  })

  describe('Rendering', () => {
    it('should not render when isOpen is false', () => {
      render(<ActivityForm isOpen={false} onClose={() => {}} />)
      expect(screen.queryByText('New Activity')).not.toBeInTheDocument()
    })

    it('should render in create mode when no activity prop is provided', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      expect(screen.getByText('New Activity')).toBeInTheDocument()
      expect(screen.getByTestId('activity-name-input')).toHaveValue('')
      expect(screen.getByTestId('activity-form-submit')).toHaveTextContent('Create Activity')
    })

    it('should render in edit mode when activity prop is provided', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} activity={mockActivity} />)

      expect(screen.getByText('Edit Activity')).toBeInTheDocument()
      expect(screen.getByTestId('activity-name-input')).toHaveValue('Test Activity')
      expect(screen.getByTestId('activity-form-submit')).toHaveTextContent('Save Changes')
    })

    // Opened from the pencil beside an activity, it left the focus on the pencil, behind
    // the dialog (#246). New, its name field takes it by itself.
    it('takes the focus into the dialog in edit mode', async () => {
      const { rerender } = render(
        <ActivityForm isOpen={false} onClose={() => {}} activity={mockActivity} />
      )

      rerender(<ActivityForm isOpen onClose={() => {}} activity={mockActivity} />)

      // To the dialog itself, which says "Edit Activity", rather than somewhere inside it.
      // It used to accept any control inside, which was the close button.
      await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus())
    })

    it('should not show date logging section in edit mode', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} activity={mockActivity} />)

      expect(screen.queryByTestId('log-for-date-checkbox')).not.toBeInTheDocument()
    })

    it('should show date logging section in create mode', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      expect(screen.getByTestId('log-for-date-checkbox')).toBeInTheDocument()
    })
  })

  describe('Name Input', () => {
    it('should update name when typing', async () => {
      const user = userEvent.setup()
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      const input = screen.getByTestId('activity-name-input')
      await user.type(input, 'New Habit')

      expect(input).toHaveValue('New Habit')
    })

    it('should clear name input when creating new activity', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(<ActivityForm isOpen={true} onClose={onClose} />)

      const input = screen.getByTestId('activity-name-input')
      await user.type(input, 'Exercise')

      expect(input).toHaveValue('Exercise')
    })

    it('should populate name from activity prop in edit mode', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} activity={mockActivity} />)

      expect(screen.getByTestId('activity-name-input')).toHaveValue('Test Activity')
    })
  })

  describe('Color Selection', () => {
    it('should render color picker with all activity colors', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      // Check that the color fieldset exists
      expect(screen.getByRole('radiogroup', { name: /select color/i })).toBeInTheDocument()

      // Check that all color buttons are rendered
      const colorButtons = screen.getAllByTestId('color-option')
      expect(colorButtons.length).toBe(ACTIVITY_COLORS.length)
    })

    it('should allow selecting a different color', async () => {
      const user = userEvent.setup()
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      // Find the Blue color button by aria-label
      const blueColorButton = screen.getByLabelText('Blue color')
      await user.click(blueColorButton)

      // The button should now be pressed
      expect(blueColorButton).toHaveAttribute('aria-checked', 'true')
    })

    it('hands over a color somebody picked', async () => {
      const user = userEvent.setup()
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      await user.type(screen.getByTestId('activity-name-input'), 'Swim')
      await user.click(screen.getByLabelText('Purple color'))
      await user.click(screen.getByTestId('activity-form-submit'))

      expect(mockAddActivity).toHaveBeenCalledWith('Swim', '#8B5CF6')
    })

    it('should preselect color from activity prop in edit mode', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} activity={mockActivity} />)

      // Blue is the color of mockActivity (#3B82F6)
      const blueColorButton = screen.getByLabelText('Blue color')
      expect(blueColorButton).toHaveAttribute('aria-checked', 'true')
    })

    describe('with a green activity already made', () => {
      const green: Activity = { ...mockActivity, id: 'green-id', name: 'Run', color: '#10B981' }

      beforeEach(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        vi.mocked(useCalendarStore).mockImplementation((selector?: (state: any) => any) => {
          const state = {
            addActivity: mockAddActivity,
            updateActivity: mockUpdateActivity,
            toggleLog: mockToggleLog,
            activities: [green],
          }
          return typeof selector === 'function' ? selector(state) : state
        })
      })

      // Activities made without touching the picker all came out the same green, and
      // their dots in the month could not be told apart.
      it('starts a new activity on the first color nobody wears yet', async () => {
        const user = userEvent.setup()
        render(<ActivityForm isOpen={true} onClose={() => {}} />)

        expect(screen.getByLabelText('Blue color')).toHaveAttribute('aria-checked', 'true')

        await user.type(screen.getByTestId('activity-name-input'), 'Read')
        await user.click(screen.getByTestId('activity-form-submit'))

        // The color it shows is not handed over: unless somebody picks one, the store
        // decides, with the same rule the form painted with. The real store's choice is
        // checked in ActivityForm.firstFrame.test.tsx.
        expect(mockAddActivity).toHaveBeenCalledWith('Read', undefined)
      })

      it('keeps the color of an activity being edited, even one another activity shares', () => {
        const twin: Activity = { ...green, id: 'twin-id', name: 'Walk' }
        render(<ActivityForm isOpen={true} onClose={() => {}} activity={twin} />)

        expect(screen.getByLabelText('Green color')).toHaveAttribute('aria-checked', 'true')
      })
    })
  })

  describe('Form Submission', () => {
    it('should call addActivity when creating new activity', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(<ActivityForm isOpen={true} onClose={onClose} />)

      const input = screen.getByTestId('activity-name-input')
      await user.type(input, 'New Exercise')

      const submitButton = screen.getByTestId('activity-form-submit')
      await user.click(submitButton)

      expect(mockAddActivity).toHaveBeenCalledWith('New Exercise', undefined)
      expect(onClose).toHaveBeenCalled()
    })

    it('should call updateActivity when editing existing activity', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(<ActivityForm isOpen={true} onClose={onClose} activity={mockActivity} />)

      const input = screen.getByTestId('activity-name-input')
      await user.clear(input)
      await user.type(input, 'Updated Activity')

      const submitButton = screen.getByTestId('activity-form-submit')
      await user.click(submitButton)

      expect(mockUpdateActivity).toHaveBeenCalledWith('test-id-1', {
        name: 'Updated Activity',
        color: '#3B82F6',
      })
      expect(onClose).toHaveBeenCalled()
    })

    it('should trim whitespace from activity name on submit', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(<ActivityForm isOpen={true} onClose={onClose} />)

      const input = screen.getByTestId('activity-name-input')
      await user.type(input, '  Trimmed Name  ')

      const submitButton = screen.getByTestId('activity-form-submit')
      await user.click(submitButton)

      expect(mockAddActivity).toHaveBeenCalledWith('Trimmed Name', undefined)
    })

    it('should reset form state after successful submission', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      const { rerender } = render(<ActivityForm isOpen={true} onClose={onClose} />)

      const input = screen.getByTestId('activity-name-input')
      await user.type(input, 'Test Activity')

      const submitButton = screen.getByTestId('activity-form-submit')
      await user.click(submitButton)

      // Close and reopen to trigger form reset
      rerender(<ActivityForm isOpen={false} onClose={onClose} />)
      rerender(<ActivityForm isOpen={true} onClose={onClose} />)

      expect(screen.getByTestId('activity-name-input')).toHaveValue('')
    })
  })

  describe('Validation', () => {
    it('should disable submit button when name is empty', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      const submitButton = screen.getByTestId('activity-form-submit')
      expect(submitButton).toBeDisabled()
    })

    it('should disable submit button when name contains only whitespace', async () => {
      const user = userEvent.setup()
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      const input = screen.getByTestId('activity-name-input')
      await user.type(input, '   ')

      const submitButton = screen.getByTestId('activity-form-submit')
      expect(submitButton).toBeDisabled()
    })

    it('should enable submit button when name is valid', async () => {
      const user = userEvent.setup()
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      const input = screen.getByTestId('activity-name-input')
      await user.type(input, 'Valid Name')

      const submitButton = screen.getByTestId('activity-form-submit')
      expect(submitButton).not.toBeDisabled()
    })

    it('should not submit form when name is empty', async () => {
      const onClose = vi.fn()
      render(<ActivityForm isOpen={true} onClose={onClose} />)

      // Try to submit via form directly (Enter key on an empty form)
      const form = screen.getByTestId('activity-name-input').closest('form')!
      fireEvent.submit(form)

      expect(mockAddActivity).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
    })
  })

  describe('Close/Cancel', () => {
    it('should call onClose when Cancel button is clicked', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(<ActivityForm isOpen={true} onClose={onClose} />)

      const cancelButton = screen.getByText('Cancel')
      await user.click(cancelButton)

      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('should reset form state when closing', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(<ActivityForm isOpen={true} onClose={onClose} />)

      const input = screen.getByTestId('activity-name-input')
      await user.type(input, 'Unsaved Activity')

      const cancelButton = screen.getByText('Cancel')
      await user.click(cancelButton)

      expect(onClose).toHaveBeenCalled()
    })

    it('should restore original values when closing edit mode', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(<ActivityForm isOpen={true} onClose={onClose} activity={mockActivity} />)

      const input = screen.getByTestId('activity-name-input')
      await user.clear(input)
      await user.type(input, 'Changed Name')

      const cancelButton = screen.getByText('Cancel')
      await user.click(cancelButton)

      expect(onClose).toHaveBeenCalled()
    })
  })

  describe('Date Logging (Create Mode Only)', () => {
    it('should show date input when log for date checkbox is checked', async () => {
      const user = userEvent.setup()
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      const checkbox = screen.getByTestId('log-for-date-checkbox')
      await user.click(checkbox)

      expect(screen.getByTestId('selected-date-input')).toBeInTheDocument()
    })

    it('should change submit button text when log for date is checked', async () => {
      const user = userEvent.setup()
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      // First add a name so the button is enabled
      const input = screen.getByTestId('activity-name-input')
      await user.type(input, 'Test')

      const checkbox = screen.getByTestId('log-for-date-checkbox')
      await user.click(checkbox)

      const submitButton = screen.getByTestId('activity-form-submit')
      expect(submitButton).toHaveTextContent('Create & Log')
    })

    it('should call toggleLog when creating with log for date enabled', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(<ActivityForm isOpen={true} onClose={onClose} />)

      const input = screen.getByTestId('activity-name-input')
      await user.type(input, 'New Activity')

      const checkbox = screen.getByTestId('log-for-date-checkbox')
      await user.click(checkbox)

      const submitButton = screen.getByTestId('activity-form-submit')
      await user.click(submitButton)

      expect(mockAddActivity).toHaveBeenCalled()
      expect(mockToggleLog).toHaveBeenCalled()
    })

    // #211: a day that has not happened cannot be logged, from here as from its sheet. The
    // activity is made as usual, the day is left as it is, and nothing is said about it.
    it('makes the activity and logs nothing on a day after today', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(<ActivityForm isOpen={true} onClose={onClose} />)
      const tomorrow = new Date()
      tomorrow.setDate(tomorrow.getDate() + 1)

      await user.type(screen.getByTestId('activity-name-input'), 'Run')
      await user.click(screen.getByTestId('log-for-date-checkbox'))
      fireEvent.change(screen.getByTestId('selected-date-input'), {
        target: { value: formatDate(tomorrow) },
      })
      // The button promises what it does: nothing is logged, so it does not say Log.
      expect(screen.getByTestId('activity-form-submit')).toHaveTextContent(/^Create Activity$/)
      await user.click(screen.getByTestId('activity-form-submit'))

      expect(mockAddActivity).toHaveBeenCalledWith('Run', undefined)
      expect(mockToggleLog).not.toHaveBeenCalled()
      expect(onClose).toHaveBeenCalled()
    })

    // A date field that is empty, or holds a year Daylo cannot keep (typed as 26, or with
    // five digits), is not a day. Logged as it was, it left a record that stopped Daylo
    // from opening its data the next time.
    it.each(['', '0026-12-29', '12026-12-29'])(
      'will not create and log on %j, and says why',
      async (value) => {
        const user = userEvent.setup()
        const onClose = vi.fn()
        render(<ActivityForm isOpen={true} onClose={onClose} />)

        await user.type(screen.getByTestId('activity-name-input'), 'Run')
        await user.click(screen.getByTestId('log-for-date-checkbox'))
        fireEvent.change(screen.getByTestId('selected-date-input'), { target: { value } })

        expect(screen.getByTestId('activity-form-submit')).toBeDisabled()
        expect(screen.getByTestId('selected-date-input')).toHaveAttribute('aria-invalid', 'true')
        expect(screen.getByTestId('selected-date-problem')).toHaveTextContent(
          'Pick a date to log it on, or untick the box.'
        )
        fireEvent.submit(screen.getByTestId('selected-date-input').closest('form')!)

        expect(mockAddActivity).not.toHaveBeenCalled()
        expect(mockToggleLog).not.toHaveBeenCalled()
        expect(onClose).not.toHaveBeenCalled()
      }
    )

    // Unticked, the date is not used, so whatever it holds does not stop the activity.
    it('creates the activity when the box is unticked, whatever the date holds', async () => {
      const user = userEvent.setup()
      render(<ActivityForm isOpen={true} onClose={vi.fn()} />)

      await user.type(screen.getByTestId('activity-name-input'), 'Run')
      await user.click(screen.getByTestId('log-for-date-checkbox'))
      fireEvent.change(screen.getByTestId('selected-date-input'), { target: { value: '' } })
      await user.click(screen.getByTestId('log-for-date-checkbox'))
      await user.click(screen.getByTestId('activity-form-submit'))

      expect(mockAddActivity).toHaveBeenCalledWith('Run', undefined)
      expect(mockToggleLog).not.toHaveBeenCalled()
    })

    // Today itself has happened: the line is drawn after it, not on it.
    it('still logs today', async () => {
      const user = userEvent.setup()
      render(<ActivityForm isOpen={true} onClose={vi.fn()} />)

      await user.type(screen.getByTestId('activity-name-input'), 'Run')
      await user.click(screen.getByTestId('log-for-date-checkbox'))
      fireEvent.change(screen.getByTestId('selected-date-input'), {
        target: { value: formatDate(new Date()) },
      })
      expect(screen.getByTestId('activity-form-submit')).toHaveTextContent('Create & Log')
      await user.click(screen.getByTestId('activity-form-submit'))

      expect(mockToggleLog).toHaveBeenCalledWith('new-activity-id', formatDate(new Date()))
    })
  })

  // The first activity is made to be done today, whichever door it comes through. From the
  // desktop's "+ Add" it used to leave today empty and four zeros under it.
  describe('the first activity', () => {
    it('opens with "Also log for a date" ticked, on today', () => {
      storeWith([])
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      expect(screen.getByTestId('log-for-date-checkbox')).toBeChecked()
      expect(screen.getByTestId('selected-date-input')).toHaveValue(formatDate(new Date()))
    })

    it('says Create & Log, and logs it on today', async () => {
      const user = userEvent.setup()
      storeWith([])
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      await user.type(screen.getByTestId('activity-name-input'), 'Read')
      expect(screen.getByTestId('activity-form-submit')).toHaveTextContent('Create & Log')
      await user.click(screen.getByTestId('activity-form-submit'))

      expect(mockToggleLog).toHaveBeenCalledWith('new-activity-id', formatDate(new Date()))
    })

    // In sight and undoable: somebody who did not do it today unticks it.
    it('can be unticked, and then logs nothing', async () => {
      const user = userEvent.setup()
      storeWith([])
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      await user.type(screen.getByTestId('activity-name-input'), 'Read')
      await user.click(screen.getByTestId('log-for-date-checkbox'))
      await user.click(screen.getByTestId('activity-form-submit'))

      expect(mockAddActivity).toHaveBeenCalled()
      expect(mockToggleLog).not.toHaveBeenCalled()
    })

    it('leaves the box unticked from the second activity on', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      expect(screen.getByTestId('log-for-date-checkbox')).not.toBeChecked()
    })
  })

  describe('Accessibility', () => {
    it('should have proper form labels', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      expect(screen.getByLabelText('Activity Name')).toBeInTheDocument()
      expect(screen.getByLabelText('Also log for a date')).toBeInTheDocument()
    })

    it('should have proper input id and label association', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      const input = screen.getByTestId('activity-name-input')
      expect(input).toHaveAttribute('id', 'activity-name')

      const label = screen.getByText('Activity Name')
      expect(label).toHaveAttribute('for', 'activity-name')
    })

    it('should have dialog role on modal', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('should have proper aria attributes on color picker', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      const colorPicker = screen.getByRole('radiogroup', { name: /select color/i })
      expect(colorPicker).toBeInTheDocument()

      const colorButtons = screen.getAllByRole('radio', { name: /color$/i })
      colorButtons.forEach((button) => {
        expect(button).toHaveAttribute('aria-checked')
      })
    })

    it('should have autofocus attribute on name input', () => {
      render(<ActivityForm isOpen={true} onClose={() => {}} />)

      const input = screen.getByTestId('activity-name-input')
      // React renders autofocus as autoFocus prop which becomes the autofocus attribute
      // In jsdom, we check if the element has focus
      expect(input).toHaveFocus()
    })
  })

  describe('Form State Sync', () => {
    it('fills in again when it is opened onto another activity', () => {
      const { rerender } = render(
        <ActivityForm isOpen={true} onClose={() => {}} activity={mockActivity} />
      )

      expect(screen.getByTestId('activity-name-input')).toHaveValue('Test Activity')

      const another: Activity = {
        ...mockActivity,
        id: 'test-id-2',
        name: 'Another',
        color: '#EC4899',
      }
      rerender(<ActivityForm isOpen={true} onClose={() => {}} activity={another} />)

      expect(screen.getByTestId('activity-name-input')).toHaveValue('Another')
      expect(screen.getByLabelText('Pink color')).toHaveAttribute('aria-checked', 'true')
    })

    // The same activity handed over as a new object, because something else about it
    // changed, is not opening the form again: what was typed and picked stays.
    it('keeps what was typed when the activity being edited comes back as a new object', async () => {
      const user = userEvent.setup()
      const { rerender } = render(
        <ActivityForm isOpen={true} onClose={() => {}} activity={mockActivity} />
      )
      const input = screen.getByTestId('activity-name-input')
      await user.clear(input)
      await user.type(input, 'Half typed')
      await user.click(screen.getByLabelText('Purple color'))

      rerender(
        <ActivityForm
          isOpen={true}
          onClose={() => {}}
          activity={{ ...mockActivity, updatedAt: '2024-02-01T00:00:00.000Z' }}
        />
      )

      expect(screen.getByTestId('activity-name-input')).toHaveValue('Half typed')
      expect(screen.getByLabelText('Purple color')).toHaveAttribute('aria-checked', 'true')
    })

    it('should reset to default values when switching from edit to create mode', () => {
      const { rerender } = render(
        <ActivityForm isOpen={true} onClose={() => {}} activity={mockActivity} />
      )

      expect(screen.getByTestId('activity-name-input')).toHaveValue('Test Activity')

      rerender(<ActivityForm isOpen={true} onClose={() => {}} />)

      expect(screen.getByTestId('activity-name-input')).toHaveValue('')
    })
  })
})

/**
 * The limit the import used to carry, moved to where the typing happens.
 *
 * It was only ever enforced on the way back IN, which is the one direction where it could
 * not help: a name long enough to be refused could only exist because this form had let
 * somebody type it, and refusing it there threw out their whole backup. Here it stops the
 * name being made in the first place, which somebody can see happening as they type.
 */
describe('how long a name may be', () => {
  it('stops at the length an import will take back', () => {
    render(<ActivityForm isOpen onClose={vi.fn()} />)

    expect(screen.getByTestId('activity-name-input')).toHaveAttribute('maxLength', '100')
  })
})

// Opened just after midnight while the new day is still waiting for somebody to finish
// writing elsewhere. The calendar is still on the 13th, so the day the form offers to log
// is the 13th: the one on screen, not the one on the clock.
describe('the day it offers to log, while a new day waits', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('is the day on screen and not the one on the clock', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 13, 23, 59))
    const { rerender } = render(<ActivityForm isOpen={false} onClose={vi.fn()} />)
    // Words written and not saved somewhere the new day would build again: they hold it.
    const scope = document.createElement('div')
    scope.setAttribute('data-day-scope', '')
    const elsewhere = document.createElement('textarea')
    scope.appendChild(elsewhere)
    document.body.appendChild(scope)
    elsewhere.focus()
    elsewhere.value = 'a note not yet saved'
    elsewhere.blur()

    vi.setSystemTime(new Date(2026, 10, 14, 0, 0, 30))
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    rerender(<ActivityForm isOpen onClose={vi.fn()} />)
    fireEvent.click(screen.getByTestId('log-for-date-checkbox'))

    expect(screen.getByTestId('selected-date-input')).toHaveValue('2026-11-13')
    scope.remove()
  })

  // The clock says the 14th has begun and the screen is still on the 13th. To the person
  // the 14th is tomorrow, and it is not logged: the line is drawn after the app's day.
  it('does not log the clock day the screen has not reached', async () => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 13, 23, 59))
    const { rerender } = render(<ActivityForm isOpen={false} onClose={vi.fn()} />)
    const scope = document.createElement('div')
    scope.setAttribute('data-day-scope', '')
    const elsewhere = document.createElement('textarea')
    scope.appendChild(elsewhere)
    document.body.appendChild(scope)
    elsewhere.focus()
    elsewhere.value = 'a note not yet saved'
    elsewhere.blur()

    vi.setSystemTime(new Date(2026, 10, 14, 0, 0, 30))
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    rerender(<ActivityForm isOpen onClose={vi.fn()} />)
    fireEvent.change(screen.getByTestId('activity-name-input'), { target: { value: 'Run' } })
    fireEvent.click(screen.getByTestId('log-for-date-checkbox'))
    fireEvent.change(screen.getByTestId('selected-date-input'), {
      target: { value: '2026-11-14' },
    })
    fireEvent.click(screen.getByTestId('activity-form-submit'))

    expect(mockAddActivity).toHaveBeenCalledWith('Run', undefined)
    expect(mockToggleLog).not.toHaveBeenCalled()
    scope.remove()
  })

  // What somebody picked in an open form is theirs. A new day arriving with the form open
  // is not the form opening again, and must not put the color and the day back.
  it('keeps the color and the day somebody picked when a new day comes in', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 13, 21, 0))
    render(<ActivityForm isOpen onClose={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Purple color'))
    fireEvent.click(screen.getByTestId('log-for-date-checkbox'))
    fireEvent.change(screen.getByTestId('selected-date-input'), {
      target: { value: '2026-11-10' },
    })

    vi.setSystemTime(new Date(2026, 10, 14, 8, 30))
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })

    expect(screen.getByLabelText('Purple color')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('log-for-date-checkbox')).toBeChecked()
    expect(screen.getByTestId('selected-date-input')).toHaveValue('2026-11-10')
  })
})
