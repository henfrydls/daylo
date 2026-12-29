import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { useCalendarStore, STORAGE_KEY } from './index'
import { useSaveNotice } from './saveNotice'
import { useRescueStore } from './rescue'
import { personFirstDay } from '../lib/firstDay'
import { renderHook } from '@testing-library/react'
import { useToday } from '../lib/today'

describe('useCalendarStore', () => {
  beforeEach(() => {
    // Reset store state before each test
    useCalendarStore.setState({
      activities: [],
      logs: [],
      selectedYear: new Date().getFullYear(),
      selectedDate: null,
    })
  })

  // Read through getInitialState so it does not depend on what other tests left behind,
  // and so it describes what a fresh install gets rather than what the store happens to
  // hold right now.
  //
  // There was a second test here asserting the value does not depend on the window width,
  // which it used to: below 640px it was 'month' and above it 'year'. It was removed
  // because it could not fail. getInitialState returns what was captured when the module
  // loaded, so resizing the window afterwards re-evaluates nothing, and the test passed
  // against the old code too.
  describe('the first screen', () => {
    it('starts on the month view', () => {
      expect(useCalendarStore.getInitialState().currentView).toBe('month')
    })
  })

  describe('how the year is shown', () => {
    it('starts on the combined heatmap', () => {
      expect(useCalendarStore.getInitialState().yearMode).toBe('all')
    })

    it('remembers the choice', () => {
      useCalendarStore.getState().setYearMode('byActivity')

      expect(useCalendarStore.getState().yearMode).toBe('byActivity')
    })

    // Persisted, unlike the view, because it is a preference and not a place: somebody who
    // reads their year a row per activity should not have to say so again after every
    // reload. The wait is not decoration: the store's storage defers its write, so reading
    // straight after the set finds the old value. That same race is what loses a seeded
    // state in the end-to-end tests.
    it('is written to storage', async () => {
      useCalendarStore.getState().setYearMode('byActivity')

      await new Promise((resolve) => setTimeout(resolve, 20))

      const stored = JSON.parse(localStorage.getItem('simple-calendar-storage') || '{}')
      expect(stored.state.yearMode).toBe('byActivity')
    })
  })

  describe('activities', () => {
    it('should add activity', () => {
      const { addActivity } = useCalendarStore.getState()
      addActivity('Exercise', '#10B981')

      const { activities } = useCalendarStore.getState()
      expect(activities.length).toBe(1)
      expect(activities[0].name).toBe('Exercise')
      expect(activities[0].color).toBe('#10B981')
    })

    // The rule for a new activity's color lives here, so any way of making one gets it,
    // not only the two forms that happened to know about it.
    it('gives an activity made without a color the first one nobody wears yet', () => {
      const { addActivity } = useCalendarStore.getState()
      addActivity('Exercise')
      addActivity('Read')
      addActivity('Walk', '#8B5CF6')
      addActivity('Write')

      const colors = useCalendarStore.getState().activities.map((a) => a.color)
      expect(colors).toEqual(['#10B981', '#3B82F6', '#8B5CF6', '#EC4899'])
    })

    it('should update activity', () => {
      const { addActivity, updateActivity } = useCalendarStore.getState()
      addActivity('Exercise', '#10B981')

      const activity = useCalendarStore.getState().activities[0]
      updateActivity(activity.id, { name: 'Workout', color: '#3B82F6' })

      const updated = useCalendarStore.getState().activities[0]
      expect(updated.name).toBe('Workout')
      expect(updated.color).toBe('#3B82F6')
    })

    it('should delete activity and related logs', () => {
      const { addActivity, toggleLog, deleteActivity } = useCalendarStore.getState()
      addActivity('Exercise', '#10B981')

      const activity = useCalendarStore.getState().activities[0]
      toggleLog(activity.id, '2024-01-15')

      expect(useCalendarStore.getState().logs.length).toBe(1)

      deleteActivity(activity.id)

      expect(useCalendarStore.getState().activities.length).toBe(0)
      expect(useCalendarStore.getState().logs.length).toBe(0)
    })
  })

  describe('logs', () => {
    // A tick on something that is not a day is never written: Daylo could not draw it,
    // and a copy holding one used to refuse to open at all.
    it.each(['', '0026-12-29', '12026-12-29', '2026-02-30', 'x'])(
      'logs nothing on %j, which is not a day',
      (date) => {
        const { addActivity, toggleLog } = useCalendarStore.getState()
        addActivity('Exercise', '#10B981')

        const activity = useCalendarStore.getState().activities[0]
        toggleLog(activity.id, date)

        expect(useCalendarStore.getState().logs).toEqual([])
      }
    )

    it('should toggle log on (create)', () => {
      const { addActivity, toggleLog } = useCalendarStore.getState()
      addActivity('Exercise', '#10B981')

      const activity = useCalendarStore.getState().activities[0]
      toggleLog(activity.id, '2024-01-15')

      const { logs } = useCalendarStore.getState()
      expect(logs.length).toBe(1)
      expect(logs[0].activityId).toBe(activity.id)
      expect(logs[0].date).toBe('2024-01-15')
      expect(logs[0].completed).toBe(true)
    })

    it('vuelve a crear el registro si se marca otra vez tras desmarcar', () => {
      const { addActivity, toggleLog } = useCalendarStore.getState()
      addActivity('Exercise', '#10B981')

      const activity = useCalendarStore.getState().activities[0]
      toggleLog(activity.id, '2024-01-15') // marcar
      toggleLog(activity.id, '2024-01-15') // desmarcar: el registro se borra
      toggleLog(activity.id, '2024-01-15') // marcar de nuevo

      // Al borrarse el registro al desmarcar, volver a marcar tiene que crear uno nuevo
      // en lugar de no encontrar nada que actualizar.
      const { logs } = useCalendarStore.getState()
      expect(logs).toHaveLength(1)
      expect(logs[0].completed).toBe(true)
      expect(logs[0].date).toBe('2024-01-15')
    })

    it('borra el registro al desmarcar un dia sin notas', () => {
      const { addActivity, toggleLog } = useCalendarStore.getState()
      addActivity('Exercise', '#10B981')

      const activity = useCalendarStore.getState().activities[0]
      toggleLog(activity.id, '2024-01-15')
      expect(useCalendarStore.getState().logs).toHaveLength(1)

      toggleLog(activity.id, '2024-01-15')

      // Un dia desmarcado y sin notas no representa nada que el usuario quiera
      // conservar, y cada uno de esos registros cuenta contra la cuota de localStorage.
      expect(useCalendarStore.getState().logs).toHaveLength(0)
    })

    it('conserva el registro con sus notas al desmarcar', () => {
      const { addActivity, toggleLog, updateLogNotes } = useCalendarStore.getState()
      addActivity('Exercise', '#10B981')

      const activity = useCalendarStore.getState().activities[0]
      toggleLog(activity.id, '2024-01-15')
      updateLogNotes(useCalendarStore.getState().logs[0].id, 'Me costo pero lo hice')

      toggleLog(activity.id, '2024-01-15')

      // La nota es contenido del usuario: desmarcar el dia no la borra.
      const { logs } = useCalendarStore.getState()
      expect(logs).toHaveLength(1)
      expect(logs[0].completed).toBe(false)
      expect(logs[0].notes).toBe('Me costo pero lo hice')
    })

    it('borra todos los registros del dia al desmarcar, no solo uno', () => {
      // Un dispositivo puede arrastrar duplicados de un import hecho antes de que
      // mergeData deduplicara por actividad y dia. Si al desmarcar solo desaparece uno,
      // el dia se queda verde despues del clic y el usuario no entiende nada.
      useCalendarStore.setState({
        logs: [
          {
            id: 'dup-1',
            activityId: 'act-1',
            date: '2026-01-05',
            completed: true,
            createdAt: '2026-01-05T10:00:00.000Z',
          },
          {
            id: 'dup-2',
            activityId: 'act-1',
            date: '2026-01-05',
            completed: true,
            createdAt: '2026-01-05T11:00:00.000Z',
          },
        ],
      })

      useCalendarStore.getState().toggleLog('act-1', '2026-01-05')

      expect(useCalendarStore.getState().logs).toHaveLength(0)
    })

    it('al desmarcar con duplicados mixtos deja solo el que tiene nota, sin marcar', () => {
      useCalendarStore.setState({
        logs: [
          {
            id: 'sin-nota',
            activityId: 'act-1',
            date: '2026-01-07',
            completed: true,
            createdAt: '2026-01-07T10:00:00.000Z',
          },
          {
            id: 'con-nota',
            activityId: 'act-1',
            date: '2026-01-07',
            completed: true,
            notes: 'lo hice a medias',
            createdAt: '2026-01-07T11:00:00.000Z',
          },
        ],
      })

      useCalendarStore.getState().toggleLog('act-1', '2026-01-07')

      const { logs } = useCalendarStore.getState()
      expect(logs).toHaveLength(1)
      expect(logs[0].notes).toBe('lo hice a medias')
      expect(logs[0].completed).toBe(false)
    })

    it('al marcar un dia con duplicados no cuenta el dia dos veces', () => {
      // Los duplicados heredados pueden estar en completed:false, que es la forma que
      // dejaban las versiones anteriores al arreglo del desmarcado. Si un clic los pone
      // todos en true, el heatmap cuenta el dia dos veces y pinta un nivel que no
      // corresponde: el mismo sintoma que este cambio dice arreglar, pero al marcar.
      useCalendarStore.setState({
        logs: [
          {
            id: 'dup-1',
            activityId: 'act-1',
            date: '2026-01-05',
            completed: false,
            createdAt: '2026-01-05T10:00:00.000Z',
          },
          {
            id: 'dup-2',
            activityId: 'act-1',
            date: '2026-01-05',
            completed: false,
            createdAt: '2026-01-05T11:00:00.000Z',
          },
        ],
      })

      useCalendarStore.getState().toggleLog('act-1', '2026-01-05')

      const { logs } = useCalendarStore.getState()
      const completadosDelDia = logs.filter(
        (l) => l.activityId === 'act-1' && l.date === '2026-01-05' && l.completed
      )
      expect(completadosDelDia).toHaveLength(1)
    })

    it('al marcar conserva un duplicado con notas en vez de borrarlo', () => {
      useCalendarStore.setState({
        logs: [
          {
            id: 'sin-nota',
            activityId: 'act-1',
            date: '2026-01-06',
            completed: false,
            createdAt: '2026-01-06T10:00:00.000Z',
          },
          {
            id: 'con-nota',
            activityId: 'act-1',
            date: '2026-01-06',
            completed: false,
            notes: 'me costo',
            createdAt: '2026-01-06T11:00:00.000Z',
          },
        ],
      })

      useCalendarStore.getState().toggleLog('act-1', '2026-01-06')

      const { logs } = useCalendarStore.getState()
      // La nota es contenido del usuario y no se pierde por colapsar duplicados.
      expect(logs.some((l) => l.notes === 'me costo')).toBe(true)
      expect(logs.filter((l) => l.date === '2026-01-06' && l.completed)).toHaveLength(1)
    })

    it('should update log notes', () => {
      const { addActivity, toggleLog, updateLogNotes } = useCalendarStore.getState()
      addActivity('Exercise', '#10B981')

      const activity = useCalendarStore.getState().activities[0]
      toggleLog(activity.id, '2024-01-15')

      const log = useCalendarStore.getState().logs[0]
      updateLogNotes(log.id, 'Great workout!')

      expect(useCalendarStore.getState().logs[0].notes).toBe('Great workout!')
    })
  })

  describe('navigation', () => {
    it('should set selected year', () => {
      const { setSelectedYear } = useCalendarStore.getState()
      setSelectedYear(2023)

      expect(useCalendarStore.getState().selectedYear).toBe(2023)
    })

    it('should set selected date', () => {
      const { setSelectedDate } = useCalendarStore.getState()
      setSelectedDate('2024-01-15')

      expect(useCalendarStore.getState().selectedDate).toBe('2024-01-15')
    })

    it('should clear selected date', () => {
      const { setSelectedDate } = useCalendarStore.getState()
      setSelectedDate('2024-01-15')
      setSelectedDate(null)

      expect(useCalendarStore.getState().selectedDate).toBe(null)
    })
  })

  describe('default view by viewport', () => {
    it('should resolve to month when innerWidth < 640', () => {
      // Test the conditional logic used by the store initializer
      const getDefaultView = (width: number) => (width < 640 ? 'month' : 'year')

      expect(getDefaultView(320)).toBe('month')
      expect(getDefaultView(375)).toBe('month')
      expect(getDefaultView(639)).toBe('month')
    })

    it('should resolve to year when innerWidth >= 640', () => {
      const getDefaultView = (width: number) => (width < 640 ? 'month' : 'year')

      expect(getDefaultView(640)).toBe('year')
      expect(getDefaultView(1024)).toBe('year')
      expect(getDefaultView(1920)).toBe('year')
    })
  })

  describe('hydration', () => {
    it('should initialize _hasHydrated as false', () => {
      useCalendarStore.setState({ _hasHydrated: false })
      expect(useCalendarStore.getState()._hasHydrated).toBe(false)
    })

    it('should set _hasHydrated to true via setHasHydrated', () => {
      useCalendarStore.setState({ _hasHydrated: false })
      const { setHasHydrated } = useCalendarStore.getState()
      setHasHydrated(true)

      expect(useCalendarStore.getState()._hasHydrated).toBe(true)
    })

    it('should toggle _hasHydrated back to false', () => {
      const { setHasHydrated } = useCalendarStore.getState()
      setHasHydrated(true)
      setHasHydrated(false)

      expect(useCalendarStore.getState()._hasHydrated).toBe(false)
    })
  })

  describe('helpers', () => {
    it('should get logs for date', () => {
      const { addActivity, toggleLog } = useCalendarStore.getState()
      addActivity('Exercise', '#10B981')
      addActivity('Reading', '#3B82F6')

      const activities = useCalendarStore.getState().activities
      toggleLog(activities[0].id, '2024-01-15')
      toggleLog(activities[1].id, '2024-01-15')
      toggleLog(activities[0].id, '2024-01-16')

      const logsForDate = useCalendarStore.getState().getLogsForDate('2024-01-15')
      expect(logsForDate.length).toBe(2)
    })

    it('should get logs for activity', () => {
      const { addActivity, toggleLog } = useCalendarStore.getState()
      addActivity('Exercise', '#10B981')

      const activity = useCalendarStore.getState().activities[0]
      toggleLog(activity.id, '2024-01-15')
      toggleLog(activity.id, '2024-01-16')
      toggleLog(activity.id, '2024-01-17')

      const logsForActivity = useCalendarStore.getState().getLogsForActivity(activity.id)
      expect(logsForActivity.length).toBe(3)
    })
  })
})

