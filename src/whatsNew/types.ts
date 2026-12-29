import type { Activity, ActivityLog } from '../types'
import type { WeekStart } from '../lib/weekStart'

/**
 * What is new in a version, shown drawn rather than told (the visual what's new, 1.6.6).
 * Each version has one file, src/whatsNew/scenes/<version>.tsx, with the scenes of that
 * version; a version with nothing to draw exports an empty list, and the sheet says its
 * sentence as before.
 */

/** A place in Settings that "Show me" opens on, and that `<NewHere>` marks. */
export type NewsTarget = 'week-start'

/**
 * What is already on this device, and only that: nothing is asked of anybody and nothing
 * is sent. A scene that does not apply is not drawn and leaves no mark.
 */
export interface Local {
  platform: 'android' | 'ios' | 'desktop' | 'web'
  /** Wide enough for the side bar. */
  wide: boolean
  weekStart: WeekStart
  /** The stored id of the color of a done day. */
  doneColor: string
  activities: readonly Activity[]
  logs: readonly ActivityLog[]
  /** Today, as YYYY-MM-DD in local time. */
  today: string
}

/** One new thing, drawn. How it is drawn is the player's and the kit's business. */
export interface SceneBase {
  /** Also the id of its `<NewHere>` and of what is kept as seen. */
  id: NewsTarget
  /** Short: the heading under the drawing. */
  title: string
  /** What the drawing shows, for a screen reader: it is one image. */
  alt: string
  applies: (local: Local) => boolean
  /** Where "Show me" takes the person. */
  target: NewsTarget
}
