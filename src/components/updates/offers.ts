import type { Narration, UpdateState } from './UpdateNotice'

/** An offer of a newer version (#325): what the pill in the header says. */
export type Offer = Extract<UpdateState, { version: string }>

/**
 * Whether there is a newer version on offer rather than an update being taken: Update, the
 * downloads page, or the APK's download. An offer is the pill in the header and the sheet
 * it opens (#325); anything under way, and how it went, is the card above the calendar
 * (UpdateNotice), which stays on screen under the card that says a write failed: hiding
 * "Daylo will close and open again" would be the app restarting without a word.
 */
export function isOffer(state: UpdateState): state is Offer {
  return (
    state.kind === 'available' ||
    state.kind === 'elsewhere' ||
    state.kind === 'download' ||
    state.kind === 'installed'
  )
}

/** The narration, when `state` is not an offer. */
export function isNarration(state: UpdateState): state is Narration {
  return !isOffer(state)
}