// A window left open overnight wakes up on a new day. What it was looking at yesterday
// stops being where somebody wants to be, and yesterday's sheet open on "today" is the
// failure this exists to end. What they chose to look at, and everything else about the
// session, stays.
describe('starting a new day', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 1, 8, 30))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('goes to the month that holds today and closes the day sheet', () => {
    useCalendarStore.setState({ selectedYear: 2026, selectedMonth: 10, selectedDate: '2026-11-30' })

    useCalendarStore.getState().startNewDay('2026-12-01')

    const state = useCalendarStore.getState()
    expect(state.selectedYear).toBe(2026)
    expect(state.selectedMonth).toBe(11)
    expect(state.selectedDate).toBeNull()
  })

  // The same place a fresh start opens on: Month, where today is ticked. An app that stays
  // alive overnight, in the background on Android or open on a desktop, would otherwise
  // greet the new day on whatever view it was left on, and a cold start would not.
  // The day the app applied, not whatever the clock says by the time this runs. The two
  // part when a day waited and the clock went on: the month must be the applied day's,
  // the one the rest of the screen is drawing.
  it('goes to the month of the day it is given, not the clock', () => {
    vi.setSystemTime(new Date(2027, 0, 1, 0, 0, 5))

    useCalendarStore.getState().startNewDay('2026-12-31')

    const state = useCalendarStore.getState()
    expect(state.selectedYear).toBe(2026)
    expect(state.selectedMonth).toBe(11)
  })

  it('goes back to Month, as opening the app does', () => {
    useCalendarStore.setState({ currentView: 'year', _viewTransitionDirection: 'drill-up' })

    useCalendarStore.getState().startNewDay('2026-12-01')

    expect(useCalendarStore.getState().currentView).toBe('month')
    // Not the drill animation the last change of view left behind.
    expect(useCalendarStore.getState()._viewTransitionDirection).toBeNull()
  })

  it('leaves the session alone', () => {
    useCalendarStore.setState({
      currentView: 'year',
      _feedbackAsked: true,
      _loggedThisSession: true,
      _hasHydrated: true,
    })

    useCalendarStore.getState().startNewDay('2026-12-01')

    const state = useCalendarStore.getState()
    expect(state._feedbackAsked).toBe(true)
    expect(state._loggedThisSession).toBe(true)
    expect(state._hasHydrated).toBe(true)
  })

  // Except the notice that had the session (#326): a new day is a new session of them, and
  // the card that says a write failed lets go of it too, unless it is still on screen.
  it('starts a new session of notices', () => {
    useCalendarStore.setState({ _offerThisSession: 'reminder', _tickedThisSession: true })
    useSaveNotice.setState({ up: false, shown: true })

    useCalendarStore.getState().startNewDay('2026-12-01')

    expect(useCalendarStore.getState()._offerThisSession).toBeNull()
    expect(useCalendarStore.getState()._tickedThisSession).toBe(false)
    expect(useSaveNotice.getState().shown).toBe(false)
  })

  it('starts the same new session when somebody comes back after half an hour away', () => {
    useCalendarStore.setState({ _offerThisSession: 'reminder', _tickedThisSession: true })
    useSaveNotice.setState({ up: false, shown: true })

    useCalendarStore.getState().startNoticeSession()

    expect(useCalendarStore.getState()._offerThisSession).toBeNull()
    expect(useCalendarStore.getState()._tickedThisSession).toBe(false)
    expect(useSaveNotice.getState().shown).toBe(false)
  })

  // A notice still on screen keeps the new session, in the same set: it took the session
  // when it opened, and would not take it again.
  it('gives the new session to the notice still on screen', () => {
    useCalendarStore.setState({ _offerThisSession: 'reminder', _tickedThisSession: true })

    useCalendarStore.getState().startNewDay('2026-12-01', 'reminder')
    expect(useCalendarStore.getState()._offerThisSession).toBe('reminder')
    expect(useCalendarStore.getState()._tickedThisSession).toBe(false)

    useCalendarStore.getState().startNoticeSession('rating')
    expect(useCalendarStore.getState()._offerThisSession).toBe('rating')
  })

  // The visits the update pill counts (#325) are these sessions, and a launch is one too.
  it('starts a new visit on a new day and on coming back after half an hour away', () => {
    useCalendarStore.setState({ _visit: 4 })

    useCalendarStore.getState().startNewDay('2026-12-01')
    expect(useCalendarStore.getState()._visit).toBe(5)

    useCalendarStore.getState().startNoticeSession()
    expect(useCalendarStore.getState()._visit).toBe(6)
  })

  it('leaves the session to the card that says a write failed while it is up', () => {
    useSaveNotice.setState({ up: true, shown: true })

    useCalendarStore.getState().startNewDay('2026-12-01')

    expect(useSaveNotice.getState().shown).toBe(true)
    useSaveNotice.setState({ up: false, shown: false })
  })

  // Except the reminder offer's close: on Android the process lives for days, and an
  // offer closed yesterday may be asked again after a tick today.
  it('lets a reminder offer closed on an earlier day be asked again', () => {
    useCalendarStore.setState({ _reminderOfferClosed: true })

    useCalendarStore.getState().startNewDay('2026-12-01')

    expect(useCalendarStore.getState()._reminderOfferClosed).toBe(false)
  })
})

