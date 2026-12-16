/**
 * Open Daylo again, from the start.
 *
 * A function of its own so the screens that call it can be tested: jsdom does not let a
 * test replace `location.reload`. In the installed app this reloads the webview, which is
 * the app starting again with nothing carried over but what is on the disk.
 */
export function reopen(): void {
  window.location.reload()
}
