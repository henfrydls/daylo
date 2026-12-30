import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { keepStrayDropsOut } from './strayDrops'

/**
 * A file let go anywhere but the import zone must not leave Daylo. With Tauri's own drop
 * handling off (so the import zone receives the file), a drop nobody took is the
 * webview's default: it opens the file, replacing the app with no way back.
 *
 * jsdom has no DragEvent, so these are plain cancelable events carrying a dataTransfer.
 */
let stop: () => void
let zone: HTMLDivElement
let outside: HTMLDivElement

const drag = (type: 'dragover' | 'drop') => {
  const event = new Event(type, { bubbles: true, cancelable: true })
  const dataTransfer = { dropEffect: 'copy' as string }
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
  return { event, dataTransfer }
}

beforeEach(() => {
  stop = keepStrayDropsOut(window)
  zone = document.createElement('div')
  outside = document.createElement('div')
  // The zone takes the drop itself, as ImportModal's handlers do.
  zone.addEventListener('dragover', (event) => event.preventDefault())
  zone.addEventListener('drop', (event) => event.preventDefault())
  document.body.append(zone, outside)
})

afterEach(() => {
  stop()
  zone.remove()
  outside.remove()
})

describe('a file let go outside the import zone', () => {
  it('is not opened in place of the app', () => {
    const { event } = drag('drop')
    outside.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('shows, while it is dragged, that it cannot be dropped there', () => {
    const { event, dataTransfer } = drag('dragover')
    outside.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(dataTransfer.dropEffect).toBe('none')
  })
})

describe('a file let go on the import zone', () => {
  it('is left to the zone, which says it can be dropped', () => {
    const { event, dataTransfer } = drag('dragover')
    zone.dispatchEvent(event)
    expect(dataTransfer.dropEffect).toBe('copy')
  })
})

describe('once stopped', () => {
  it('leaves drops alone', () => {
    stop()
    const { event } = drag('drop')
    outside.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    stop = () => {}
  })
})