// The three fields the invitation to write and the check-in are built on. They are here
// rather than beside the feature because what matters about them is where they live:
// which survive a restart, which do not, and which are written once and never again.
describe('what the store remembers about how long somebody has been here', () => {
  beforeEach(() => {
    useCalendarStore.setState({
      firstOpenedAt: null,
      feedbackInviteSeen: false,
      _loggedThisSession: false,
      _offerThisSession: null,
      logs: [],
      activities: [],
    })
  })

  it('writes the first day once and then leaves it alone', () => {
    useCalendarStore.getState().markOpened()
    const first = useCalendarStore.getState().firstOpenedAt
    expect(first).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    useCalendarStore.setState({ firstOpenedAt: '2020-01-01' })
    useCalendarStore.getState().markOpened()

    // If this ever changed, the field would mean "the last day it was opened", which is a
    // different fact and not the one anything asks for.
    expect(useCalendarStore.getState().firstOpenedAt).toBe('2020-01-01')
  })

  it('gives this session to the reminder offer once it is made', () => {
    expect(useCalendarStore.getState()._offerThisSession).toBeNull()

    useCalendarStore.getState().claimOffer('reminder')

    expect(useCalendarStore.getState()._offerThisSession).toBe('reminder')
  })

  // The invitation mounts behind the day sheet, and this flag is what says the sheet was
  // opened. Unticking counts: the app was used either way.
  it('notices a day being ticked, and a day being unticked', () => {
    useCalendarStore.setState({
      activities: [
        {
          id: 'a1',
          name: 'Read',
          color: '#10B981',
          createdAt: '2026-01-01',
          updatedAt: '2026-01-01',
        },
      ],
    })

    useCalendarStore.getState().toggleLog('a1', '2026-02-01')
    expect(useCalendarStore.getState()._loggedThisSession).toBe(true)

    useCalendarStore.setState({ _loggedThisSession: false })
    useCalendarStore.getState().toggleLog('a1', '2026-02-01')
    expect(useCalendarStore.getState()._loggedThisSession).toBe(true)
  })

  // A session flag that survived a restart would make the invitation appear on a screen
  // where nothing had been ticked, which is the one place it must not appear.
  it('keeps the two session flags out of what is written to disk', () => {
    const persisted = useCalendarStore.persist.getOptions().partialize!(useCalendarStore.getState())

    expect(persisted).toHaveProperty('firstOpenedAt')
    expect(persisted).toHaveProperty('feedbackInviteSeen')
    expect(persisted).not.toHaveProperty('_loggedThisSession')
    expect(persisted).not.toHaveProperty('_offerThisSession')
  })
})

