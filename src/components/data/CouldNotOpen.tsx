import { useState } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { useRescueStore } from '../../store/rescue'
import { saveCopy, startAgain } from '../../lib/rescueCopy'
import { WriteToUs } from '../ui/WriteToUs'

/**
 * The screen for the one failure that used to have no screen at all.
 *
 * When hydration threw, `_hasHydrated` stayed false and App returned the loading skeleton
 * for ever. No header, so no Settings, so no Export: the activities were sitting on the
 * disk and there was no way left to reach them, and nothing on screen said anything had
 * happened. For an app whose argument is that the data is yours, that is the worst
 * ten lines in it.
 *
 * Two rules hold this together, and both are about not depending on what just broke:
 *
 * It reads nothing from the calendar store. That store is the thing that failed.
 *
 * What it hands back is the raw text off the disk, never anything parsed, because parsing
 * is what did not work. A file Daylo cannot read is still a file somebody else can: a text
 * editor, another device, or us.
 */
export function CouldNotOpen() {
  const failure = useRescueStore((state) => state.failure)
  const copied = useRescueStore((state) => state.copied)
  const startingAgain = useRescueStore((state) => state.startingAgain)
  const [said, setSaid] = useState<{ good: boolean; text: string } | null>(null)
  // A download started, which is not the same as a file on the disk: see below.
  const [toConfirm, setToConfirm] = useState(false)

  if (failure === null) return null

  const save = async () => {
    if (failure.raw === null) return
    setSaid(null)
    const outcome = await saveCopy(failure.raw, 'daylo-unopened')
    // Only a copy that was really written opens the way to starting again: a closed save
    // window and a failed save leave everything as it was. And only the save window knows
    // it was written. A browser download, and Android without a save window, say "saved"
    // as the download starts, whether or not the file ever arrives, so there the person
    // says they have it before anything can be deleted.
    if (outcome?.good && outcome.certain) useRescueStore.getState().copyWasSaved(failure.raw)
    else if (outcome?.good) setToConfirm(true)
    setSaid(outcome)
  }

  // startAgain checks for itself that the copy exists and is of what is on the disk, and
  // refuses otherwise. When it does, nothing was removed, and that is what this says.
  const again = async () => {
    if (await startAgain()) return
    setSaid({
      good: false,
      text: 'Daylo could not start again. Your data is still on this device.',
    })
  }

  // A browser has private windows and site data; the installed app has neither, so there
  // the sentence says what to do instead.
  const installed = isTauri()
  const canStartAgain = copied !== null && copied === failure.raw

  return (
    <div
      className="flex min-h-[100dvh] flex-col items-center justify-center bg-gray-50 px-6 pt-[var(--inset-top)] pb-[var(--inset-bottom)]"
      data-testid="could-not-open"
    >
      <div className="w-full max-w-md space-y-4 rounded-xl border border-gray-200 bg-white p-6">
        <h1 className="text-lg font-semibold text-gray-900">Daylo could not open your data</h1>

        {failure.reason === 'unreadable' ? (
          <>
            {/* First, because it is the only thing somebody wants to know in that second. */}
            <p className="text-sm text-gray-600">
              Your data is still on this device, unchanged. Daylo could not read the file it is kept
              in.
            </p>
            {/* The address lives in here and not at the foot, because what makes it useful is
                having a copy to attach, and a copy only exists on this branch. Under the other
                failure it was an invitation to send nothing, about a problem that is not there. */}
            <p className="text-sm text-gray-600">
              Save a copy first, and send it to <WriteToUs /> so we can help you get it back.
            </p>
          </>
        ) : installed ? (
          /* Not a damaged file, and it must not read like one: there is nothing wrong with
             the data, and saying there is sends somebody looking for damage to repair. */
          <p className="text-sm text-gray-600">
            Daylo cannot reach the place it keeps your data. Close Daylo and open it again. If it
            stays like this, write to us at <WriteToUs />.
          </p>
        ) : (
          <p className="text-sm text-gray-600">
            Daylo cannot reach its storage. This happens in some private windows or with site data
            turned off. Nothing is lost: allow storage again and everything will be there.
          </p>
        )}

        {failure.raw === null ? null : (
          <button
            type="button"
            onClick={() => void save()}
            data-testid="could-not-open-save"
            className="min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
          >
            Save a copy
          </button>
        )}

        {said === null ? null : (
          <p
            className={`text-sm ${said.good ? 'text-gray-600' : 'text-red-600'}`}
            aria-live="polite"
            data-testid={said.good ? 'could-not-open-saved' : 'could-not-open-failed'}
          >
            {said.text}
          </p>
        )}

        {/* One line and no dialog: the person says they have the file. */}
        {toConfirm && failure.raw !== null ? (
          <label className="flex min-h-[44px] items-center gap-3 text-sm text-gray-900">
            <input
              type="checkbox"
              checked={canStartAgain}
              onChange={(event) => {
                if (failure.raw === null) return
                if (event.target.checked) useRescueStore.getState().copyWasSaved(failure.raw)
                else useRescueStore.getState().forgetCopy()
              }}
              data-testid="could-not-open-have-it"
              className="h-5 w-5 rounded border-gray-300 accent-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-500"
            />
            I have the saved file
          </label>
        ) : null}

        {/* The way forward, and the only button in Daylo that deletes on purpose: it does not
            exist until the copy does. Below the line that says the copy was saved, so it is
            read after it. */}
        {canStartAgain ? (
          <>
            <p className="text-sm text-gray-600">
              The copy you saved stays where you put it. You can import it later if it can be
              repaired.
            </p>
            <button
              type="button"
              onClick={() => void again()}
              disabled={startingAgain}
              data-testid="could-not-open-start-again"
              className="min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:cursor-default disabled:opacity-60"
            >
              Start again with an empty Daylo
            </button>
          </>
        ) : null}
      </div>
    </div>
  )
}
