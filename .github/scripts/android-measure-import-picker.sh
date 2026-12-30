#!/usr/bin/env bash
# Choosing a backup on Android 7, 8 and 9 (#205, #357), on the CI emulator: does the
# system's file picker open, list the backup and hand it to the page, for the accept list
# 1.6.6 had and for the one this branch has?
#
# Usage: android-measure-import-picker.sh <apk> <out-dir>
#
#   apk  DEBUG build: the DevTools protocol is how the input is made and tapped.
#
# WHY NOT THROUGH DAYLO'S OWN BUTTON: an emulator image carries the WebView it was built
# with and no Play Store to update it, and the images of these versions are years older than
# any phone runs; Daylo's page may not even draw there. The picker, though, is not the
# page's: wry's RustWebChromeClient.showFilePicker turns the input's accept list into the
# intent, through MimeTypeMap. So the page here is only a carrier: an <input type="file">
# is made in it with each accept list and tapped (a user gesture, CDP_USER_GESTURE=1), and
# what is measured is what Android and wry do with that list. That Daylo's input carries the
# new list is the unit test's (ImportModal.test.tsx, "what the file picker is asked for").
#
# Two lists, each from a fresh start of the app:
#   OLD  ".json", as 1.6.6 and earlier.
#   NEW  ".json,application/json,text/plain,application/octet-stream", this branch.
#
# Observables for each, named before measuring:
#   ALIVE   Daylo's process is still running 5 s after the tap.
#   PICKER  The resumed activity is the system's documents UI.
#   LISTED  The backup pushed to Downloads is in the picker, enabled.
#   HANDED  Tapped in the picker, it reaches the page: the input's file is that name.
#
# Exits 0 when NEW passed all four and the network guard held. OLD is what the run
# compares against and does not decide the exit: on API 34 it is expected to pass too.

set -uo pipefail

APK=${1:?the APK is missing}
OUT=${2:?the output directory is missing}
PORT=9337
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$OUT"
# PKG, ACTIVITY, log, sh_, devtools_socket, device_ready, network_off, checkin_logcat_guard.
. "$HERE/android-measure-common.sh"

[ -f "$APK" ] || { echo "::error::no such APK: $APK"; exit 2; }

FILE=daylo-backup-picker-test.json
OLD_ACCEPT='.json'
NEW_ACCEPT='.json,application/json,text/plain,application/octet-stream'

js() { node "$HERE/cdp-eval.mjs" "$PORT" "$1"; }
tap_js() { CDP_USER_GESTURE=1 node "$HERE/cdp-eval.mjs" "$PORT" "$1"; }
shot() { adb exec-out screencap -p >"$OUT/$1.png" 2>/dev/null || true; }
set_result() { printf -v "R_$1" '%s' "$2"; log "$1: $2"; }

attach() {
  local sock
  adb forward --remove "tcp:$PORT" >/dev/null 2>&1 || true
  sock=$(devtools_socket) || return 1
  adb forward "tcp:$PORT" "localabstract:$sock" >/dev/null
}

resumed() { sh_ dumpsys activity activities | grep -m1 -E "mResumedActivity|ResumedActivity:"; }

# The picker's screen as uiautomator reads it.
dump_ui() {
  sh_ uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb pull /sdcard/ui.xml "$OUT/$1.xml" >/dev/null 2>&1 || : >"$OUT/$1.xml"
}

# The node of the backup in a dump: "enabled bounds" or nothing.
file_node() {
  python3 - "$OUT/$1.xml" "$FILE" <<'PY'
import sys, xml.etree.ElementTree as ET
try:
    root = ET.parse(sys.argv[1]).getroot()
except Exception:
    sys.exit(0)
for node in root.iter('node'):
    if node.get('text') == sys.argv[2]:
        # The row that holds the name, which is what is enabled or not and what is tapped.
        print(node.get('enabled'), node.get('bounds'))
        break
PY
}

# Taps the centre of "[x1,y1][x2,y2]".
tap_bounds() {
  local b=$1 x1 y1 x2 y2
  read -r x1 y1 x2 y2 < <(sed -E 's/\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]/\1 \2 \3 \4/' <<<"$b")
  sh_ input tap $(( (x1 + x2) / 2 )) $(( (y1 + y2) / 2 ))
}

# Taps a node found by its text or its content description, if there is one.
tap_text() {
  local dump=$1 want=$2 b
  b=$(python3 - "$OUT/$dump.xml" "$want" <<'PY'
import sys, xml.etree.ElementTree as ET
try:
    root = ET.parse(sys.argv[1]).getroot()
except Exception:
    sys.exit(0)
for node in root.iter('node'):
    if sys.argv[2] in (node.get('text'), node.get('content-desc')):
        print(node.get('bounds'))
        break
PY
)
  [ -n "$b" ] && tap_bounds "$b"
}

device_ready || exit 1
network_off "before anything is installed" || exit 1
sh_ svc power stayon true >/dev/null 2>&1 || true
sh_ input keyevent KEYCODE_WAKEUP >/dev/null 2>&1 || true
sh_ wm dismiss-keyguard >/dev/null 2>&1 || true

{
  echo "webview=$(sh_ dumpsys package com.google.android.webview | grep -m1 versionName)"
  echo "webview(aosp)=$(sh_ dumpsys package com.android.webview | grep -m1 versionName)"
  echo "documentsui=$(sh_ dumpsys package com.android.documentsui | grep -m1 versionName)"
  echo "json mime: what the system's MimeTypeMap does not offer is the question, not read here"
} | tee -a "$OUT/device.txt"

