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
 *
 * And one more: a file from a Linux desktop, let go on the backup input. WebKitGTK hands
 * the page such a file with no file in it, only its address: types text/uri-list and
 * text/html, no "Files", and dataTransfer.files empty (WebKit bugs 323277 and 320301). A
 * file input still takes it, by the engine's own default, if nobody prevents the drop.
 * So that input is left its default, for a file and nothing else: a link let go on it
 * would open in place of the app like anywhere else.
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

/**
 * Whether a drag is a file from a Linux desktop over the backup input, the one that marks
 * itself `data-backup-drop`, and is left to that input's own default. While it is dragged
 * its addresses cannot be read yet, so it is the kind of drag that decides; once let go,
 * every address it carries has to be a file. ImportModal asks the same thing, so that the
 * zone leaves the same drops alone.
 */
export function isLeftToTheBackupInput(event: Event): boolean {
  const target = event.target
  if (!(target instanceof HTMLInputElement) || target.type !== 'file') return false
  if (!('backupDrop' in target.dataset)) return false
  const data = (event as DragEvent).dataTransfer
  const types = Array.from(data?.types ?? [])
  if (types.includes('Files') || !types.includes('text/uri-list')) return false
  if (event.type !== 'drop') return true
  const addresses = (data?.getData('text/uri-list') ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
  return addresses.length > 0 && addresses.every((address) => address.startsWith('file://'))
}

export function keepStrayDropsOut(target: Window): () => void {
  const onDragOver = (event: DragEvent) => {
    if (event.defaultPrevented || isLeftToTheField(event) || isLeftToTheBackupInput(event)) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
  }
  const onDrop = (event: DragEvent) => {
    if (event.defaultPrevented || isLeftToTheField(event) || isLeftToTheBackupInput(event)) return
    event.preventDefault()
  }
  target.addEventListener('dragover', onDragOver)
  target.addEventListener('drop', onDrop)
  return () => {
    target.removeEventListener('dragover', onDragOver)
    target.removeEventListener('drop', onDrop)
  }
}
