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

const drag = (type: 'dragover' | 'drop', types: string[] = ['Files']) => {
  const event = new Event(type, { bubbles: true, cancelable: true })
  const dataTransfer = { dropEffect: 'copy' as string, types }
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

describe('text dragged into a field', () => {
  // Text or a link dragged into a note or a name is the field's to take, as it always was.
  const fields = () => {
    const input = document.createElement('input')
    const area = document.createElement('textarea')
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    document.body.append(input, area, editable)
    return [input, area, editable]
  }

  it('is left to the field', () => {
    for (const field of fields()) {
      for (const type of ['dragover', 'drop'] as const) {
        const { event } = drag(type, ['text/plain'])
        field.dispatchEvent(event)
        expect(event.defaultPrevented, `${type} on ${field.tagName}`).toBe(false)
      }
      field.remove()
    }
  })

  it('but a file dragged into a field is still kept out', () => {
    for (const field of fields()) {
      const { event } = drag('drop', ['Files', 'text/uri-list'])
      field.dispatchEvent(event)
      expect(event.defaultPrevented, field.tagName).toBe(true)
      field.remove()
    }
  })

  it('and a link let go outside a field is kept out, since it would open in place of the app', () => {
    for (const type of ['dragover', 'drop'] as const) {
      const { event } = drag(type, ['text/uri-list', 'text/plain'])
      outside.dispatchEvent(event)
      expect(event.defaultPrevented, type).toBe(true)
    }
  })

  it('and a checkbox is not a field that takes text', () => {
    const box = document.createElement('input')
    box.type = 'checkbox'
    document.body.append(box)
    const { event } = drag('drop', ['text/plain'])
    box.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    box.remove()
  })
})
