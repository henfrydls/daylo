import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import {
  focusFromKeyboard,
  focusOnOpen,
  followInputModality,
  giveFocusBack,
  whatOpened,
} from './quietFocus'

/**
 * Focus given back by script lights the keyboard ring only when the keyboard was driving.
 * jsdom never matches :focus-visible after a script's focus, which is what an engine that
 * reads `focusVisible: false` does. `oldEngine` makes the element match it anyway, as an
 * engine that ignores the option would, to see the fallback mark at work.
 */
let stop: () => void
let target: HTMLButtonElement

beforeEach(() => {
  stop = followInputModality(window)
  target = document.createElement('button')
  document.body.append(target)
})

afterEach(() => {
  stop()
  target.remove()
})

const oldEngine = () =>
  vi
    .spyOn(target, 'matches')
    .mockImplementation(
      (selector) =>
        selector === ':focus-visible' || Element.prototype.matches.call(target, selector)
    )

const key = (k: string, on: EventTarget = document.body) =>
  on.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))
const pointer = () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))

describe('giving the focus back', () => {
  it('asks for no ring when nothing has been pressed yet', () => {
    const focus = vi.spyOn(target, 'focus')
    giveFocusBack(target)
    expect(focus).toHaveBeenCalledWith({ preventScroll: true, focusVisible: false })
  })

  it('asks for no ring after a pointer, and marks it for an engine that ignores that', () => {
    key('Tab')
    pointer()
    oldEngine()
    const focus = vi.spyOn(target, 'focus')
    giveFocusBack(target)
    expect(focus).toHaveBeenCalledWith({ preventScroll: true, focusVisible: false })
    expect(target).toHaveFocus()
    expect(target).toHaveAttribute('data-focus-quiet')
  })

  it('leaves no mark where the engine took the option', () => {
    giveFocusBack(target)
    expect(target).toHaveFocus()
    expect(target).not.toHaveAttribute('data-focus-quiet')
  })

  it('lets the ring show after a key, as Escape on a real keyboard', () => {
    pointer()
    key('Escape')
    oldEngine()
    const focus = vi.spyOn(target, 'focus')
    giveFocusBack(target)
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(target).not.toHaveAttribute('data-focus-quiet')
  })

  it('does not count a modifier alone, or a letter typed in a field, as the keyboard', () => {
    const field = document.createElement('input')
    document.body.append(field)
    key('Shift')
    key('a', field)
    oldEngine()
    giveFocusBack(target)
    expect(target).toHaveAttribute('data-focus-quiet')
    field.remove()
  })

  it('counts Tab and Escape pressed in a field', () => {
    const field = document.createElement('input')
    document.body.append(field)
    key('Escape', field)
    oldEngine()
    giveFocusBack(target)
    expect(target).not.toHaveAttribute('data-focus-quiet')
    field.remove()
  })

  // WebKitGTK names Shift+Tab "Unidentified" (code "Tab"). Out of a field it is still the
  // keyboard driving, and the ring is owed.
  it('counts the Shift+Tab WebKitGTK sends in a field', () => {
    const field = document.createElement('input')
    document.body.append(field)
    field.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Unidentified',
        code: 'Tab',
        shiftKey: true,
        bubbles: true,
      })
    )
    oldEngine()
    giveFocusBack(target)
    expect(target).not.toHaveAttribute('data-focus-quiet')
    field.remove()
  })

  it('takes the mark off at the next key, so the ring the keyboard is owed shows', () => {
    oldEngine()
    giveFocusBack(target)
    expect(target).toHaveAttribute('data-focus-quiet')
    key('Tab')
    expect(target).not.toHaveAttribute('data-focus-quiet')
  })

  it('takes the mark off when the focus moves on', () => {
    oldEngine()
    giveFocusBack(target)
    target.blur()
    expect(target).not.toHaveAttribute('data-focus-quiet')
  })
})

/**
 * jsdom guesses at :focus-visible from the events it has seen, so each test says what the
 * engine did: `noRing` for WebKit after a click, which gives focus moved by script no ring,
 * and `oldEngine` above for one that drew it.
 */
const noRing = () =>
  vi
    .spyOn(target, 'matches')
    .mockImplementation(
      (selector) =>
        selector !== ':focus-visible' && Element.prototype.matches.call(target, selector)
    )

