import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { keepStrayDropsOut, isLeftToTheBackupInput } from './strayDrops'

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

const drag = (type: 'dragover' | 'drop', types: string[] = ['Files'], uris = '') => {
  const event = new Event(type, { bubbles: true, cancelable: true })
  const dataTransfer = {
    dropEffect: 'copy' as string,
    types,
    getData: (format: string) => (format === 'text/uri-list' ? uris : ''),
  }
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

/**
 * WebKitGTK hands the page a file dragged from the desktop with no file in it: types
 * text/uri-list and text/html, no "Files", and dataTransfer.files empty (WebKit bugs 323277
 * and 320301). A file input still takes it, by the engine's own default, if nobody
 * prevents the drop. So the backup input is left that default, for a file and only a file.
 */
describe('a file from a Linux desktop, let go on the backup input', () => {
  let input: HTMLInputElement
  const AS_LINUX = ['text/uri-list', 'text/html']
  const LINK = ['text/plain', 'text/html', 'text/uri-list']
  const BACKUP = 'file:///home/someone/daylo-backup.json'

  beforeEach(() => {
    input = document.createElement('input')
    input.type = 'file'
    input.dataset.backupDrop = ''
    document.body.append(input)
  })
  afterEach(() => input.remove())

  it('is left to the input while it is dragged, which says it can be dropped', () => {
    const { event, dataTransfer } = drag('dragover', AS_LINUX)
    input.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    expect(dataTransfer.dropEffect).toBe('copy')
  })

  // Measured with a real X11 drag on WebKitGTK 2.52.3: once let go, the address cannot be
  // read either. A file is told from a link by its kinds alone.
  it('is left to the input when it is let go, its address unreadable', () => {
    const { event } = drag('drop', AS_LINUX, '')
    input.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('is left to the input when it is let go, its address a file', () => {
    const { event } = drag('drop', AS_LINUX, `${BACKUP}\r\n`)
    input.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  // A link dragged from a browser carries text/plain as well, and a file never does: the
  // engine gives a file only its address and its markup (measured, as above). Left to the
  // input, a link opens in place of the app, which the same drag showed.
  it('but a link let go there is kept out, since it would open in place of the app', () => {
    const { event } = drag('drop', LINK, '')
    input.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('and while it is dragged, a link is not left to the input either', () => {
    const { event, dataTransfer } = drag('dragover', LINK)
    input.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(dataTransfer.dropEffect).toBe('none')
  })

  it('and a link whose address can be read is kept out, even without text/plain', () => {
    const { event } = drag('drop', AS_LINUX, 'https://example.com/')
    input.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('and so is a file with a link beside it', () => {
    const { event } = drag('drop', AS_LINUX, `${BACKUP}\r\nhttps://example.com/`)
    input.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  // Nobody takes it here, so the window does: on the zone the zone itself takes it first.
  it("and a file that carries its file, as Windows and the Mac do, is not the input's", () => {
    const { event } = drag('drop', ['Files', 'text/uri-list'], BACKUP)
    input.dispatchEvent(event)
    expect(isLeftToTheBackupInput(event)).toBe(false)
    expect(event.defaultPrevented).toBe(true)
  })

  it('and the same file let go on any other input is kept out', () => {
    const other = document.createElement('input')
    other.type = 'file'
    document.body.append(other)
    const { event } = drag('drop', AS_LINUX, BACKUP)
    other.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    other.remove()
  })

  it('and outside the input too', () => {
    const { event } = drag('drop', AS_LINUX, BACKUP)
    outside.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })
})
