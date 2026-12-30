/**
 * A file let go anywhere but the import zone stays out of Daylo.
 *
 * The import dialog takes a dropped backup through the page's own drag and drop, which on
 * the desktop needs Tauri's drop handling off (`dragDropEnabled: false` in
 * tauri.conf.json): with it on, wry answers the drop itself and the page never sees the
 * file. With it off, a drop nobody takes is the webview's default, and the default is to
 * open the file in place of the page: Daylo replaced by a JSON file, with no address bar
 * and no back button to return. A browser tab does the same with the web version.
 *
 * So the window takes every drag that nothing else took: it says the file cannot be
 * dropped there while it is dragged, and keeps the drop from opening anything. The
 * import zone takes its own first (its handlers prevent the default), and is left alone.
 *
 * One exception: text, or a link, dragged into a field that takes text, as into a note
 * or an activity's name, is the field's, as it always was. A file is not, even there,
 * and neither is a link let go outside a field, which would open in place of the app.
 */
const TEXT_INPUTS = new Set(['text', 'search', 'url', 'email', 'tel', 'password', 'number'])

function takesText(node: EventTarget | null): boolean {
  if (!(node instanceof Element)) return false
  if (node instanceof HTMLTextAreaElement) return true
  if (node instanceof HTMLInputElement) return TEXT_INPUTS.has(node.type)
  return node.closest('[contenteditable]:not([contenteditable="false"])') !== null
}

function isLeftToTheField(event: DragEvent): boolean {
  const types = Array.from(event.dataTransfer?.types ?? [])
  return !types.includes('Files') && takesText(event.target)
}

export function keepStrayDropsOut(target: Window): () => void {
  const onDragOver = (event: DragEvent) => {
    if (event.defaultPrevented || isLeftToTheField(event)) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
  }
  const onDrop = (event: DragEvent) => {
    if (event.defaultPrevented || isLeftToTheField(event)) return
    event.preventDefault()
  }
  target.addEventListener('dragover', onDragOver)
  target.addEventListener('drop', onDrop)
  return () => {
    target.removeEventListener('dragover', onDragOver)
    target.removeEventListener('drop', onDrop)
  }
}