describe('focus moved for a key', () => {
  it('asks for the ring, and marks it for an engine that gave none', () => {
    noRing()
    const focus = vi.spyOn(target, 'focus')
    focusFromKeyboard(target)
    expect(focus).toHaveBeenCalledWith({ focusVisible: true })
    expect(target).toHaveFocus()
    expect(target).toHaveAttribute('data-focus-keyboard')
  })

  it('leaves no mark where the engine drew the ring itself', () => {
    oldEngine()
    focusFromKeyboard(target)
    expect(target).toHaveFocus()
    expect(target).not.toHaveAttribute('data-focus-keyboard')
  })

  it('leaves no mark on something that could not take the focus', () => {
    noRing()
    target.disabled = true
    focusFromKeyboard(target)
    expect(target).not.toHaveFocus()
    expect(target).not.toHaveAttribute('data-focus-keyboard')
  })

  it('takes the mark off at a press of the pointer, on the element that keeps the focus', () => {
    noRing()
    focusFromKeyboard(target)
    target.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    expect(target).toHaveFocus()
    expect(target).not.toHaveAttribute('data-focus-keyboard')
  })

  it('waits for one blur only, however many keys land on the same element', () => {
    noRing()
    const listen = vi.spyOn(target, 'addEventListener')
    focusFromKeyboard(target)
    focusFromKeyboard(target)
    focusFromKeyboard(target)
    expect(listen.mock.calls.filter(([type]) => type === 'blur')).toHaveLength(1)
    expect(target).toHaveAttribute('data-focus-keyboard')
  })

  it('takes the mark off when the focus moves on', () => {
    noRing()
    focusFromKeyboard(target)
    target.blur()
    expect(target).not.toHaveAttribute('data-focus-keyboard')
  })
})

/**
 * What opened a sheet, when the engine did not put the focus on it. In Safari and the Mac
 * app a click does not focus a button: the focus goes to the nearest ancestor a click can
 * focus (the calendar's <main>), or off everything to <body>. The trap used to take that
 * for the opener, and Escape left the focus there (the Mac test of 1.6.1, points 13 and 14).
 */
describe('what opened it', () => {
  const press = (on: Element) => on.dispatchEvent(new Event('pointerdown', { bubbles: true }))

  it('is the button that was pressed, when the press left the focus on the page', () => {
    press(target)
    expect(document.activeElement).toBe(document.body)
    expect(whatOpened(document.activeElement)).toBe(target)
  })

  it('is the button that was pressed, when the focus went to a box around it', () => {
    const box = document.createElement('main')
    box.tabIndex = -1
    document.body.append(box)
    box.append(target)
    press(target.appendChild(document.createElement('span')))
    box.focus()
    expect(whatOpened(document.activeElement)).toBe(target)
    box.remove()
  })

  it('is where the focus is, when the engine put it on the button', () => {
    press(target)
    target.focus()
    expect(whatOpened(document.activeElement)).toBe(target)
  })

  it('is where the focus is, when that is somewhere else than the press', () => {
    const other = document.createElement('button')
    document.body.append(other)
    press(target)
    other.focus()
    expect(whatOpened(document.activeElement)).toBe(other)
    other.remove()
  })

  it('is where the focus is after a key, which opened it instead of the press', () => {
    press(target)
    key('Enter')
    expect(whatOpened(document.activeElement)).toBe(document.body)
  })

  it('is where the focus is after a press on something that is not a control', () => {
    press(target)
    press(document.body)
    expect(whatOpened(document.activeElement)).toBe(document.body)
  })

  it('is where the focus is once the pressed button has left the page', () => {
    press(target)
    target.remove()
    expect(whatOpened(document.activeElement)).toBe(document.body)
    document.body.append(target)
  })
})

/** The first focus inside a dialog that takes it as it opens. */
describe('focus put in a dialog as it opens', () => {
  it('asks for no ring when a pointer opened it', () => {
    pointer()
    const focus = vi.spyOn(target, 'focus')
    focusOnOpen(target)
    expect(focus).toHaveBeenCalledWith({ preventScroll: true, focusVisible: false })
    expect(target).toHaveFocus()
  })

  it('asks for the ring when a key opened it, even where the engine would give none', () => {
    key('Enter')
    noRing()
    const focus = vi.spyOn(target, 'focus')
    focusOnOpen(target)
    expect(focus).toHaveBeenCalledWith({ focusVisible: true })
    expect(target).toHaveAttribute('data-focus-keyboard')
  })
})