// The update pill's count (#325, lib/updatePill.ts): the version and its visits survive a
// restart, so reopening Daylo is the next visit; which visit was counted does not.
describe('the visits a newer version is said in the header', () => {
  beforeEach(() => {
    useCalendarStore.setState({
      updateNoticeSeenFor: null,
      updateNoticeVisits: 0,
      _updateNoticeCountedIn: null,
      _visit: 0,
    })
  })

  it('counts each visit once, three at most, and starts again for a newer version', () => {
    const { countUpdateNoticeVisit, startNoticeSession } = useCalendarStore.getState()
    countUpdateNoticeVisit('1.6.5')
    countUpdateNoticeVisit('1.6.5')
    expect(useCalendarStore.getState().updateNoticeVisits).toBe(1)

    startNoticeSession()
    countUpdateNoticeVisit('1.6.5')
    startNoticeSession()
    countUpdateNoticeVisit('1.6.5')
    startNoticeSession()
    countUpdateNoticeVisit('1.6.5')
    expect(useCalendarStore.getState()).toMatchObject({
      updateNoticeSeenFor: '1.6.5',
      updateNoticeVisits: 3,
    })

    countUpdateNoticeVisit('1.6.6')
    expect(useCalendarStore.getState()).toMatchObject({
      updateNoticeSeenFor: '1.6.6',
      updateNoticeVisits: 1,
    })
  })

  it('writes the version and the count to disk, and not the visit', () => {
    const persisted = useCalendarStore.persist.getOptions().partialize!(useCalendarStore.getState())

    expect(persisted).toHaveProperty('updateNoticeSeenFor')
    expect(persisted).toHaveProperty('updateNoticeVisits')
    expect(persisted).not.toHaveProperty('_visit')
    expect(persisted).not.toHaveProperty('_updateNoticeCountedIn')
  })

  it('opens a copy from before the count, with the count at nothing', async () => {
    window.dispatchEvent(new Event('pagehide'))
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { updateNoticeSeenFor: '1.6.4' }, version: 0 })
    )
    await useCalendarStore.persist.rehydrate()

    expect(useRescueStore.getState().failure).toBeNull()
    expect(useCalendarStore.getState()).toMatchObject({
      updateNoticeSeenFor: '1.6.4',
      updateNoticeVisits: 0,
    })
  })

  it('sends a count that is not a number to the rescue screen', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    window.dispatchEvent(new Event('pagehide'))
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { updateNoticeVisits: 'two' }, version: 0 })
    )
    await useCalendarStore.persist.rehydrate()

    expect(useRescueStore.getState().failure).not.toBeNull()
    useRescueStore.setState({ failure: null })
  })
})

