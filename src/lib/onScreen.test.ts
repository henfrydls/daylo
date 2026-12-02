import { describe, it, expect, afterEach, vi } from 'vitest'
import { onScreen, reachable } from './onScreen'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('the element somebody could reach', () => {
  it('passes over one inside an inert view', () => {
    document.body.innerHTML = `
      <div inert><button data-testid="bar" id="hidden">a</button></div>
      <button data-testid="bar" id="shown">b</button>`
    expect(onScreen('[data-testid="bar"]')?.id).toBe('shown')
  })

  it('passes over one that is not drawn', () => {
    document.body.innerHTML = `
      <div style="visibility: hidden"><button data-testid="bar" id="invisible">a</button></div>
      <div style="display: none"><button data-testid="bar" id="gone">a</button></div>
      <button data-testid="bar" id="shown">b</button>`
    expect(onScreen('[data-testid="bar"]')?.id).toBe('shown')
  })

  it('is nothing when there is nothing to reach', () => {
    document.body.innerHTML = `<div inert><button data-testid="bar">a</button></div>`
    expect(onScreen('[data-testid="bar"]')).toBeNull()
  })
})

/**
 * Where the engine can say whether a node is drawn, it is asked once, instead of walking
 * every box around the node with getComputedStyle. jsdom has no checkVisibility, so the
 * walk is still what the tests above go through, and these give the node one.
 */
describe('asking the engine whether it is drawn', () => {
  const withEngine = (node: HTMLElement, drawn: boolean) => {
    const ask = vi.fn(() => drawn)
    Object.defineProperty(node, 'checkVisibility', { value: ask, configurable: true })
    return ask
  }

  it('takes its answer, and does not walk the boxes around the node', () => {
    document.body.innerHTML = `<div><div><button id="b">b</button></div></div>`
    const node = document.getElementById('b')!
    const ask = withEngine(node, false)
    const styles = vi.spyOn(window, 'getComputedStyle')

    expect(reachable(node)).toBe(false)
    expect(ask).toHaveBeenCalled()
    expect(styles.mock.calls.length).toBeLessThanOrEqual(1)
    styles.mockRestore()
  })

  it('still passes over one that is inert, which the engine does not count', () => {
    document.body.innerHTML = `<div inert><button id="b">b</button></div>`
    const node = document.getElementById('b')!
    withEngine(node, true)
    expect(reachable(node)).toBe(false)
  })

  // A box with display: contents has no box of its own, and the engine calls that not drawn.
  it('walks the boxes for one with display: contents', () => {
    document.body.innerHTML = `<div><button id="b" style="display: contents">b</button></div>`
    const node = document.getElementById('b')!
    withEngine(node, false)
    expect(reachable(node)).toBe(true)
  })
})
