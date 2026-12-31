import { useEffect, useRef, type CSSProperties, type ReactNode, type Ref } from 'react'
import { buttonPlace, useCalendarStore, type ButtonPlace } from '../../store'
import { useShallow } from 'zustand/react/shallow'
import {
  useAnimatedPresence,
  useArrival,
  useCheckinFields,
  useDailyReminder,
  useFocusTrap,
  useKeyboardRing,
  useMediaQuery,
} from '../../hooks'
import { Button, ChevronLeftIcon, ChevronRightIcon, Switch, XIcon } from '../ui'
import { WhatGetsSent } from './WhatGetsSent'
import { turnOffCheckin, turnOnCheckin } from '../../lib/checkin'
import { isTauri } from '@tauri-apps/api/core'
import { openLink } from '../../lib/openLink'
import { changesUrlFor, NEWS_VERSION, RELEASE_NOTE, THIS_VERSION } from '../../lib/whatsNew'
import { FEEDBACK_MAILTO } from '../../lib/feedbackInvite'
import type { UpdateStatus } from '../../hooks/useUpdates'
import { count } from '../../lib/plural'
import { focusAsDriven } from '../../lib/quietFocus'
import { DONE_COLORS, doneColor } from '../../lib/colors'
import { DAY_CIRCLE } from '../calendar/rings'
import {
  WEEK_STARTS,
  inWeekOrder,
  weekStartsOn,
  type WeekStart,
  type WeekStartsOn,
} from '../../lib/weekStart'
import { HereRing, NewHere } from '../../whatsNew/NewHere'
import { newsFor } from '../../whatsNew/registry'
import { useLocal } from '../../whatsNew/useLocal'
import type { NewsTarget } from '../../whatsNew/types'
import { ownNews } from '../../lib/news'

/** How long the panel takes to arrive and to leave. */
const TAKES = 250

const WEBSITE = 'https://daylo.henfrydls.com'
const SOURCE = 'https://github.com/henfrydls/daylo'
const LICENSE = 'https://github.com/henfrydls/daylo/blob/main/LICENSE'
const PRIVACY = 'https://daylo.henfrydls.com/privacy/'

interface SettingsProps {
  isOpen: boolean
  onClose: () => void
  onExport: () => void
  onImport: () => void
  /** The same thing the menu entry did, kept whole: in the app it spends the question. */
  onFeedback: () => void
  /** Only Android has them, and the section is not there otherwise. */
  hasReminders: boolean
  /**
   * Opened to look at the reminder: the menu's "Daily reminder". The section is brought
   * into view and its switch takes the focus, so the entry lands somewhere of its own.
   */
  at?: 'reminders' | NewsTarget
  /** About's What's new row: the sheet the pill opens, with what this version drew. */
  onWhatsNew?: () => void
  /**
   * Where the focus goes on closing when what opened Settings has left the page: a tap on
   * a menu entry focuses the entry, and the menu takes it away a moment later.
   */
  fallbackFocus?: () => HTMLElement | null
  /** False on the web and wherever the check-in was compiled out. */
  canCheckIn: boolean
  updates: {
    supported: boolean
    status: UpdateStatus
    /** Ask. Never installs, whatever has been found. */
    check: () => void
    /** The New version button: update, download, or restart, as the status says. */
    install: () => void
  }
  version: string
}

/** A heading with, sometimes, a quiet fact on its right. */
function Section({
  title,
  aside,
  sectionRef,
  children,
}: {
  title: string
  aside?: string
  sectionRef?: Ref<HTMLElement>
  children: ReactNode
}) {
  return (
    <section ref={sectionRef} className="mt-8 first:mt-0">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-base font-semibold text-gray-900">{title}</h3>
        {aside === undefined ? null : <p className="text-sm text-gray-500">{aside}</p>}
      </div>
      <div className="mt-2">{children}</div>
    </section>
  )
}

/** A row that goes somewhere, or does something, with a chevron to say so. */
function GoRow({
  label,
  onClick,
  testId,
}: {
  label: string
  onClick: () => void
  testId?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className="flex min-h-[48px] w-full items-center justify-between gap-3 py-3 text-left text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
    >
      <span>{label}</span>
      <ChevronRightIcon className="h-5 w-5 shrink-0 text-gray-400" aria-hidden="true" />
    </button>
  )
}

