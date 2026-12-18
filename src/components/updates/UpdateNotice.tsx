import { RefreshIcon, XIcon } from '../ui'

/**
 * How an update somebody asked for is going, on a desktop: a card under the header, from
 * the moment Update is pressed to the restart, and how it went if it did not.
 *
 * The offer itself is not here any more. A newer version is a pill in the header that
 * opens a sheet (#325, NoticePill and UpdateSheet): the card took 86 pixels from the
 * calendar for a sentence of 26 letters. This stays a card because it was asked for and
 * says something that is happening: "Daylo will close and open again" hidden would be the
 * app restarting without a word.
 *
 * It says nothing at all in two cases, and neither is an error: a copy from the Microsoft
 * Store, which the Store keeps up to date, and a check that failed without anybody asking.
 */

/** Everything there is to say about a newer version: an offer (isOffer) or a narration. */
export type UpdateState =
  | { kind: 'available'; version: string }
  | { kind: 'downloading'; percent: number | null }
  | { kind: 'installing' }
  | { kind: 'restart' }
  /**
   * Installed by this copy, and the relaunch did not happen; the card that said so was
   * closed. An offer like the others (#325): the pill and its sheet offer the restart.
   */
  | { kind: 'installed'; version: string }
  /** A format the updater cannot replace in place, so it points at the downloads page. */
  | { kind: 'elsewhere'; version: string }
  /**
   * The same situation on a phone, where the word is different because the errand is.
   * A desktop is sent to a page that asks which of eight files is theirs; a phone is
   * handed the one APK there is, by name and by version, and Android itself asks whether
   * to update when it is opened.
   */
  | { kind: 'download'; version: string }
  | { kind: 'unverified' }
  | { kind: 'download-failed' }
  | { kind: 'install-failed' }

/** What the card says: everything but an offer, which is the pill's. */
export type Narration = Exclude<UpdateState, { version: string }>

interface UpdateNoticeProps {
  state: Narration
  /** Pressed on "Restart" when a relaunch did not happen by itself. */
  onAct: () => void
  /** The X, which means later rather than no: the dot on the gear keeps the offer. */
  onLater: () => void
}

/** The sentence, the action, and whether the X is there. One row per state, on purpose. */
function saying(state: Narration): { text: string; action?: string; canDismiss: boolean } {
  switch (state.kind) {
    case 'downloading':
      return {
        text: state.percent === null ? 'Downloading…' : `Downloading… ${state.percent}%`,
        canDismiss: false,
      }
    // One sentence for all three systems. On Windows the installer closes the app and
    // opens it again; on macOS and the AppImage the app relaunches itself once the
    // install returns. Saying it only on Windows would have been true and would have left
    // the other two closing without warning.
    case 'installing':
      return { text: 'Installing. Daylo will close and open again.', canDismiss: false }
    // Only reached when the relaunch did not happen. It is a net, not a step.
    case 'restart':
      return { text: 'Done. Restart Daylo to finish.', action: 'Restart', canDismiss: true }
    // The download arrived and was not signed by the key inside this app. Said plainly,
    // and with what did not happen, because "could not be verified" alone leaves somebody
    // wondering whether their app is now half replaced.
    case 'unverified':
      return {
        text: 'That update could not be verified, so nothing was installed.',
        canDismiss: true,
      }
    case 'download-failed':
      return { text: 'That did not download. You can try again later.', canDismiss: true }
    case 'install-failed':
      return {
        text: 'That did not install. Daylo is still on the version you had.',
        canDismiss: true,
      }
  }
}

export function UpdateNotice({ state, onAct, onLater }: UpdateNoticeProps) {
  const { text, action, canDismiss } = saying(state)

  return (
    <section
      aria-labelledby="update-notice-text"
      data-testid="update-notice"
      className="mb-4 sm:mb-6 rounded-xl border border-gray-200 bg-white px-4 py-3 sm:px-5 sm:py-4"
    >
      {/* min-h-7 so the row keeps its height when the cross goes: without it the card
          drops from 54 to 46 pixels the moment a download starts, and the page under it
          jumps. Measured at 360 and 1440. */}
      <div className="flex min-h-7 items-start gap-3">
        {/* The same icon as its menu entry, so the two are recognisably one thing. In the
            grey the crosses use since the contrast fix, not the lighter one. */}
        <RefreshIcon className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm text-gray-600">
          <span id="update-notice-text" className="font-medium text-gray-900">
            {text}
          </span>{' '}
          {action === undefined ? null : (
            <button
              onClick={onAct}
              className="rounded font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              data-testid="update-notice-action"
            >
              {action}
            </button>
          )}
        </p>
        {canDismiss ? (
          <button
            onClick={onLater}
            aria-label="Later"
            className="-m-2 flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            data-testid="update-notice-later"
          >
            <XIcon className="h-5 w-5" />
          </button>
        ) : null}
      </div>
    </section>
  )
}
