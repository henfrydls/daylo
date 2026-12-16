import { isTauri } from '@tauri-apps/api/core'
import { MAILTO_TO, openMailto } from '../../lib/feedbackInvite'

/** Nothing filled in: no subject, no body, and nothing about the person or their data. */
const HREF = `mailto:${MAILTO_TO}`

/**
 * The address, as a link, for the screens that ask somebody to write to us when something
 * has gone wrong.
 *
 * The same address and the same opening as Send feedback. In the application the click is
 * handed to the opener, because a webview that follows a mailto replaces Daylo with nothing
 * and leaves no way back. In a browser the link opens the mail client itself. If no mail
 * app answers, the address is on the screen to copy, so nothing more is said.
 */
export function WriteToUs() {
  return (
    <a
      href={HREF}
      onClick={(event) => {
        if (!isTauri()) return
        event.preventDefault()
        void openMailto(HREF)
      }}
      className="font-medium text-emerald-700 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
    >
      {MAILTO_TO}
    </a>
  )
}