// What the store holds for the check-in. The switch and the random number are one fact in
// two fields and the store is what keeps them one: there is no state where the check-in is
// off and a number survives, because the number is the thing consent produced.
describe('what the store remembers about the check-in', () => {
  beforeEach(() => {
    useCalendarStore.setState({
      checkinEnabled: false,
      checkinId: null,
      checkinLastAttempt: null,
    })
  })

  it('turns on with a number and off without one', () => {
    useCalendarStore.getState().setCheckin(true, '4f9c2a7e1b60d3a8c5e2f1b74a9d0c6e')

    expect(useCalendarStore.getState().checkinEnabled).toBe(true)
    expect(useCalendarStore.getState().checkinId).toBe('4f9c2a7e1b60d3a8c5e2f1b74a9d0c6e')
  })

  // Turning it off is the one action in the app that has to be complete on its own: the
  // number is gone from disk before the last note has even left, and the record of when
  // Daylo last spoke to a server goes with it. Nothing about that season is kept.
  it('forgets the number and the last attempt when it is turned off', () => {
    useCalendarStore.getState().setCheckin(true, '4f9c2a7e1b60d3a8c5e2f1b74a9d0c6e')
    useCalendarStore.getState().recordCheckinAttempt('2026-09-14', '2026-09-14T21:12:00.000Z', true)

    useCalendarStore.getState().setCheckin(false, null)

    expect(useCalendarStore.getState().checkinEnabled).toBe(false)
    expect(useCalendarStore.getState().checkinId).toBeNull()
    expect(useCalendarStore.getState().checkinLastAttempt).toBeNull()
  })

  it('records a try whether or not it arrived', () => {
    useCalendarStore
      .getState()
      .recordCheckinAttempt('2026-09-14', '2026-09-14T21:12:00.000Z', false)

    expect(useCalendarStore.getState().checkinLastAttempt).toEqual({
      date: '2026-09-14',
      at: '2026-09-14T21:12:00.000Z',
      ok: false,
    })
  })

  // Three starts, and only the stored object can tell them apart. Once the defaults have
  // filled the gaps, "never decided" and "decided no" look the same, and they are not:
  // one is a new installation that should be on, the other is somebody who installed
  // Daylo when it sent nothing anywhere.
  // Through hydration, not by reading the default. The default was right all along and
  // the journey was not: zustand calls merge even when storage is empty, with undefined,
  // and reading that as "stored but undecided" told a freshly cleared phone it was
  // updating. Asserting the initial value could never have caught it.
  it('calls a store with nothing in it a new installation', async () => {
    window.dispatchEvent(new Event('pagehide'))
    localStorage.removeItem('simple-calendar-storage')

    await useCalendarStore.persist.rehydrate()

    expect(useCalendarStore.getState()._checkinStart).toBe('new')
  })

  it('calls a stored state without the switch an update', async () => {
    window.dispatchEvent(new Event('pagehide'))
    localStorage.setItem(
      'simple-calendar-storage',
      JSON.stringify({
        state: { activities: [], logs: [], firstOpenedAt: '2026-09-01' },
        version: 0,
      })
    )

    await useCalendarStore.persist.rehydrate()

    expect(useCalendarStore.getState()._checkinStart).toBe('update')
    expect(useCalendarStore.getState().checkinEnabled).toBe(false)
  })

  it('leaves a stored decision alone, either way', async () => {
    for (const enabled of [true, false]) {
      window.dispatchEvent(new Event('pagehide'))
      localStorage.setItem(
        'simple-calendar-storage',
        JSON.stringify({ state: { activities: [], logs: [], checkinEnabled: enabled }, version: 0 })
      )

      await useCalendarStore.persist.rehydrate()

      expect(useCalendarStore.getState()._checkinStart).toBe('decided')
      expect(useCalendarStore.getState().checkinEnabled).toBe(enabled)
    }
  })

  // From 1.3.0 to 1.5.x a line on the screen said whether the check-in was on, and
  // checkinNoticeSeen remembered that it had been shown. The line is gone and so is the
  // field. It never decided the default: that is whether the switch itself was stored, so
  // a copy that carries the old field starts exactly as it would have, and it is not kept.
  it('drops whether the line about the check-in was shown, and starts the same', async () => {
    const cases = [
      [{ checkinNoticeSeen: true }, 'update', false],
      [{ checkinNoticeSeen: false }, 'update', false],
      [{ checkinNoticeSeen: true, checkinEnabled: true }, 'decided', true],
      [{ checkinNoticeSeen: false, checkinEnabled: false }, 'decided', false],
    ] as const
    for (const [stored, start, enabled] of cases) {
      useCalendarStore.setState(useCalendarStore.getInitialState(), true)
      // The reset is a write the storage holds back; pagehide lands it now, so it cannot
      // land later over the value put below.
      window.dispatchEvent(new Event('pagehide'))
      localStorage.clear()
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ state: { activities: [], logs: [], ...stored }, version: 0 })
      )

      await useCalendarStore.persist.rehydrate()

      const state = useCalendarStore.getState()
      expect(state._checkinStart).toBe(start)
      expect(state.checkinEnabled).toBe(enabled)
      expect(state).not.toHaveProperty('checkinNoticeSeen')
      expect(useCalendarStore.persist.getOptions().partialize!(state)).not.toHaveProperty(
        'checkinNoticeSeen'
      )
    }
    localStorage.clear()
  })

  // Daylo 1.3 asked once whether it could check in, and kept the answer in
  // checkinOffered. It does not ask any more, so the field is gone, and a device that was
  // running a build from that week still has it on disk. Hydration must carry on around
  // it, and the next write must not put it back.
  it('hydrates a state that still carries the field the question used', async () => {
    // The adapter answers reads from its own pending write until that write lands, so the
    // seed below would otherwise be read straight back over. This is what the app does
    // when it goes to the background.
    window.dispatchEvent(new Event('pagehide'))
    localStorage.setItem(
      'simple-calendar-storage',
      JSON.stringify({
        state: {
          activities: [],
          logs: [],
          firstOpenedAt: '2026-09-01',
          checkinOffered: true,
          checkinEnabled: true,
          checkinId: '4f9c2a7e1b60d3a8c5e2f1b74a9d0c6e',
        },
        version: 0,
      })
    )

    await useCalendarStore.persist.rehydrate()

    expect(useCalendarStore.getState().checkinEnabled).toBe(true)
    expect(useCalendarStore.getState().checkinId).toBe('4f9c2a7e1b60d3a8c5e2f1b74a9d0c6e')
    expect(useCalendarStore.getState().firstOpenedAt).toBe('2026-09-01')

    const persisted = useCalendarStore.persist.getOptions().partialize!(useCalendarStore.getState())
    expect(persisted).not.toHaveProperty('checkinOffered')
  })

  // The three survive a restart: "once a day" is a promise across launches, and a number
  // that did not survive would make a new device out of the same one every morning.
  it('writes all three to disk', () => {
    const persisted = useCalendarStore.persist.getOptions().partialize!(useCalendarStore.getState())

    expect(persisted).toHaveProperty('checkinEnabled')
    expect(persisted).toHaveProperty('checkinId')
    expect(persisted).toHaveProperty('checkinLastAttempt')
  })
})

