import { Button, Modal } from '../ui'

/**
 * A newer version, in the app's own dialog: a sheet from the bottom on a phone, in the
 * middle from 640px. It opens when the pill in the header is pressed (#325), and never by
 * itself: on the loose APK it used to come up on its own, over the calendar.
 *
 * Asked for, so it takes the focus, as Export does. Its button does what this copy can do
 * with the version: Download on the APK, which hands over the file; Update on a desktop
 * that replaces itself, where the card above the calendar then narrates the install; and
 * Downloads page on a format that cannot, such as a .deb. Restart when this copy installed
 * it and the relaunch did not happen: the version is ready, and only needs Daylo again.
 */

interface UpdateSheetProps {
  isOpen: boolean
  version: string
  /** The word on the button. */
  action?: 'Download' | 'Update' | 'Downloads page' | 'Restart'
  /** Takes the version, whichever way this copy can. */
  onDownload: () => void
  /** Later, the cross, the backdrop, Escape and Android's back. Later, not no. */
  onLater: () => void
  /** Where the focus goes once it closes, when the pill that opened it has gone. */
  fallbackFocus?: () => HTMLElement | null
}

const BODY_ID = 'update-sheet-text'

export function UpdateSheet({
  isOpen,
  version,
  action = 'Download',
  onDownload,
  onLater,
  fallbackFocus,
}: UpdateSheetProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onLater}
      title={action === 'Restart' ? `Daylo ${version} is ready` : `Daylo ${version} is out`}
      describedBy={BODY_ID}
      takeFocus
      fallbackFocus={fallbackFocus}
      data-testid="update-sheet"
      footer={
        <div className="flex gap-3">
          <Button
            variant="secondary"
            onClick={onLater}
            className="flex-1"
            data-testid="update-sheet-later"
          >
            Later
          </Button>
          <Button onClick={onDownload} className="flex-1" data-testid="update-sheet-download">
            {action}
          </Button>
        </div>
      }
    >
      {/* Without it the sheet is a title and two buttons with nothing between them, and
          what somebody wants to know before replacing an app is that nothing is lost. */}
      <p id={BODY_ID} className="text-sm text-gray-600">
        Your habits and your days stay as they are.
      </p>
    </Modal>
  )
}
