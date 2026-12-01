import { ExclamationCircleIcon, XIcon } from '../ui'
import { COULD_NOT_SAVE } from '../../store'
import { useSaveNotice } from '../../store/saveNotice'

/**
 * What Daylo says when the disk refuses a write (#225), in the card the update notice uses
 * and not a toast: there is one way this app tells somebody something, and this is the one
 * moment it knows it is about to lose data and can still prevent it. What was not written
 * is still in memory and Export still works, so the card carries Export itself rather than
 * pointing at Settings, two steps away.
 *
 * It stays until it is closed. When it comes back, and when it goes by itself because the
 * disk works again, is the storage adapter's business (createDeferredStorage).
 */
interface SaveNoticeProps {
  onExport: () => void
}

export function SaveNotice({ onExport }: SaveNoticeProps) {
  const close = useSaveNotice((s) => s.close)

  return (
    <section
      role="alert"
      aria-labelledby="save-notice-text"
      data-testid="save-notice"
      className="mb-4 sm:mb-6 rounded-xl border border-gray-200 bg-white px-4 py-3 sm:px-5 sm:py-4"
    >
      <div className="flex min-h-7 items-start gap-3">
        {/* The icon the notice carried as a toast, in the grey the card's icons use. */}
        <ExclamationCircleIcon
          className="mt-0.5 h-4 w-4 shrink-0 text-gray-500"
          aria-hidden="true"
        />
        <p className="min-w-0 flex-1 text-sm text-gray-600">
          <span id="save-notice-text" className="font-medium text-gray-900">
            {COULD_NOT_SAVE}
          </span>{' '}
          <button
            onClick={onExport}
            className="rounded font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            data-testid="save-notice-export"
          >
            Export
          </button>
        </p>
        <button
          onClick={close}
          aria-label="Dismiss"
          className="-m-2 flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          data-testid="save-notice-dismiss"
        >
          <XIcon className="h-5 w-5" />
        </button>
      </div>
    </section>
  )
}