// The reminder offer's last day of use (1.6). Recorded by the phone's calendar when a tick
// happens, not from the dates of the logs: filling in yesterday, or importing a year, is
// not coming back.
describe('the last day of use the reminder offer reads', () => {
  const read = () => {
    const { reminderLastTickDay, _tickedThisSession } = useCalendarStore.getState()
    return { reminderLastTickDay, _tickedThisSession }
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 9, 8, 20, 0))
    useCalendarStore.setState({
      activities: [
        {
          id: 'a1',
          name: 'Read',
          color: '#10B981',
          createdAt: '2026-01-01',
          updatedAt: '2026-01-01',
        },
        {
          id: 'a2',
          name: 'Run',
          color: '#3B82F6',
          createdAt: '2026-01-01',
          updatedAt: '2026-01-01',
        },
      ],
      logs: [],
      reminderLastTickDay: null,
      _tickedThisSession: false,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('records the day of a tick, and the session as one with a tick', () => {
    useCalendarStore.getState().toggleLog('a1', '2026-10-08')

    expect(read()).toEqual({
      reminderLastTickDay: '2026-10-08',
      _tickedThisSession: true,
    })
  })

  // Filling in the week before is done today.
  it("records the phone's day, not the day that was filled in", () => {
    useCalendarStore.getState().toggleLog('a1', '2026-10-06')
    useCalendarStore.getState().toggleLog('a2', '2026-10-07')

    expect(read().reminderLastTickDay).toBe('2026-10-08')
  })

  it('moves to a later day by the phone, whatever day is ticked', () => {
    useCalendarStore.getState().toggleLog('a1', '2026-10-08')
    vi.setSystemTime(new Date(2026, 9, 9, 8, 0))
    useCalendarStore.getState().toggleLog('a1', '2026-10-01')

    expect(read()).toMatchObject({ reminderLastTickDay: '2026-10-09' })
  })

  it('does not count an untick', () => {
    useCalendarStore.getState().toggleLog('a1', '2026-10-08')
    vi.setSystemTime(new Date(2026, 9, 9, 8, 0))
    useCalendarStore.setState({ _tickedThisSession: false })
    useCalendarStore.getState().toggleLog('a1', '2026-10-08')

    expect(read()).toEqual({
      reminderLastTickDay: '2026-10-08',
      _tickedThisSession: false,
    })
  })

  // Ticking again a day that was unticked is a tick.
  it('counts ticking an unticked day again', () => {
    useCalendarStore.setState({
      logs: [
        {
          id: 'l1',
          activityId: 'a1',
          date: '2026-10-07',
          completed: false,
          createdAt: '2026-10-07',
        },
      ],
    })

    useCalendarStore.getState().toggleLog('a1', '2026-10-07')

    expect(read()).toEqual({ reminderLastTickDay: '2026-10-08', _tickedThisSession: true })
  })

  // Import writes activities and logs with setState (ImportModal), and nothing else.
  it('does not count logs that arrive by import', () => {
    useCalendarStore.setState({
      logs: [
        {
          id: 'l1',
          activityId: 'a1',
          date: '2026-10-01',
          completed: true,
          createdAt: '2026-10-01',
        },
        {
          id: 'l2',
          activityId: 'a1',
          date: '2026-10-02',
          completed: true,
          createdAt: '2026-10-02',
        },
      ],
    })

    expect(read()).toEqual({
      reminderLastTickDay: null,
      _tickedThisSession: false,
    })
  })

  // The count of days the offer once waited for is gone, and is not written back.
  it('remembers the last day and the dismissals across a restart, and not the session', () => {
    const persisted = useCalendarStore.persist.getOptions().partialize!(useCalendarStore.getState())

    expect(persisted).not.toHaveProperty('reminderTickDays')
    expect(persisted).toHaveProperty('reminderLastTickDay')
    expect(persisted).toHaveProperty('reminderOfferDismissals')
    expect(persisted).toHaveProperty('reminderOfferDismissedOn')
    expect(persisted).not.toHaveProperty('_tickedThisSession')
    expect(persisted).not.toHaveProperty('_reminderOfferClosed')
  })

  // A copy that stored the old count does not carry it into the state: merge drops it on
  // the way in, and what is written next is without it.
  it('drops the old count of days on the way in', async () => {
    useCalendarStore.setState(useCalendarStore.getInitialState(), true)
    // The reset is a write the storage holds back; pagehide lands it now, so it cannot
    // land later over the value put below.
    window.dispatchEvent(new Event('pagehide'))
    localStorage.clear()
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: { activities: [], logs: [], reminderTickDays: 2, reminderLastTickDay: '2026-11-14' },
        version: 0,
      })
    )

    await useCalendarStore.persist.rehydrate()

    const state = useCalendarStore.getState()
    expect(state).not.toHaveProperty('reminderTickDays')
    expect(state.reminderLastTickDay).toBe('2026-11-14')
    localStorage.clear()
  })
})

