import { useCallback, useEffect, useRef, useState } from 'react'
import type { Update } from '@tauri-apps/plugin-updater'
import {
  checkForUpdate,
  installFormat,
  openApkFor,
  openDownloads,
  restartApp,
  takeUpdate,
  whatWeMayDo,
  type InstallFormat,
  type TakeStep,
} from '../lib/updater'
import type { UpdateState } from '../components/updates/UpdateNotice'
import { useCalendarStore } from '../store'
import { updatePillDue } from '../lib/updatePill'

/**
 * Everything the app knows about a newer version, in one place.
 *
 * A hook and not four pieces of state in App, because the pill in the header, the card that
 * narrates an install and Settings are views of one situation, and the failure mode of
 * keeping them apart is them disagreeing: the pill saying an update is waiting while
 * Settings offers to look for one.
 *
 * What it will not do is as much of the design as what it will. It asks nothing inside the
 * Microsoft Store, where the Store does the updating; it asks nothing where nothing
 * packaged this copy, because we do not know what we would be replacing; and an automatic
 * check that fails says nothing to anybody, because nobody asked it a question.
 */

/** Once an hour at most. The window coming back is a poor clock; a person alt-tabbing is
 *  not news, and every ask is a request that leaves the machine. */
const ASK_AGAIN_AFTER = 60 * 60 * 1000

export type UpdateStatus =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'up-to-date' }
  | { kind: 'available'; version: string; canInstall: boolean }
  /** Being downloaded or installed right now, which the card above the calendar narrates. */
  | { kind: 'working' }
  /** Installed, and the relaunch did not happen by itself. */
  | { kind: 'restart' }
  | { kind: 'failed' }

export interface Updates {
  /** Whether this copy can be told about updates at all: the menu entry hangs off it. */
  supported: boolean
  /**
   * What the header and the page should be saying, or null for nothing. An offer (see
   * isOffer) is the pill in the header (#325), while its version has visits left
   * (lib/updatePill.ts) and Later has not been pressed in this visit. Anything else
   * narrates an update being taken, in the card above the calendar.
   */
  notice: UpdateState | null
  /** What Settings should be saying. */
  status: UpdateStatus
  /** The version waiting once the pill is not saying it, for the dot. Null while it is. */
  waiting: string | null
  /** The one action: check, update, go to the downloads page, or restart. */
  act: () => void
  /**
   * Ask GitHub, and nothing else, whatever has already been found.
   *
   * Apart from `act` because the caller, and not the state, decides which one it wants. A
   * whole row that can be pressed by somebody running a thumb down a list of settings must
   * never install: installing closes the application and opens it again. Only the small
   * word next to the version does that.
   */
  check: () => void
  /**
   * Later, from the sheet the pill opens or the cross on the card: the pill goes for the
   * rest of this visit and the dot keeps the offer. Later, not no.
   */
  later: () => void
  /**
   * The loose APK, which downloads a file rather than installing, and keeps the offer on the
   * three dots and in the menu instead of only in Settings.
   */
  apk: boolean
  /**
   * On the loose APK, the version out for as long as it is out, whether or not the pill is
   * up: the dot and the menu entry hang off it. Null everywhere else, where `waiting` is
   * what the gear's dot reads.
   */
  offered: string | null
  /** The newer version found, whatever is saying it or not: what an open sheet is about. */
  out: string | null
}

/** What a check found and what may be done about it. */
interface Found {
  version: string
  /** Null on Android: there is a newer version and nothing here can install it. */
  update: Update | null
  canInstall: boolean
}

/** The card's states and the steps of taking an update are the same list, on purpose. */
function asNotice(step: TakeStep): UpdateState {
  return step.step === 'downloading'
    ? { kind: 'downloading', percent: step.percent }
    : { kind: step.step }
}

