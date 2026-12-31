#!/usr/bin/env bash
# Is the daily reminder armed right after Allow on the notification question, with nothing
# else touched? On the CI emulator, N clean installs in a row.
#
# Usage: android-measure-permission-answer.sh <apk> <out-dir> [rounds]
#
#   apk     DEBUG build of the branch being measured: the DevTools protocol drives the page.
#   rounds  how many clean installs, 20 when not given.
#
# Seen on a Galaxy S24+ on Android 16 (31-dic): first activity, Done, "Turn on", Allow, and
# in 5 of 10 there was no alarm until the next tap of a button, or until Daylo went to the
# back and came to the front again. Someone who allows and leaves gets no reminder that day.
#
# Read in the code, not yet seen here: every answer from the phone reaches the page through
# tao's event loop, which on Android drains that queue only when the looper says it was
# woken. The looper drops that word when an fd event, here the activity's Resume on coming
# back from the question, is ready in the same poll (tao 0.34.5, fixed upstream in 0.37.0 by
# tao #1304). The answer to the question then waits for the next answer to anything.
#
# Everything here that drives the page goes through the DevTools protocol, which never goes
# near that loop. The question is answered with a tap of Android's own Allow button, read
# from uiautomator. Between the tap and the first reading nothing reaches the app at all.
#
# Each round, from a clean install (pm clear, and the permission revoked as well):
#   1. Open Daylo, add a first activity from the door, Done, then "Turn on" on the offer.
#   2. Wait for Android's question, and tap Allow.
#   3. A: 10 s later, with nothing touched: is Daylo's reminder on the alarm queue, and has
#      the page stored reminderEnabled? Read with dumpsys and localStorage, neither of
#      which reaches the app's native side.
#   4. B: then one call to the native side that has nothing to do with the reminder
#      (plugin:app|version), the stand-in for "the next tap of a button", and 3 s later the
#      same two readings.
#
# What a round says:
#   ARMED     A has the alarm.
#   STUCK     A has none and B has it: the answer was waiting for the next call. The fault.
#   NEVER     neither has it: something else went wrong, and the round says nothing either way.
#   NOT RUN   a step before the tap did not happen (no offer, no question): not counted.
#
# summary.txt gives the counts. 0 STUCK out of N is said as "did not reproduce", not as
# "works": the fault is a race, and an emulator's timing is not a phone's.
#
# The network rule is measurement A's, from android-measure-common.sh: a clean install
# tries one check-in on first start, and with the radio off it has to fail.
#
# Exits 0 when the rounds ran and the network guard held, whatever they found: this is a
# measurement, and its answer is summary.txt, not the job's colour.

set -uo pipefail

APK=${1:?the APK is missing}
OUT=${2:?the output directory is missing}
ROUNDS=${3:-20}
PORT=9339
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$OUT"
# PKG, ACTIVITY, CHECKIN_HOST, log, sh_, devtools_socket, device_ready, network_off and
# checkin_logcat_guard.
. "$HERE/android-measure-common.sh"

[ -f "$APK" ] || { echo "::error::no such APK: $APK"; exit 2; }
[[ "$ROUNDS" =~ ^[0-9]+$ ]] && [ "$ROUNDS" -ge 1 ] && [ "$ROUNDS" -le 100 ] \
  || { echo "::error::rounds must be a number from 1 to 100, not '$ROUNDS'"; exit 2; }

js() { node "$HERE/cdp-eval.mjs" "$PORT" "$1"; }
attach() {
  local sock
  adb forward --remove "tcp:$PORT" >/dev/null 2>&1 || true
  sock=$(devtools_socket) || return 1
  adb forward "tcp:$PORT" "localabstract:$sock" >/dev/null
}

# Daylo's reminder on the alarm queue: its alarms on TimedNotificationPublisher.
alarms() {
  sh_ dumpsys alarm >"$OUT/dumpsys-alarm-$1.txt" 2>&1
  grep -A8 "Alarm{.*$PKG" "$OUT/dumpsys-alarm-$1.txt" | grep -c TimedNotificationPublisher || true
}

# What the page has stored about the reminder, from localStorage.
stored() {
  js "(() => { const s = JSON.parse(localStorage.getItem('simple-calendar-storage') || '{}').state || {}
               return 'enabled=' + !!s.reminderEnabled + ' offered=' + !!s.reminderOffered })()" 2>&1 | tr -d '"'
}

# The window with the focus, as the window manager says.
focus() { sh_ dumpsys window | grep -m1 -E "mCurrentFocus=" || true; }

# Waits up to $2 seconds for the focus to match $1.
focus_is() {
  for _ in $(seq 1 "$2"); do
    focus | grep -q "$1" && return 0
    sleep 1
  done
  return 1
}

# Taps the centre of the node uiautomator finds with resource-id $1. Says the bounds.
tap_id() {
  local id=$1 tag=$2 b x1 y1 x2 y2
  sh_ uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb pull /sdcard/ui.xml "$OUT/ui-$tag.xml" >/dev/null 2>&1 || return 1
  b=$(grep -o "resource-id=\"$id\"[^>]*bounds=\"[^\"]*\"" "$OUT/ui-$tag.xml" | grep -o 'bounds="[^"]*"' | head -1)
  [ -n "$b" ] || return 1
  read -r x1 y1 x2 y2 < <(grep -oE '[0-9]+' <<<"$b" | tr '\n' ' ')
  sh_ input tap $(( (x1 + x2) / 2 )) $(( (y1 + y2) / 2 ))
}