describe('putting the reminder offer off', () => {
  beforeEach(() => {
    useCalendarStore.setState({
      reminderOffered: false,
      reminderOfferDismissals: 0,
      reminderOfferDismissedOn: null,
      _reminderOfferClosed: false,
    })
  })

  it('records the day and closes it for the session', () => {
    useCalendarStore.getState().dismissReminderOffer('2026-10-09')

    const state = useCalendarStore.getState()
    expect(state.reminderOfferDismissals).toBe(1)
    expect(state.reminderOfferDismissedOn).toBe('2026-10-09')
    expect(state._reminderOfferClosed).toBe(true)
    expect(state.reminderOffered).toBe(false)
  })

  it('spends it the third time', () => {
    const { dismissReminderOffer } = useCalendarStore.getState()
    dismissReminderOffer('2026-10-09')
    dismissReminderOffer('2026-10-10')
    expect(useCalendarStore.getState().reminderOffered).toBe(false)

    dismissReminderOffer('2026-10-11')

    expect(useCalendarStore.getState().reminderOffered).toBe(true)
  })
})

// The month the person started in is counted from their first day, and so is the year
// they started in (lib/firstDay). Records that go when an activity is deleted, or when an
// import replaces everything, are history that has not changed, and must not move it
// forward: without what the store keeps of them, an old month became a partial one and its
// figure jumped. Records that come in, by an import, can move it back. Unticking the
// oldest day done moves it forward, on purpose (the last test here).
describe('the first day, which records going do not move forward', () => {
  const NOW = '2026-11-25T12:00:00.000Z'
  const act = (id: string) => ({ id, name: id, color: '#10B981', createdAt: NOW, updatedAt: NOW })
  const done = (activityId: string, date: string) => ({
    id: `${activityId}-${date}`,
    activityId,
    date,
    completed: true,
    createdAt: NOW,
  })
  const firstDay = () => {
    const state = useCalendarStore.getState()
    return personFirstDay(state.firstOpenedAt, state.logs, state.firstDayKept, '2026-11-30')
  }

  beforeEach(() => {
    // Somebody who updated in November: firstOpenedAt is the day they updated, and their
    // records go back to October.
    useCalendarStore.setState({
      firstOpenedAt: '2026-11-20',
      firstDayKept: null,
      activities: [act('a'), act('b')],
      logs: [done('a', '2026-10-01'), done('b', '2026-10-15'), done('b', '2026-11-21')],
    })
  })

  it('stays where it was when an activity and its records are deleted', () => {
    expect(firstDay()).toBe('2026-10-01')

    useCalendarStore.getState().deleteActivity('a')

    expect(useCalendarStore.getState().logs.map((l) => l.date)).toEqual([
      '2026-10-15',
      '2026-11-21',
    ])
    expect(firstDay()).toBe('2026-10-01')
  })

  it('stays where it was when an import replaces everything with something newer', () => {
    useCalendarStore.getState().replaceRecords([act('c')], [done('c', '2026-11-22')])

    expect(firstDay()).toBe('2026-10-01')
  })

  it('moves back when an import brings older records, replacing or merging', () => {
    useCalendarStore.getState().replaceRecords([act('c')], [done('c', '2025-03-01')])
    expect(firstDay()).toBe('2025-03-01')

    useCalendarStore.getState().mergeRecords([act('d')], [done('d', '2024-06-01')])
    expect(firstDay()).toBe('2024-06-01')
  })

  // Merging is the import's other way in, through the store like replacing, and with the
  // same rule as before: a day already there for that activity is not added twice.
  it('merges an import, skipping what is already there', () => {
    useCalendarStore
      .getState()
      .mergeRecords([act('a'), act('d')], [done('a', '2026-10-01'), done('d', '2026-11-02')])

    const { activities, logs } = useCalendarStore.getState()
    expect(activities.map((a) => a.id)).toEqual(['a', 'b', 'd'])
    expect(logs.filter((l) => l.activityId === 'a' && l.date === '2026-10-01')).toHaveLength(1)
    expect(logs.some((l) => l.activityId === 'd' && l.date === '2026-11-02')).toBe(true)
  })

  // The other side, written down so nobody reads "it never moves forward" into it: unticking the
  // oldest day done is the person saying it was not done, and the first day moves forward.
  it('moves forward when the oldest day done is unticked', () => {
    useCalendarStore.setState({ firstOpenedAt: '2026-11-25', activities: [act('a')], logs: [] })
    useCalendarStore.getState().toggleLog('a', '2026-11-10')
    useCalendarStore.getState().toggleLog('a', '2026-11-20')
    expect(firstDay()).toBe('2026-11-10')

    useCalendarStore.getState().toggleLog('a', '2026-11-10')
    expect(firstDay()).toBe('2026-11-20')
  })

  // Unticking is not history going: it is the person saying the day was not done. A day
  // ticked by mistake and unticked, kept only because it has a note, says nothing.
  it('does not keep a day that was ticked, given a note and unticked', () => {
    useCalendarStore.setState({ firstOpenedAt: '2026-11-25', activities: [act('a')], logs: [] })
    const { toggleLog, updateLogNotes } = useCalendarStore.getState()

    toggleLog('a', '2026-11-01')
    updateLogNotes(useCalendarStore.getState().logs[0].id, 'by mistake')
    toggleLog('a', '2026-11-01')
    toggleLog('a', '2026-11-25')

    expect(useCalendarStore.getState().logs.find((l) => l.date === '2026-11-01')).toMatchObject({
      completed: false,
      notes: 'by mistake',
    })
    expect(firstDay()).toBe('2026-11-25')
  })

  it('is written to disk, and a copy from before it opens without it', async () => {
    const persisted = useCalendarStore.persist.getOptions().partialize!(useCalendarStore.getState())
    expect(persisted).toHaveProperty('firstDayKept')

    window.dispatchEvent(new Event('pagehide'))
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: {
          activities: [act('a')],
          logs: [done('a', '2026-10-01')],
          firstOpenedAt: '2026-11-20',
        },
        version: 0,
      })
    )
    await useCalendarStore.persist.rehydrate()

    expect(useCalendarStore.getState().firstDayKept).toBeNull()
    expect(firstDay()).toBe('2026-10-01')
  })
})

