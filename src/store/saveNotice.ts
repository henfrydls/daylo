import { create } from 'zustand'

/**
 * The card that says a write failed (#225).
 *
 * A store of its own, like the rescue store, because the failure is found in the storage
 * adapter, which runs underneath the calendar store and cannot reach App's state, and App
 * is where the card is drawn and where Export opens. Nothing here is persisted: it is about
 * this session's disk, and a write that fails is the one thing this store cannot rely on.
 */
interface SaveNoticeState {
  /** The card is on screen. */
  up: boolean
  /**
   * It has come up in this session, closed or not. App reads it to keep everything else
   * that interrupts out of the way for the rest of the session, so that closing this card
   * never opens another thing straight after it.
   */
  shown: boolean
  /**
   * A run of failed writes is going on: from the first one until a write goes through,
   * whether the card is up or was closed. A new session does not take `shown` back while
   * this holds, so the session stays the card's until the disk works again (#326).
   */
  failing: boolean
  /**
   * `shown` is kept only because a new session started during the run, not because the
   * card came up in this one. The write that ends the run gives that session back.
   */
  heldForFailing: boolean
  show: () => void
  /**
   * Closed by the person, gone by itself after its ten seconds, or taken down by a write
   * that went through.
   */
  close: () => void
}

export const useSaveNotice = create<SaveNoticeState>((set) => ({
  up: false,
  shown: false,
  failing: false,
  heldForFailing: false,
  show: () => set({ up: true, shown: true, heldForFailing: false }),
  close: () => set({ up: false }),
}))

/**
 * Whether a press or the focus landed on the card. It is drawn over everything, so a press
 * on it is not somebody leaving whatever is open under it: the streak panel, which closes
 * on any press outside itself, asks this first.
 */
export function onTheSaveNotice(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-testid="save-notice"]') !== null
}
