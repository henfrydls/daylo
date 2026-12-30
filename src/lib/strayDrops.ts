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
 */
export function keepStrayDropsOut(target: Window): () => void {
  const onDragOver = (event: DragEvent) => {
    if (event.defaultPrevented) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
  }
  const onDrop = (event: DragEvent) => {
    if (event.defaultPrevented) return
    event.preventDefault()
  }
  target.addEventListener('dragover', onDragOver)
  target.addEventListener('drop', onDrop)
  return () => {
    target.removeEventListener('dragover', onDragOver)
    target.removeEventListener('drop', onDrop)
  }
}
