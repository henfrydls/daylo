import type { UpdateState } from './UpdateNotice'

/**
 * Whether the card is offering something rather than narrating it: Update, the downloads
 * page, or the APK's download. An offer waits behind the card that says a write failed
 * (#225), because it can be taken later. Anything under way, and how it went, stays on
 * screen under that card: hiding "Daylo will close and open again" would be the app
 * restarting without a word.
 */
export function isOffer(state: UpdateState): boolean {
  return state.kind === 'available' || state.kind === 'elsewhere' || state.kind === 'download'
}