export function useUpdates(): Updates {
  const hasHydrated = useCalendarStore((s) => s._hasHydrated)
  const enabled = useCalendarStore((s) => s.updatesEnabled)

  // Null while nobody has asked the backend yet, and null again where the answer was that
  // nothing packaged this copy. Both mean the same thing here: show nothing.
  const [format, setFormat] = useState<InstallFormat | null>(null)
  const [found, setFound] = useState<Found | null>(null)
  // The version Later was pressed for, and in which visit: the pill stays away for the
  // rest of that visit only.
  const [laterIn, setLaterIn] = useState<{ version: string; visit: number } | null>(null)
  const pillDue = useCalendarStore((s) =>
    found === null ? false : updatePillDue(found.version, s)
  )
  const visit = useCalendarStore((s) => s._visit)
  const [checking, setChecking] = useState(false)
  /** The answer to a question somebody put, which is the only kind that gets an answer. */
  const [answered, setAnswered] = useState<'up-to-date' | 'failed' | null>(null)
  const [taking, setTaking] = useState<TakeStep | null>(null)
  // The version installed by this copy while it runs, when the relaunch after it did not
  // happen: what is left to do with it is the restart, whatever says so.
  const [installed, setInstalled] = useState<string | null>(null)
  const spendUpdateNotice = useCalendarStore((s) => s.spendUpdateNotice)

  const askedAt = useRef(0)
  const busy = useRef(false)

  const supported = format !== null && whatWeMayDo(format) !== 'silent'

  useEffect(() => {
    let cancelled = false
    installFormat().then((value) => {
      if (!cancelled) setFormat(value)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const look = useCallback(
    async (asked: boolean) => {
      if (busy.current) return
      busy.current = true
      askedAt.current = Date.now()
      if (asked) {
        setChecking(true)
        setAnswered(null)
      }

      try {
        const result = await checkForUpdate(asked, format)
        if (result.kind === 'available') {
          const canInstall = whatWeMayDo(format) === 'install'
          setFound({ version: result.version, update: result.update, canInstall })
        } else if (result.kind === 'none') {
          setFound(null)
          // Kept even when nobody asked. Nothing appears on screen for it, but it is what
          // the sheet says when somebody opens it, and a sheet that knows nothing has only
          // its own buttons to show. A failure is different and is not kept: see 'quiet'.
          setAnswered('up-to-date')
        } else if (result.kind === 'failed') {
          setAnswered('failed')
        }
      } finally {
        busy.current = false
        setChecking(false)
      }
    },
    [format]
  )

  // On opening, and when the window comes back. Twice for the same reason the check-in is
  // sent twice: a phone is closed and opened again, which remounts this, while a desktop
  // is left running for days and never remounts anything.
  //
  // "Comes back" is two signals. A minimised window becomes visible again, but a window
  // that was only covered by another one never stopped being visible, and all it hears
  // when it is brought forward is the focus. Both together, as when a minimised window
  // is restored, still ask once: the first sets askedAt and the second is inside the hour.
  useEffect(() => {
    if (!hasHydrated || !enabled || !supported) return

    void look(false)
    const onBack = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - askedAt.current < ASK_AGAIN_AFTER) return
      void look(false)
    }
    document.addEventListener('visibilitychange', onBack)
    window.addEventListener('focus', onBack)
    return () => {
      document.removeEventListener('visibilitychange', onBack)
      window.removeEventListener('focus', onBack)
    }
  }, [hasHydrated, enabled, supported, look])

  const act = useCallback(() => {
    if (taking?.step === 'restart' || (found !== null && found.version === installed)) {
      void restartApp()
      return
    }
    if (found === null) {
      void look(true)
      return
    }
    if (!found.canInstall) {
      // A desktop is sent to the page that explains the formats, because it has to pick
      // one of eight. A phone has only ever had one file, so it is handed that file, named
      // after the version the card has just announced.
      void (format === 'apk' ? openApkFor(found.version) : openDownloads())
      // Taken: the pill does not come back for this version (#325).
      spendUpdateNotice(found.version)
      return
    }
    // Belt and braces: canInstall is false wherever update is null, and a path that
    // reached takeUpdate with nothing to take would be a crash on somebody's phone.
    if (found.update === null) return
    if (busy.current) return
    busy.current = true
    const version = found.version
    void takeUpdate(found.update, (step) => {
      if (step.step === 'restart') setInstalled(version)
      setTaking(step)
    }).finally(() => {
      busy.current = false
    })
  }, [format, found, installed, look, taking, spendUpdateNotice])

  const check = useCallback(() => {
    void look(true)
  }, [look])

  const laterVersion = found?.version ?? null
  const later = useCallback(() => {
    if (laterVersion !== null) {
      setLaterIn({ version: laterVersion, visit: useCalendarStore.getState()._visit })
    }
    setTaking(null)
  }, [laterVersion])

  const putOff =
    laterIn !== null &&
    found !== null &&
    laterIn.version === found.version &&
    laterIn.visit === visit

  const notice: UpdateState | null =
    taking !== null
      ? asNotice(taking)
      : found !== null && pillDue && !putOff
        ? found.version === installed
          ? { kind: 'installed', version: found.version }
          : found.canInstall
            ? { kind: 'available', version: found.version }
            : format === 'apk'
              ? { kind: 'download', version: found.version }
              : { kind: 'elsewhere', version: found.version }
        : null

  // What Settings says is the same situation the header says, told to somebody who went
  // looking for the setting. While an update is being taken, that is what it says: the
  // card behind Settings is narrating it, and a second "Update" button over an update
  // already running would be offering to do it twice. The failures are the exception and
  // go back to the offer, because trying again is the whole of what there is to do.
  const working: UpdateStatus | null =
    taking === null
      ? found !== null && found.version === installed
        ? { kind: 'restart' }
        : null
      : taking.step === 'downloading' || taking.step === 'installing'
        ? { kind: 'working' }
        : taking.step === 'restart'
          ? { kind: 'restart' }
          : null

  const status: UpdateStatus = checking
    ? { kind: 'checking' }
    : working !== null
      ? working
      : found !== null
        ? { kind: 'available', version: found.version, canInstall: found.canInstall }
        : answered === null
          ? { kind: 'idle' }
          : { kind: answered }

  return {
    supported,
    notice,
    status,
    // Exactly when there is something waiting and the pill is not the one saying it.
    waiting: found !== null && notice === null ? found.version : null,
    act,
    check,
    later,
    apk: format === 'apk',
    offered: format === 'apk' && found !== null ? found.version : null,
    out: found?.version ?? null,
  }
}
