/**
 * Focus given back by script, without a ring unless the keyboard asked for it.
 *
 * What lit the Today bar on the phone was not a tap. Measured in Chromium 145 and in
 * WebKitGTK 2.52: an engine draws the keyboard ring on a script's focus() whenever the
 * last thing it saw was not a press that moved the focus. A sheet opened by the reminder
 * and closed by a tap on the backdrop, or by Android's back, is exactly that: the page has
 * seen no press on anything focusable, and the bar came back ringed.
 *
 * So the page keeps its own account of how it was last driven, and says so to focus():
 * `focusVisible: false` after a pointer, or after nothing at all. Chrome and the Android
 * WebView read it from 145, Safari from 18.4, WebKitGTK 2.52 does (measured). An engine
 * that does not read it still matches :focus-visible, and for those the element is marked
 * `data-focus-quiet` until it loses the focus or a key is pressed: index.css leaves the
 * ring off an element that carries the mark.
 */

import { isTab } from './keys'

let keyboard = false

/**
 * The control the last press of the pointer landed on, until a key is pressed. See
 * whatOpened.
 */
let pressed: HTMLElement | null = null

/** What a press can open something from. */
const CONTROL = 'button, [href], input, select, textarea, summary, [role="button"]'

const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock'])

/** Once, before the first render. Returns what stops it, for the tests. */
export function followInputModality(target: Window): () => void {
  const onKey = (event: KeyboardEvent) => {
    if (MODIFIERS.has(event.key)) return
    // Writing in a field is not driving the page with the keyboard: a phone's own keyboard
    // sends keydown for every letter, and after it Android's back would light the ring.
    // Tab and Escape are driving wherever they are pressed.
    const field =
      event.target instanceof HTMLElement &&
      (event.target.isContentEditable || event.target.matches('input, textarea, select'))
    if (field && !isTab(event) && event.key !== 'Escape') return
    keyboard = true
    pressed = null
    // A key means the keyboard is in charge again, and its ring is owed.
    for (const quiet of target.document.querySelectorAll('[data-focus-quiet]')) {
      quiet.removeAttribute('data-focus-quiet')
    }
  }
  const onPointer = (event: Event) => {
    keyboard = false
    pressed = event.target instanceof Element ? event.target.closest<HTMLElement>(CONTROL) : null
    // A press means the pointer is in charge, and the ring a key asked for is not owed any
    // more, even on the element the press lands on and that keeps the focus.
    for (const lit of target.document.querySelectorAll('[data-focus-keyboard]')) {
      lit.removeAttribute('data-focus-keyboard')
    }
  }
  target.addEventListener('keydown', onKey, true)
  target.addEventListener('pointerdown', onPointer, true)
  return () => {
    target.removeEventListener('keydown', onKey, true)
    target.removeEventListener('pointerdown', onPointer, true)
    keyboard = false
    pressed = null
  }
}

/**
 * What opened the sheet or dialog that is opening now, given where the focus is.
 *
 * Usually the same thing: the engine puts the focus on the button that was pressed. Safari
 * and the Mac app (WKWebView) do not: a click does not focus a button there. The focus goes
 * to the nearest box around it that a click can focus (the calendar's <main>) or, with none,
 * off everything to <body>. Taken for the opener, that is where Escape sent the focus back
 * to: measured on a Mac with 1.6.1, after a click on the Today bar or on the gear.
 *
 * So when the last thing that drove the page was a press on a control, and the focus is on
 * <body> or on a box around that control, the control is what opened it. Anything else
 * (a key since the press, the focus somewhere that is not around the press, a press on
 * something that is not a control, a control that has left the page) is the focus itself.
 */
export function whatOpened(focused: Element | null): HTMLElement | null {
  const here = focused instanceof HTMLElement ? focused : null
  if (pressed === null || !pressed.isConnected || pressed === here) return here
  const page = pressed.ownerDocument
  if (here === null || here === page.body || here.contains(pressed)) return pressed
  return here
}

/**
 * The first focus inside a dialog that takes it as it opens: with the ring when a key opened
 * it, and without one when a pointer did, by the same account as the focus given back.
 */
export function focusOnOpen(element: HTMLElement): void {
  if (keyboard) focusFromKeyboard(element)
  else giveFocusBack(element)
}

export function giveFocusBack(element: HTMLElement): void {
  if (keyboard) {
    element.focus({ preventScroll: true })
    return
  }
  focusQuietly(element, true)
}

/**
 * Focus sent somewhere new for whoever is driving: the ring for the keyboard, none after a
 * press or a tap. Unlike giving it back, the engine scrolls the element into view, because
 * here the point is to show the person where they were taken.
 */
export function focusAsDriven(element: HTMLElement): void {
  if (keyboard) focusFromKeyboard(element)
  else focusQuietly(element, false)
}

function focusQuietly(element: HTMLElement, preventScroll: boolean): void {
  element.focus({ preventScroll, focusVisible: false } as FocusOptions)
  if (!element.matches(':focus-visible')) return
  element.setAttribute('data-focus-quiet', '')
  element.addEventListener('blur', () => element.removeAttribute('data-focus-quiet'), {
    once: true,
  })
}

/**
 * Focus moved by script for a key, with the ring the key is owed.
 *
 * The focus trap moves every Tab itself, and an engine decides from its own account
 * whether focus given by script gets a ring. WebKit (WebKitGTK on Linux, Safari, the Mac
 * app) gives it none whenever the last focus the engine moved itself came from a click,
 * and since the trap moves every Tab, no Tab ever told it otherwise: after one click
 * anywhere, nothing inside a sheet ever showed where the keyboard was. Measured in
 * WebKitGTK 2.52.3 with real X key events.
 *
 * So it asks for the ring, and an engine that does not read `focusVisible: true` gets the
 * element marked `data-focus-keyboard` until it loses the focus or the pointer is pressed:
 * index.css draws the ring on an element that carries the mark.
 */
export function focusFromKeyboard(element: HTMLElement): void {
  element.focus({ focusVisible: true } as FocusOptions)
  if (element.ownerDocument.activeElement !== element) return
  // Already marked, with its blur listener already waiting.
  if (element.hasAttribute('data-focus-keyboard')) return
  if (element.matches(':focus-visible')) return
  element.setAttribute('data-focus-keyboard', '')
  element.addEventListener('blur', () => element.removeAttribute('data-focus-keyboard'), {
    once: true,
  })
}