# A small backup, in Downloads, scanned so the picker's providers know it.
cat >"$OUT/$FILE" <<'JSON'
{"version":"1.6.6","exportedAt":"2026-12-30T12:00:00.000Z","activities":[{"id":"a1","name":"Read","color":"#10B981","createdAt":"2026-01-01T00:00:00.000Z","updatedAt":"2026-01-01T00:00:00.000Z"}],"logs":[]}
JSON
adb push "$OUT/$FILE" "/sdcard/Download/$FILE" >/dev/null
sh_ am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE \
  -d "file:///sdcard/Download/$FILE" >/dev/null 2>&1 || true

adb logcat -c
adb uninstall "$PKG" >/dev/null 2>&1 || true
adb install "$APK" >"$OUT/install.txt" 2>&1 || { log "install failed"; exit 1; }

measure() {
  local tag=$1 accept=$2 pid reading node enabled bounds
  log "── $tag: accept=\"$accept\""
  sh_ am force-stop "$PKG"
  sh_ am start -W -n "$ACTIVITY" >/dev/null
  attach || { set_result "${tag}_ALIVE" "NOT MEASURED  (no DevTools socket)"; return; }
  sleep 3
  js "!!document.querySelector('[data-testid=\"app-header\"]')" >"$OUT/$tag-page-drawn.txt" 2>&1
  log "$tag: Daylo's page drawn: $(cat "$OUT/$tag-page-drawn.txt")"
  pid=$(sh_ pidof "$PKG")

  tap_js "(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '$accept'
    input.id = 'picker-probe'
    window.__picked = null
    input.addEventListener('change', () => { window.__picked = input.files[0] ? input.files[0].name : '' })
    document.body.appendChild(input)
    input.click()
    return true
  })()" >"$OUT/$tag-tap.txt" 2>&1
  sleep 5

  if [ -n "$pid" ] && [ "$(sh_ pidof "$PKG")" = "$pid" ]; then
    set_result "${tag}_ALIVE" "PASS"
  else
    set_result "${tag}_ALIVE" "FAIL  (the process ended after the tap)"
  fi
  adb logcat -d >"$OUT/$tag-logcat.txt" 2>&1
  grep -E "FATAL EXCEPTION|AndroidRuntime|ArrayIndexOutOfBounds" "$OUT/$tag-logcat.txt" \
    | head -20 >"$OUT/$tag-crash.txt" || true
  shot "$tag-1-after-tap"

  resumed >"$OUT/$tag-resumed.txt"
  if grep -q documentsui "$OUT/$tag-resumed.txt"; then
    set_result "${tag}_PICKER" "PASS"
  else
    set_result "${tag}_PICKER" "FAIL  ($(cat "$OUT/$tag-resumed.txt"))"
    set_result "${tag}_LISTED" "NOT MEASURED  (no picker)"
    set_result "${tag}_HANDED" "NOT MEASURED  (no picker)"
    return
  fi

  # The picker may open on Recent, where a file pushed a moment ago need not be: then to
  # Downloads through the list of places.
  dump_ui "$tag-picker-1"
  node=$(file_node "$tag-picker-1")
  if [ -z "$node" ]; then
    tap_text "$tag-picker-1" "Show roots"
    sleep 2
    dump_ui "$tag-roots"
    tap_text "$tag-roots" "Downloads" || tap_text "$tag-roots" "Download"
    sleep 3
    dump_ui "$tag-picker-2"
    node=$(file_node "$tag-picker-2")
  fi
  shot "$tag-2-picker"
  read -r enabled bounds <<<"$node"
  if [ "$enabled" = true ]; then
    set_result "${tag}_LISTED" "PASS"
  elif [ -n "$node" ]; then
    set_result "${tag}_LISTED" "FAIL  (listed but greyed out)"
  else
    set_result "${tag}_LISTED" "FAIL  (not in the picker)"
  fi
  if [ "$enabled" != true ]; then
    set_result "${tag}_HANDED" "NOT MEASURED  (nothing to tap)"
    return
  fi

  tap_bounds "$bounds"
  sleep 4
  shot "$tag-3-after-choosing"
  attach || true
  reading=$(js "window.__picked" 2>&1)
  echo "$reading" >"$OUT/$tag-picked.txt"
  if [ "$reading" = "\"$FILE\"" ]; then
    set_result "${tag}_HANDED" "PASS"
  else
    set_result "${tag}_HANDED" "FAIL  (the page got $reading)"
  fi
}

measure OLD "$OLD_ACCEPT"
measure NEW "$NEW_ACCEPT"

adb logcat -d >"$OUT/logcat.txt" 2>&1
checkin_logcat_guard
guard_ok=true
[ "$NETWORK_GUARD" = held ] || guard_ok=false

{
  echo "Choosing a backup, $(cat "$OUT/device.txt" | head -1)"
  for tag in OLD NEW; do
    for id in ALIVE PICKER LISTED HANDED; do
      r="R_${tag}_$id"
      printf '%-4s %-7s %s\n' "$tag" "$id" "${!r:-NOT MEASURED}"
    done
  done
  echo "network guard: $NETWORK_GUARD"
} | tee "$OUT/summary.txt"

$guard_ok || exit 1
for id in ALIVE PICKER LISTED HANDED; do r="R_NEW_$id"; [[ "${!r:-}" == PASS* ]] || exit 1; done
exit 0
