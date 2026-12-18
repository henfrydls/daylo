import { Button, Modal } from '../ui'
import { CHANGES_URL } from '../../lib/whatsNew'
import { openLink } from '../../lib/openLink'

/**
 * What changed in this version, when its pill is pressed (#325): the app's own dialog,
 * which on a phone is a sheet from the bottom. Asked for, so it takes the focus. The note
 * is the one sentence of changelog.d/RELEASE-NOTE.md; All changes opens the whole list.
 */
interface WhatsNewSheetProps {
  isOpen: boolean
  version: string
  note: string
  onClose: () => void
  /** Where the focus goes once it closes: the pill that opened it has gone. */
  fallbackFocus?: () => HTMLElement | null
}

export function WhatsNewSheet({
  isOpen,
  version,
  note,
  onClose,
  fallbackFocus,
}: WhatsNewSheetProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`What's new in ${version}`}
      takeFocus
      fallbackFocus={fallbackFocus}
      data-testid="whats-new-sheet"
      footer={
        <div className="flex gap-3">
          <Button
            variant="secondary"
            onClick={() => void openLink(CHANGES_URL)}
            className="flex-1"
            data-testid="whats-new-sheet-all"
          >
            All changes
          </Button>
          <Button onClick={onClose} className="flex-1" data-testid="whats-new-sheet-close">
            Got it
          </Button>
        </div>
      }
    >
      <p className="text-sm text-gray-600" data-testid="whats-new-note">
        {note}
      </p>
    </Modal>
  )
}