# The page's steps, up to and including "Turn on". Each waits for what it presses.
FLOW='(async () => {
  const wait = async (find, what, ms = 10000) => {
    const end = Date.now() + ms
    for (;;) {
      const el = find()
      if (el) return el
      if (Date.now() > end) throw new Error("no " + what)
      await new Promise((r) => setTimeout(r, 100))
    }
  }
  const visible = (sel) => [...document.querySelectorAll(sel)].find((e) => e.offsetParent !== null)
  const button = (text) => [...document.querySelectorAll("button")]
    .find((b) => b.textContent.trim() === text && b.offsetParent !== null)
  const settle = () => wait(() => document.getAnimations().every((a) => a.playState !== "running"), "stillness")
  ;(await wait(() => visible("[data-testid=first-day-door]"), "door")).click()
  const input = await wait(() => visible("[data-testid=quicklog-new-activity-input]"), "name field")
  await settle()
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "Measure")
  input.dispatchEvent(new Event("input", { bubbles: true }))
  ;(await wait(() => visible("[data-testid=quicklog-add-activity]"), "add")).click()
  await wait(() => visible("[data-testid=quicklog-activity-checkbox]"), "the new activity")
  ;(await wait(() => visible("[data-testid=quicklog-done-button]"), "Done")).click()
  const turnOn = await wait(() => button("Turn on"), "Turn on", 15000)
  await settle()
  turnOn.click()
  return "turned on"
})()'

device_ready || exit 1
network_off "before anything is installed" || exit 1
sh_ svc power stayon true >/dev/null 2>&1 || true
sh_ input keyevent KEYCODE_WAKEUP >/dev/null 2>&1 || true
sh_ wm dismiss-keyguard >/dev/null 2>&1 || true

adb uninstall "$PKG" >/dev/null 2>&1 || true
adb install "$APK" >"$OUT/install.txt" 2>&1 || { log "install failed"; exit 1; }
adb logcat -c

armed=0 stuck=0 never=0 notrun=0
: >"$OUT/rounds.txt"
for i in $(seq 1 "$ROUNDS"); do
  # Clean: data cleared, the permission taken back and its flags with it, so Android asks.
  sh_ am force-stop "$PKG"
  sh_ pm clear "$PKG" >/dev/null 2>&1
  sh_ pm revoke "$PKG" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
  sh_ pm clear-permission-flags "$PKG" android.permission.POST_NOTIFICATIONS user-set user-fixed >/dev/null 2>&1 || true

  sh_ am start -W -n "$ACTIVITY" >/dev/null
  if ! attach; then
    echo "$i NOT RUN  (no DevTools socket)" | tee -a "$OUT/rounds.txt"; notrun=$((notrun + 1)); continue
  fi
  flow=$(js "$FLOW" 2>&1)
  if [[ "$flow" != *"turned on"* ]]; then
    echo "$i NOT RUN  (page: $flow)" | tee -a "$OUT/rounds.txt"; notrun=$((notrun + 1))
    sh_ screencap -p /sdcard/s.png && adb pull /sdcard/s.png "$OUT/round-$i-not-run.png" >/dev/null 2>&1
    continue
  fi
  if ! focus_is permissioncontroller 10; then
    echo "$i NOT RUN  (no question on screen: $(focus))" | tee -a "$OUT/rounds.txt"; notrun=$((notrun + 1))
    continue
  fi
  sleep 1
  if ! tap_id com.android.permissioncontroller:id/permission_allow_button "round-$i"; then
    echo "$i NOT RUN  (no Allow button in ui-round-$i.xml)" | tee -a "$OUT/rounds.txt"; notrun=$((notrun + 1))
    continue
  fi
  tapped=$(date +%T.%N | cut -c1-12)
  focus_is "$PKG" 10 || true
  sleep 10
  a=$(alarms "round-$i-a")
  sa=$(stored)
  # The stand-in for the next tap of a button: one call to the native side, about nothing.
  js "window.__TAURI_INTERNALS__.invoke('plugin:app|version').then(String, (e) => 'rejected ' + e)" \
    >"$OUT/round-$i-nudge.txt" 2>&1
  sleep 3
  b=$(alarms "round-$i-b")
  sb=$(stored)
  if [ "$a" -gt 0 ]; then verdict=ARMED; armed=$((armed + 1))
  elif [ "$b" -gt 0 ]; then verdict=STUCK; stuck=$((stuck + 1))
  else verdict=NEVER; never=$((never + 1)); fi
  echo "$i $verdict  (Allow at $tapped; after 10 s: $a alarms, $sa; after one call: $b alarms, $sb)" \
    | tee -a "$OUT/rounds.txt"
done

adb logcat -d >"$OUT/logcat.txt" 2>&1 || true
guard_ok=true
checkin_logcat_guard || guard_ok=false
[ "$NETWORK_GUARD" = held ] || guard_ok=false

counted=$((armed + stuck + never))
{
  echo "The answer to the notification question reaches the page, $(date -u '+%Y-%m-%d %H:%M UTC')"
  cat "$OUT/device.txt"
  sed "s/^/  /" apks/daylo-test.txt 2>/dev/null || true
  echo "network guard: $($guard_ok && echo held || echo BROKEN)"
  echo
  echo "rounds asked: $ROUNDS, counted: $counted, not run: $notrun"
  echo "ARMED $armed   STUCK $stuck   NEVER $never"
  if [ "$counted" -eq 0 ]; then echo "verdict: nothing measured"
  elif [ "$stuck" -gt 0 ]; then echo "verdict: reproduced, $stuck of $counted waited for the next call"
  else echo "verdict: did not reproduce in $counted rounds (not the same as: works)"; fi
  echo
  cat "$OUT/rounds.txt"
} | tee "$OUT/summary.txt"

$guard_ok || exit 1
[ "$counted" -gt 0 ] || exit 1
exit 0