/** A row that is a switch, with its own line of explanation under the name. */
function SwitchRow({
  label,
  under,
  heardOnly,
  note,
  checked,
  onChange,
  busy = false,
  testId,
}: {
  label: string
  under?: string
  /**
   * The same thing `under` is, for somebody who is listening instead of looking.
   *
   * A row can be one line on screen and still owe a reader what the switch costs: a
   * screen reader announces the switch and moves on, and whatever is in the next row is
   * found later or not at all. These are words already on the screen somewhere else, not
   * a second version written for machines.
   */
  heardOnly?: string
  /** What it costs, under what it is. Read out with the switch, not left to be found. */
  note?: string
  checked: boolean
  onChange: (next: boolean) => void
  busy?: boolean
  testId?: string
}) {
  const id = `settings-${label.replace(/\W+/g, '-').toLowerCase()}`
  return (
    <div className="flex min-h-[48px] items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-gray-900">{label}</p>
        {under === undefined ? null : (
          <p id={id} className="mt-0.5 text-sm text-gray-500">
            {under}
          </p>
        )}
        {heardOnly === undefined ? null : (
          <p id={`${id}-heard`} className="sr-only">
            {heardOnly}
          </p>
        )}
        {note === undefined ? null : (
          <p id={`${id}-note`} className="mt-0.5 text-sm text-gray-500">
            {note}
          </p>
        )}
      </div>
      <Switch
        checked={checked}
        onChange={onChange}
        label={label}
        describedBy={[
          under === undefined ? null : id,
          heardOnly === undefined ? null : `${id}-heard`,
          note === undefined ? null : `${id}-note`,
        ]
          .filter(Boolean)
          .join(' ')}
        disabled={busy}
        data-testid={testId}
      />
    </div>
  )
}

/**
 * Everything there is to decide, on one surface.
 *
 * A panel on the right where there is room for one, and the whole screen where there is
 * not, which is a width and not a platform: a narrow browser window gets the same thing a
 * phone does. One surface either way, with nothing opening on top of it except the two
 * things that were already their own dialogs, Export and Import.
 */