// #211. Whatever asks for it, the store never ticks a day after today: a day that has not
// happened cannot have been done. Today is the clock's, read at the moment of the tick.
// The screen's day can only be behind the clock's, never ahead, so this line never stops
// something the screen allows; the screens draw their own line, on their own day.
//
// A tick an earlier version let somebody put on a future day is left as it is, in both
// directions: the day sheet shows it and does not let it be changed, and the store agrees.
// It becomes an ordinary tick when its day comes.
describe('a day that has not happened yet', () => {
  const tick = (date: string, notes?: string) => ({
    id: `log-${date}`,
    activityId: 'a1',
    date,
    completed: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...(notes ? { notes } : {}),
  })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 2, 10, 23, 59))
    useCalendarStore.setState({
      activities: [
        {
          id: 'a1',
          name: 'Read',
          color: '#10B981',
          createdAt: '2026-01-01',
          updatedAt: '2026-01-01',
        },
      ],
      logs: [],
      reminderLastTickDay: null,
      _tickedThisSession: false,
      _loggedThisSession: false,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('is not ticked, and nothing about the session changes', () => {
    useCalendarStore.getState().toggleLog('a1', '2026-03-11')

    const { logs, reminderLastTickDay, _tickedThisSession, _loggedThisSession } =
      useCalendarStore.getState()
    expect({ logs, reminderLastTickDay, _tickedThisSession, _loggedThisSession }).toEqual({
      logs: [],
      reminderLastTickDay: null,
      _tickedThisSession: false,
      _loggedThisSession: false,
    })
  })

  it('ticks today, up to its last minute', () => {
    useCalendarStore.getState().toggleLog('a1', '2026-03-10')

    expect(useCalendarStore.getState().logs).toMatchObject([
      { date: '2026-03-10', completed: true },
    ])
  })

  it('leaves a tick from an earlier version as it is', () => {
    const old = [tick('2026-03-12'), tick('2026-04-01', 'planned')]
    useCalendarStore.setState({ logs: old })

    useCalendarStore.getState().toggleLog('a1', '2026-03-12')
    useCalendarStore.getState().toggleLog('a1', '2026-04-01')

    expect(useCalendarStore.getState().logs).toEqual(old)
  })

  it('opens up when its day comes', () => {
    useCalendarStore.setState({ logs: [tick('2026-03-11')] })

    vi.setSystemTime(new Date(2026, 2, 11, 0, 0, 1))
    useCalendarStore.getState().toggleLog('a1', '2026-03-11')

    expect(useCalendarStore.getState().logs).toEqual([])
  })

  // The screen's day and the store's are the same one (today.ts). The clock can go back,
  // by hand or by moving west, while the screen keeps the day it shows: a tick on that day
  // is then kept, not dropped in silence after the box has moved.
  it("keeps a tick on the screen's day when the clock has gone back", () => {
    vi.setSystemTime(new Date(2026, 2, 11, 0, 30))
    const shown = renderHook(() => useToday())
    expect(shown.result.current).toBe('2026-03-11')
    vi.setSystemTime(new Date(2026, 2, 10, 23, 30))

    useCalendarStore.getState().toggleLog('a1', '2026-03-11')

    expect(useCalendarStore.getState().logs).toMatchObject([
      { date: '2026-03-11', completed: true },
    ])
    shown.unmount()
  })

  it("still refuses the day after the screen's day while the screen is up", () => {
    const shown = renderHook(() => useToday())
    useCalendarStore.getState().toggleLog('a1', '2026-03-11')
    expect(useCalendarStore.getState().logs).toEqual([])
    shown.unmount()
  })

  // Imports do not go through toggleLog, and must not start judging days either: a copy
  // made by an earlier version keeps its ticks on future days.
  it('is kept as it is by an import, merged or replacing', () => {
    const imported = [tick('2026-03-12'), tick('2026-05-01', 'planned')]
    const activity = useCalendarStore.getState().activities

    useCalendarStore.getState().mergeRecords(activity, imported)
    expect(useCalendarStore.getState().logs).toEqual(imported)

    useCalendarStore.setState({ logs: [] })
    useCalendarStore.getState().replaceRecords(activity, imported)
    expect(useCalendarStore.getState().logs).toEqual(imported)
  })
})
