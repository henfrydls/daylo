import { describe, expect, it, vi } from 'vitest'
import { followTextSize } from './textSize'

function phone(scale: number) {
  const win = new EventTarget() as unknown as Window & { DayloTextZoom?: unknown }
  const root = document.createElement('html')
  Object.assign(win, { document: { documentElement: root } })
  const bridge = { takeOver: vi.fn(() => scale), scale: vi.fn(() => scale) }
  win.DayloTextZoom = bridge
  return {
    win,
    root,
    bridge,
    change(to: number) {
      scale = to
      win.dispatchEvent(new Event('daylo-text-zoom'))
    },
  }
}

describe('the text size on Android', () => {
  it('takes the text size over from the WebView and sets it on the root', () => {
    const p = phone(2)
    followTextSize(p.win)
    expect(p.bridge.takeOver).toHaveBeenCalledTimes(1)
    expect(p.root.style.getPropertyValue('--text-zoom')).toBe('2')
  })

  it('follows a change of text size while Daylo is open', () => {
    const p = phone(1)
    followTextSize(p.win)
    p.change(1.3)
    expect(p.root.style.getPropertyValue('--text-zoom')).toBe('1.3')
    expect(p.bridge.takeOver).toHaveBeenCalledTimes(1)
  })

  it('stops following when told to', () => {
    const p = phone(1)
    const stop = followTextSize(p.win)
    stop()
    p.change(2)
    expect(p.root.style.getPropertyValue('--text-zoom')).toBe('1')
  })

  it('keeps the last good size when the bridge answers nonsense', () => {
    const p = phone(1.3)
    followTextSize(p.win)
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      p.change(bad)
      expect(p.root.style.getPropertyValue('--text-zoom')).toBe('1.3')
    }
  })

  it('does nothing anywhere but Android', () => {
    const win = new EventTarget() as unknown as Window
    const root = document.createElement('html')
    Object.assign(win, { document: { documentElement: root } })
    followTextSize(win)
    expect(root.style.getPropertyValue('--text-zoom')).toBe('')
  })
})