export function Settings({
  isOpen,
  onClose,
  onExport,
  onImport,
  onFeedback,
  hasReminders,
  at,
  fallbackFocus,
  canCheckIn,
  updates,
  version,
  onWhatsNew,
}: SettingsProps): ReactNode {
  const { shouldRender, isVisible } = useAnimatedPresence(isOpen, TAKES)
  const arrived = useArrival(isVisible)
  const surfaceRef = useRef<HTMLDivElement>(null)
  useFocusTrap(surfaceRef, isOpen, { onEscape: onClose, autoFocus: false, fallbackFocus })

  const counts = useCalendarStore(
    useShallow((s) => ({ activities: s.activities.length, logs: s.logs.length }))
  )
  const checkinEnabled = useCalendarStore((s) => s.checkinEnabled)
  const checkinId = useCalendarStore((s) => s.checkinId)
  const checkinFields = useCheckinFields()
  const updatesEnabled = useCalendarStore((s) => s.updatesEnabled)
  const setUpdatesEnabled = useCalendarStore((s) => s.setUpdatesEnabled)
  const reminder = useDailyReminder()
  // The time field decides its own ring: see useKeyboardRing for why the browser cannot.
  const ring = useKeyboardRing(isOpen)
  // The same width at which the sidebar takes over from the button (lg). With the sidebar
  // there is no button to place, and a setting that changes nothing is not shown.
  const hasSidebar = useMediaQuery('(min-width: 1024px)')

  // Once the surface is in the page, which is a render after it is asked for. After the
  // focus trap has noted what opened it, so closing still gives the focus back there.
  const remindersRef = useRef<HTMLElement>(null)
  const toReminder = isOpen && shouldRender && at === 'reminders'
  useEffect(() => {
    if (!toReminder) return
    const toggle = remindersRef.current?.querySelector<HTMLElement>('[role="switch"]')
    if (toggle) focusAsDriven(toggle)
  }, [toReminder])

  // What this version made new, marked where it is (the visual what's new): New beside it the
  // first times Settings opens after the update, until it is used or has been in sight for
  // 1.5 s, which counts once Settings closes, not while somebody is looking at it.
  const local = useLocal()
  const storedNews = useCalendarStore((s) => s.news)
  const seeNews = useCalendarStore((s) => s.seeNews)
  // Of the news this build carries: in a version in silence, the last version's that had
  // some, so the marks are where that version made things new (lib/whatsNew.ts, NEWS).
  const drawn = newsFor(NEWS_VERSION, local).scenes.map((scene) => scene.id)
  const own = ownNews(storedNews, NEWS_VERSION)
  const newHere = (id: NewsTarget) => own !== null && drawn.includes(id) && !own.seen.includes(id)
  const viewed = useRef(new Set<NewsTarget>())
  useEffect(() => {
    if (isOpen) return
    for (const id of viewed.current) seeNews(id)
    viewed.current.clear()
  }, [isOpen, seeNews])
  const news = (id: NewsTarget) => ({
    show: newHere(id),
    onViewed: () => viewed.current.add(id),
    onUsed: () => seeNews(id),
    // Opened on it from Show me: in sight, its choice focused, and the ring pulses twice.
    shown: isOpen && shouldRender && at === id,
  })

  if (!shouldRender) return null

  const held = `${count(counts.activities, 'activity', 'activities')}, ${count(counts.logs, 'entry', 'entries')}`

  return (
    <div className="fixed inset-0 z-50" data-testid="settings">
      {/* The page behind, dimmed only where it is still visible. */}
      <div
        className={`absolute inset-0 hidden transition-opacity duration-[250ms] sm:block ${
          arrived ? 'bg-black/10 opacity-100' : 'bg-black/10 opacity-0'
        }`}
        onClick={onClose}
        aria-hidden="true"
        // Read by index.css, which dims the scrollbar's strip along with the page.
        data-backdrop="faint"
        data-shown={arrived}
      />
      <div
        ref={surfaceRef}
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        data-testid="settings-surface"
        className={`absolute inset-0 overflow-y-auto bg-white motion-safe:transition-[translate,transform,opacity] motion-safe:duration-[250ms] motion-safe:ease-[var(--ease-emphasized-decel)] sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[25rem] sm:border-l sm:border-gray-200 sm:shadow-xl ${
          arrived ? 'translate-x-0 opacity-100' : 'translate-x-6 opacity-0'
        }`}
      >
        {/* Clear of the notch at the top and of the system's gesture strip at the bottom:
            this surface is fixed to the viewport, so it is outside the wrapper that keeps
            the rest of the app clear of both. */}
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-gray-200 bg-white px-4 pb-3 pt-[calc(0.75rem+var(--inset-top))] sm:px-5 sm:pt-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            data-testid="settings-close"
            className="-ml-2 flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:order-last sm:-mr-2 sm:ml-auto"
          >
            <ChevronLeftIcon className="h-5 w-5 sm:hidden" aria-hidden="true" />
            <XIcon className="hidden h-5 w-5 sm:block" aria-hidden="true" />
          </button>
          <h2 className="text-lg font-semibold text-gray-900">Settings</h2>
        </div>

        <div
          data-testid="settings-scroller"
          className="px-4 pb-[calc(4rem+var(--inset-bottom))] pt-5 sm:px-5"
        >
          {hasReminders ? (
            <Section title="Reminders" sectionRef={remindersRef}>
              {/* With notifications blocked, Android no longer asks (after the second no,
                  or never, below Android 13, when they were turned off in its settings).
                  Asking again would be refused without a word, which is the dead end this
                  replaces (#192): the line says what is wrong and the switch goes to the
                  phone's notification settings for Daylo. Coming back with them allowed
                  turns the reminder on, and the row goes back to what it was. */}
              <SwitchRow
                label="Daily reminder"
                under={
                  reminder.notificationsBlocked
                    ? 'Notifications are off for Daylo. Tap to allow them.'
                    : reminder.enabled
                      ? `At ${reminder.at}`
                      : 'Off'
                }
                checked={reminder.enabled}
                busy={reminder.busy}
                testId="reminder-switch"
                onChange={(next) => {
                  if (next && reminder.notificationsBlocked) void reminder.allowNotifications()
                  else if (next) void reminder.turnOn(reminder.hour, reminder.minute)
                  else void reminder.turnOff()
                }}
              />
              {/* Only once there is a reminder to have a time. A row asking when to send
                  something that is not being sent is a question about nothing, and the
                  line about Android's timing is advice nobody needs yet.

                  Folded with grid rows rather than a height, because the height of this is
                  whatever the time field and a line of text come to, and a number written
                  here would be wrong the first time either of them changed. It is inert
                  while it is away, so a collapsed field is not something Tab finds. */}
              <div
                className={`grid transition-[grid-template-rows] duration-200 ease-[var(--ease-emphasized-decel)] motion-reduce:transition-none ${
                  reminder.enabled ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                }`}
                data-testid="reminder-details"
              >
                <div
                  className="overflow-hidden"
                  inert={!reminder.enabled}
                  aria-hidden={reminder.enabled ? undefined : 'true'}
                >
                  <div className="flex min-h-[48px] items-center justify-between gap-3 py-3">
                    <label htmlFor="reminder-time" className="text-gray-900">
                      Time
                    </label>
                    <input
                      id="reminder-time"
                      type="time"
                      value={`${String(reminder.hour).padStart(2, '0')}:${String(reminder.minute).padStart(2, '0')}`}
                      onChange={(e) => {
                        const [h, m] = e.target.value.split(':').map(Number)
                        if (Number.isFinite(h) && Number.isFinite(m)) reminder.changeTime(h, m)
                      }}
                      onFocus={ring.onFocus}
                      onBlur={ring.onBlur}
                      data-testid="reminder-time"
                      className={`rounded-lg bg-transparent px-2 py-1 text-right text-gray-500 focus:outline-none ${
                        ring.visible ? 'ring-2 ring-emerald-500' : ''
                      }`}
                    />
                  </div>
                  {/* Nothing while the phone has not answered: a guess drawn now would be
                      swapped for the real answer a moment later, in front of the person. */}
                  {reminder.punctuality === 'unknown' ? null : reminder.punctuality ===
                    'inexact' ? (
                    // The same words as the offer that turned it on. Not "a few minutes
                    // late": without the permission an inexact alarm has been measured
                    // over an hour late on a phone left asleep.
                    <p className="pb-3 text-sm text-gray-500">
                      It arrives around this time. Android picks the exact moment.
                    </p>
                  ) : reminder.punctuality === 'exact' ? (
                    <p className="pb-3 text-sm text-gray-500">
                      Android may deliver it a few minutes late.
                    </p>
                  ) : (
                    <>
                      {/* Two sentences and a row rather than a dialog: the permission is
                          granted on a screen that belongs to the phone, so all the app can
                          do is say what is happening and open the door to it. The row goes
                          away by itself when the person comes back having granted it. */}
                      <p className="text-sm text-gray-500">
                        Android may send this an hour or more late, unless Daylo is allowed to
                        remind you on time.
                      </p>
                      <GoRow
                        label="Allow on-time reminders"
                        onClick={() => void reminder.askForTime()}
                        testId="reminder-exact"
                      />
                    </>
                  )}
                </div>
              </div>
              {reminder.failure === null ? null : (
                <p className="py-3 text-sm text-gray-500">{`The phone would not set it: ${reminder.failure}`}</p>
              )}
            </Section>
          ) : null}

          <Section title="Calendar">
            <DoneColorRow />
            <WeekStartRow news={news('week-start')} />
            {hasSidebar ? null : <ActivitiesButtonRow />}
          </Section>

          <Section title="Data" aside={held}>
            <GoRow label="Export" onClick={onExport} testId="settings-export" />
            <GoRow label="Import" onClick={onImport} testId="settings-import" />
          </Section>

          <Section title="Privacy">
            {canCheckIn ? (
              <>
                <SwitchRow
                  label="Anonymous check-in"
                  heardOnly="Says the app is still in use. Turning it off deletes the random number."
                  checked={checkinEnabled}
                  testId="checkin-switch"
                  onChange={(next) => {
                    if (next) void turnOnCheckin()
                    else void turnOffCheckin()
                  }}
                />
                <div className="py-1">
                  <WhatGetsSent fields={checkinFields} id={checkinId} />
                </div>
              </>
            ) : null}
            {updates.supported ? (
              <SwitchRow
                label="Check for new versions"
                checked={updatesEnabled}
                testId="updates-switch"
                onChange={setUpdatesEnabled}
              />
            ) : null}
            <FeedbackRow onFeedback={onFeedback} />
          </Section>

          <Section title="About">
            {/* Two rows of the same shape, one per version, each with its label: the
                number this copy is, and the one it can get. */}
            <div className="flex min-h-[48px] items-center justify-between gap-3 py-3">
              {updates.supported ? (
                // The whole row asks and never installs: it is wide, it is in a list
                // somebody scrolls with a thumb, and installing closes Daylo and opens it
                // again. Only the button in the row below does that.
                <button
                  type="button"
                  onClick={updates.check}
                  data-testid="settings-check"
                  className="-mx-1 flex min-h-[44px] flex-1 items-center justify-between gap-3 rounded-lg px-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <span className="min-w-0">
                    <span className="block text-gray-900">Your version</span>
                    {/* Hidden from screen readers, who read it in the region below
                        instead: inside the button it would also be part of the row's
                        name, and the same words would be said twice. */}
                    {quiet(updates.status) === null ? null : (
                      <span
                        className="mt-0.5 block text-sm text-gray-500"
                        aria-hidden="true"
                        data-testid="settings-update-status"
                      >
                        {quiet(updates.status)}
                      </span>
                    )}
                  </span>
                  <span className="text-gray-500">{version}</span>
                </button>
              ) : (
                <>
                  <span className="text-gray-900">Your version</span>
                  <span className="text-gray-500">{version}</span>
                </>
              )}
            </div>
            {/* The one live region in About, and it holds the content itself rather than a
                copy of it, so each state is read once whether Settings opens on it or it
                changes while Settings is open. It is in the page from the first frame,
                because a live region that arrives with its text is one most screen readers
                do not read; that is also why opening Settings announces nothing. Outside
                the row that asks, so it is not part of that button's name. */}
            <div aria-live="polite" data-testid="settings-update-heard">
              {/* The quiet line for screen readers: the one under the label is hidden
                  from them, or it would be read again as part of the row's name. */}
              <p className="sr-only">{updates.supported ? (quiet(updates.status) ?? '') : ''}</p>
              {updates.supported ? (
                <NewVersion status={updates.status} onInstall={updates.install} />
              ) : null}
            </div>
            {/* What changed in this version, for whoever did not open the pill that said
                it, and the way to the whole list (#194). There in every version with a note,
                including one that shipped in silence: nobody is interrupted by a row. */}
            {RELEASE_NOTE === '' ? null : onWhatsNew ? (
              <button
                type="button"
                data-testid="settings-whats-new"
                onClick={onWhatsNew}
                aria-haspopup="dialog"
                className="flex min-h-[48px] w-full items-center justify-between gap-3 py-3 text-left text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <span className="min-w-0">
                  <span className="block">What&apos;s new in {THIS_VERSION}</span>
                  <span className="mt-0.5 block text-sm text-gray-500">{RELEASE_NOTE}</span>
                </span>
                <ChevronRightIcon className="h-5 w-5 shrink-0 text-gray-400" aria-hidden="true" />
              </button>
            ) : (
              <a
                href={changesUrlFor(THIS_VERSION)}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="settings-whats-new"
                onClick={(event) => {
                  // As in Away below: decided now, before the webview follows the link.
                  if (!isTauri()) return
                  event.preventDefault()
                  void openLink(changesUrlFor(THIS_VERSION))
                }}
                className="flex min-h-[48px] w-full items-center justify-between gap-3 py-3 text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <span className="min-w-0">
                  <span className="block">What&apos;s new in {THIS_VERSION}</span>
                  <span className="mt-0.5 block text-sm text-gray-500">{RELEASE_NOTE}</span>
                </span>
                <ChevronRightIcon className="h-5 w-5 shrink-0 text-gray-400" aria-hidden="true" />
              </a>
            )}
            <div className="py-3">
              <p className="text-gray-900">Made by DLSLabs</p>
              <p className="mt-0.5 text-sm text-gray-500">Henfry De Los Santos</p>
            </div>
            {/* Centred, which is the one thing Henfry asked for after the round. They are
                not rows: nothing lines up with them above, and left-aligned they read as a
                fifth row that lost its chevron. Both widths, because the panel on a desktop
                is the same list in a narrower box. */}
            <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 py-3 text-sm">
              <Away href={WEBSITE}>Website</Away>
              <Away href={SOURCE}>Source code</Away>
              <Away href={LICENSE}>License</Away>
              <Away href={PRIVACY} testId="settings-privacy">
                Privacy policy
              </Away>
            </div>
          </Section>
        </div>
      </div>
    </div>
  )
}

