import type { ReactNode } from 'react'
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

/** The only two things a drawing may move: both are composited, neither repaints. */
export type Moving = 'transform' | 'opacity'

/** A value a part has at a moment of the drawing's clock, in ms from its start. */
export interface Key {
  at: number
  value: string
  /** The curve from this key to the next one. Linear when left out. */
  ease?: string
}

/** How one property of one part of a drawing changes: the parts are marked `data-part`. */
export interface Track {
  part: string
  prop: Moving
  keys: readonly Key[]
}

/** What a kit gesture gives the player: a few tracks, already placed on the clock. */
export type Gesture = readonly Track[]

/**
 * What a drawing is given. `still` draws it at rest, for those who asked for less
 * movement: as it starts or as it ends. Left out, it is drawn as it starts, to be moved.
 */
export interface DrawingProps {
  local: Local
  still?: 'before' | 'now'
}

/** One new thing, with what it draws and the gestures that move it. */
export interface Scene extends SceneBase {
  /** How long the one movement lasts, in ms. */
  duration: number
  gestures: readonly Gesture[]
  /** Draws it: a plain function of the kit's pieces, called by the player. */
  draw: (props: DrawingProps) => ReactNode
}

/** What a scene file exports: src/whatsNew/scenes/<version>.tsx. */
export interface NewsFile {
  scenes: readonly Scene[]
  /** The line under the drawing for what is not drawn, if anything. */
  also?: string
}
