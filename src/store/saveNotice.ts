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
  show: () => void
  /** Closed by the person, or taken down by a write that went through. */
  close: () => void
}

export const useSaveNotice = create<SaveNoticeState>((set) => ({
  up: false,
  shown: false,
  show: () => set({ up: true, shown: true }),
  close: () => set({ up: false }),
}))