/**
 * The color a completed day takes in the month (#207), or None for no color at all, which
 * is the month as it was before: the dots and nothing under them.
 *
 * Radios, and real ones: one tab stop, the arrow keys move and choose, and a screen
 * reader says the group's name, each color's name and which is chosen without anything
 * written for it. Each has its name under it on the screen as well, because five pale
 * fills are not something everybody can tell apart, and under forced colours the fills
 * are gone and the names are all there is.
 *
 * There is no Save: it is a preference like the switches above it, and the month behind
 * the panel changes as it is pressed, which on a computer is the preview.
 */
function DoneColorRow() {
  const chosen = doneColor(useCalendarStore((s) => s.doneColor))
  const setDoneColor = useCalendarStore((s) => s.setDoneColor)
  // The person's own dots on the sample, so it is their month and not a drawing of one.
  const dots = useCalendarStore(useShallow((s) => s.activities.slice(0, 2).map((a) => a.color)))
  return (
    <fieldset className="pb-3" data-testid="done-color" aria-describedby="done-color-about">
      {/* The top of the row is on the legend: a fieldset's own padding goes under it. */}
      <legend className="pt-3 text-gray-900">Completed days</legend>
      <p id="done-color-about" className="mt-0.5 text-sm text-gray-500">
        The color of a day in the month once something is done. The year stays green.
      </p>
      <div className="mt-3 grid grid-cols-6 gap-1">
        {DONE_COLORS.map((color) => (
          <label
            key={color.id}
            className="flex min-w-0 cursor-pointer flex-col items-center gap-1.5 text-xs"
          >
            <input
              type="radio"
              name="done-color"
              value={color.id}
              checked={chosen.id === color.id}
              onChange={() => setDoneColor(color.id)}
              // An id from a later build is drawn as Green and shows Green chosen, and a
              // radio already checked fires no change: the click is what makes it green (#322).
              onClick={() => setDoneColor(color.id)}
              className={color.id === 'none' ? 'done-swatch done-swatch-none' : 'done-swatch'}
              style={{ '--swatch': color.fill, '--swatch-edge': color.edge } as CSSProperties}
              data-testid={`done-color-${color.id}`}
            />
            <span
              className={chosen.id === color.id ? 'font-semibold text-gray-900' : 'text-gray-600'}
            >
              {color.name}
            </span>
          </label>
        ))}
      </div>
      {/* Seven days as the month draws them, two of them with nothing done. The fills are
          pale enough that a swatch alone does not say what the month will look like, and
          on a phone this panel covers the month. A picture, not a control. Its numbers sit
          in the month's circle, which grows with the phone's text (see DAY_CIRCLE). */}
      <div
        className="mt-4 grid grid-cols-7 overflow-hidden rounded-lg border border-gray-200"
        aria-hidden="true"
        data-testid="done-color-sample"
      >
        {[8, 9, 10, 11, 12, 13, 14].map((day, at) => {
          const isDone = at !== 3 && at !== 6
          return (
            <div
              key={day}
              className={`min-h-[52px] p-1.5 ${at < 6 ? 'border-r border-gray-200' : ''}`}
              style={{ backgroundColor: isDone ? chosen.fill : '#fff' }}
            >
              <span className={`${DAY_CIRCLE} text-gray-900`}>{day}</span>
              {isDone ? (
                <div className="mt-1 flex h-2 items-center gap-0.5">
                  {(dots.length > 0 ? dots : ['#10B981'])
                    .slice(0, at % 2 === 0 ? 2 : 1)
                    .map((c, i) => (
                      <span
                        key={i}
                        className="h-2 w-2 rounded-full forced-color-adjust-none"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </fieldset>
  )
}

/** The tick in the corner of the chosen card, in the two rows that are cards. */
function ChosenMark() {
  return (
    <svg
      className="absolute right-2.5 top-2.5 h-4 w-4 text-emerald-700"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 8.5l3.2 3.2L13 5" />
    </svg>
  )
}

const WEEK_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/**
 * The day the week starts on (#348), in the month, the year and each activity's weeks.
 *
 * The same two cards as the activities button below, radios and all. Where that row has a
 * drawing of the phone, each card has the week's seven letters in the order it gives
 * them: on a phone Settings covers the calendar, and the letters are the preview. They
 * are hidden from a screen reader, whose name for each choice is the day alone.
 *
 * No line under it: the rows that have one warn of an exception or a cost, and this has
 * neither. With the phone's text large enough that the letters would not fit beside the
 * tick, they are not drawn, and they keep their row so the name stays clear of the tick.
 */
interface NewsMark {
  show: boolean
  onViewed: () => void
  onUsed: () => void
  shown: boolean
}

function WeekStartRow({ news }: { news: NewsMark }) {
  const chosen = weekStartsOn(useCalendarStore((s) => s.weekStart))
  const setWeekStart = useCalendarStore((s) => s.setWeekStart)
  const choose = (day: WeekStart) => {
    setWeekStart(day)
    news.onUsed()
  }
  const row = useRef<HTMLFieldSetElement>(null)
  // Show me: brought into sight, with the focus on the choice made, ready for the arrows.
  useEffect(() => {
    if (!news.shown) return
    row.current?.scrollIntoView?.({ block: 'center' })
    const checked = row.current?.querySelector<HTMLElement>('input:checked')
    if (checked) focusAsDriven(checked)
  }, [news.shown])
  return (
    <fieldset
      ref={row}
      className="relative pb-3"
      data-testid="week-start"
      aria-describedby={news.show ? 'week-start-new' : undefined}
    >
      {news.shown && !news.show ? <HereRing /> : null}
      <legend className="pt-3 text-gray-900">
        Week starts on{' '}
        {/* Out of the group's name, which stays "Week starts on": New is its description,
            read through aria-describedby, which reaches hidden text by its id. */}
        <span aria-hidden="true">
          <NewHere
            id="week-start"
            show={news.show}
            onViewed={news.onViewed}
            describedById="week-start-new"
          />
        </span>
      </legend>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {WEEK_STARTS.map((day) => {
          const on = weekStartsOn(day.id) === chosen
          return (
            <label key={day.id} className="relative cursor-pointer">
              <input
                type="radio"
                name="week-start"
                value={day.id}
                checked={on}
                onChange={() => choose(day.id)}
                // The same for a day from a later build, which shows Sunday chosen (#322).
                onClick={() => choose(day.id)}
                className="peer sr-only"
                data-testid={`week-start-${day.id}`}
              />
              <span
                className={`@container flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-lg border px-3 pb-2.5 pt-3 text-sm peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-emerald-500 ${
                  on
                    ? 'border-emerald-700 bg-emerald-50 font-semibold text-gray-900 ring-1 ring-emerald-700'
                    : 'border-gray-200 text-gray-600'
                }`}
              >
                <WeekLetters startsOn={weekStartsOn(day.id)} />
                {day.name}
              </span>
              {on ? <ChosenMark /> : null}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

/**
 * The seven letters of a week, at the size of the year's. Narrower than the card by the
 * tick's corner on each side, and invisible in a card under eight times its text across:
 * with the phone's text at 160% or more no width of phone fits them.
 */
function WeekLetters({ startsOn }: { startsOn: WeekStartsOn }) {
  return (
    <span
      className="grid w-[calc(100%-36px)] max-w-[92px] grid-cols-7 text-center text-[10px] font-semibold uppercase leading-none text-gray-500 @max-[8em]:invisible"
      aria-hidden="true"
    >
      {inWeekOrder(WEEK_LETTERS, startsOn).map((letter, index) => (
        <span key={index}>{letter}</span>
      ))}
    </span>
  )
}

const BUTTON_PLACES: { id: ButtonPlace; name: string }[] = [
  { id: 'top', name: 'At the top' },
  { id: 'floating', name: 'Bottom corner' },
]

/**
 * Where the button that opens the activities sits on a screen with no sidebar (#209).
 *
 * Two radios, and real ones: one tab stop, the arrow keys move and choose, and a screen
 * reader says the group's name, each place's name and which is chosen. Each is a small
 * drawing of the screen with the button where it would be, because "floating" is a word
 * for people who build apps, and the drawing needs none.
 *
 * No Save: it is a preference like the switches around it, and on a narrow window the
 * button behind the panel moves as it is pressed.
 */
function ActivitiesButtonRow() {
  const chosen = buttonPlace(useCalendarStore((s) => s.activitiesButton))
  const setActivitiesButton = useCalendarStore((s) => s.setActivitiesButton)
  return (
    <fieldset
      className="pb-3"
      data-testid="activities-button-place"
      aria-describedby="activities-button-about"
    >
      {/* The top of the row is on the legend: a fieldset's own padding goes under it. */}
      <legend className="pt-3 text-gray-900">Activities button</legend>
      <p id="activities-button-about" className="mt-0.5 text-sm text-gray-500">
        In the corner it can cover a day.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {BUTTON_PLACES.map((place) => {
          const on = chosen === place.id
          return (
            <label key={place.id} className="relative cursor-pointer">
              <input
                type="radio"
                name="activities-button"
                value={place.id}
                checked={on}
                onChange={() => setActivitiesButton(place.id)}
                // The same for a place from a later build, which shows the top chosen (#322).
                onClick={() => setActivitiesButton(place.id)}
                className="peer sr-only"
                data-testid={`activities-button-${place.id}`}
              />
              {/* Chosen is said three ways that are not a color: the tick, the darker
                  edge and the heavier name. */}
              <span
                className={`flex flex-col items-center gap-2 rounded-lg border px-3 pb-2.5 pt-3 text-sm peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-emerald-500 ${
                  on
                    ? 'border-emerald-700 bg-emerald-50 font-semibold text-gray-900 ring-1 ring-emerald-700'
                    : 'border-gray-200 text-gray-600'
                }`}
              >
                <PlaceDrawing place={place.id} />
                {place.name}
              </span>
              {on ? <ChosenMark /> : null}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

/** A phone the size of a thumbnail, with the button where that place puts it. */
function PlaceDrawing({ place }: { place: ButtonPlace }) {
  return (
    <svg className="h-14 w-10" viewBox="0 0 40 56" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="38" height="54" rx="6" className="fill-white stroke-gray-300" />
      {/* The top bar, and the grid of days under it. */}
      <path d="M1 15h38" className="stroke-gray-300" />
      <rect x="5" y="7" width="9" height="4" rx="2" className="fill-gray-300" />
      {[21, 28, 35, 42].map((y) =>
        [5, 13, 21, 29].map((x) => (
          <rect
            key={`${x}-${y}`}
            x={x}
            y={y}
            width="6"
            height="5"
            rx="1"
            className="fill-gray-200"
          />
        ))
      )}
      {place === 'top' ? (
        <rect x="23" y="5.5" width="12" height="7" rx="2" className="fill-emerald-600" />
      ) : (
        <circle
          cx="31"
          cy="46"
          r="5.5"
          className="fill-emerald-600 stroke-white"
          strokeWidth={1.5}
        />
      )}
    </svg>
  )
}

/**
 * What sits under "Your version", the way "Off" sits under "Daily reminder". Nothing when
 * nothing is known, because a screen that opens knowing nothing claims nothing, and
 * nothing while an update is under way, because the row below says so. With a newer
 * version out it says so here too: after its three visits the pill has left the header
 * (#325), and this is where to look, with the button in the row below.
 */
function quiet(status: UpdateStatus): string | null {
  switch (status.kind) {
    case 'checking':
      return 'Checking…'
    case 'up-to-date':
      return 'Up to date'
    case 'available':
      return 'Update available'
    case 'failed':
      return 'Could not check just now.'
    default:
      return null
  }
}

/** What the button in the New version row says, or null while there is nothing to press. */
function offer(status: UpdateStatus): string | null {
  switch (status.kind) {
    // The button does what it says. Where Daylo can replace itself this updates; where it
    // cannot (a phone, a .deb, an unknown format) pressing it fetches a file or opens the
    // downloads page, and Download is the word the sheet on the phone uses for that.
    case 'available':
      return status.canInstall ? `Update to ${status.version}` : `Download ${status.version}`
    case 'restart':
      return 'Restart to finish'
    default:
      return null
  }
}

/**
 * The second row, there only while there is a newer version to talk about. It follows the
 * status alone: the pill in the header may still be up and saying the same thing, and
 * Settings offering nothing then was a dead end for whoever came here.
 */
function NewVersion({ status, onInstall }: { status: UpdateStatus; onInstall: () => void }) {
  if (status.kind !== 'available' && status.kind !== 'working' && status.kind !== 'restart') {
    return null
  }
  const word = offer(status)
  return (
    <div
      className="flex min-h-[48px] items-center justify-between gap-3 pb-3"
      data-testid="settings-new-version"
    >
      <span className="text-gray-900">New version</span>
      {word === null ? (
        <span className="text-gray-500">Updating…</span>
      ) : (
        // The app's green button is white on emerald-500, 2.47:1, and this one carries the
        // version. Emerald-700 is over 5:1. Marked important because it has to win over
        // the variant's own background, whatever order the two end up in the stylesheet.
        <Button
          size="sm"
          onClick={onInstall}
          data-testid="settings-update"
          className="bg-emerald-700! hover:bg-emerald-800!"
        >
          {word}
        </Button>
      )}
    </div>
  )
}

/**
 * Send feedback, as a row rather than a word at the foot of the screen.
 *
 * An anchor, because in a browser there is nobody else to open the letter. `openMailto`
 * says as much in its own comment, "lets the anchor's own navigation do the work", and
 * for as long as this has existed there was no anchor: the menu entry it grew out of was
 * a button, so on the web pressing it did nothing at all and said nothing either.
 *
 * Inside the application the click is taken instead and handed to the question, because a
 * webview that follows a mailto replaces Daylo with nothing and leaves no way back. No
 * target either way: a new tab for a mail client is a blank tab left behind.
 */
function FeedbackRow({ onFeedback }: { onFeedback: () => void }) {
  return (
    <a
      href={FEEDBACK_MAILTO}
      onClick={(event) => {
        if (!isTauri()) return
        event.preventDefault()
        onFeedback()
      }}
      data-testid="settings-feedback"
      className="flex min-h-[48px] w-full items-center justify-between gap-3 py-3 text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
    >
      <span className="min-w-0">
        <span className="block">Send feedback</span>
        {/* Two sentences for one row, because the row does two different things and the
            line under it was true in neither. In the application it opens the question,
            where the star is sent the instant it is pressed: there is no draft and no
            Send for it, the tap is the answer. "Only what you type, and only when you
            press Send" told somebody their press was private when it was not, which is
            the kind of sentence that costs more than saying nothing would have. In a
            browser the row is the mailto it has always been, and there Daylo really does
            send nothing: the mail client does, when that person sends it.

            One sentence covering both would have to be vague enough to be useless in
            each, so there are two and a test says they differ. */}
        <span className="mt-0.5 block text-sm text-gray-500">
          {isTauri()
            ? 'A star is sent the moment you press it. What you write is sent when you press Send.'
            : 'This opens your email. Daylo sends nothing itself.'}
        </span>
      </span>
      <ChevronRightIcon className="h-5 w-5 shrink-0 text-gray-400" aria-hidden="true" />
    </a>
  )
}

/** A link that leaves Daylo, which inside the application must not happen in the window. */
function Away({ href, testId, children }: { href: string; testId?: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-testid={testId}
      onClick={(event) => {
        // Decided now, not when the opening finishes: by then the webview has already
        // followed the link, and preventing a default that has happened prevents nothing.
        if (!isTauri()) return
        event.preventDefault()
        void openLink(href)
      }}
      className="font-medium text-emerald-700 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
    >
      {children}
    </a>
  )
}
