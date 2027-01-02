#!/usr/bin/env bash
# Does a tick survive swiping Daylo away from recents right after it (#203)? On the CI
# emulator, with the gesture a person makes: the recents key, then the card swiped up.
# Swiping a task away is not the same as killing the process, so the process is not
# touched by this script; whether it died is read afterwards and written down.
#
# Usage: android-measure-swipe-away.sh <apk> <out-dir> [rounds-per-delay]
#
#   apk     DEBUG build: the DevTools protocol reads and drives the page.
#   rounds  per delay, 20 when not given.
#
# The store writes a tick up to a second later and flushes on pagehide and on hide; the
# WebView then commits localStorage to disk with its own delay. Each round:
#   1. One activity seeded, nothing logged; Daylo opened afresh from that state.
#   2. The bar "Log today" opens the day's sheet, and the activity is ticked (a click in
#      the page).
#   3. After D ms (0, 200, 500, 1000), the recents key, and the card swiped up.
#   4. 3 s later, is the process still there? Then Daylo is opened again and
#      localStorage read: is today ticked?
#
# Each line of rounds.txt:
#   KEPT     the tick is there after reopening.
#   LOST     it is not. The fault.
#   ALIVE    the swipe left the process running, so reopening reads the page's memory,
#            not the disk: the round says nothing about losing the tick. Counted apart.
#   NOT RUN  a step before the swipe did not happen: not counted.
#
# summary.txt gives the counts per delay. 0 LOST is said as "did not reproduce on the
# emulator", not as "works": the commit to disk is timing, and a phone's is not this.
#
# Exits 0 when it ran and the network guard held, whatever it found.

set -uo pipefail

APK=${1:?the APK is missing}
OUT=${2:?the output directory is missing}
ROUNDS=${3:-20}
PORT=9343
DELAYS="0 200 500 1000"
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$OUT"
# PKG, ACTIVITY, log, sh_, devtools_socket, device_ready, network_off, checkin_logcat_guard.
. "$HERE/android-measure-common.sh"

[ -f "$APK" ] || { echo "::error::no such APK: $APK"; exit 2; }
[[ "$ROUNDS" =~ ^[0-9]+$ ]] && [ "$ROUNDS" -ge 1 ] && [ "$ROUNDS" -le 50 ] \
  || { echo "::error::rounds must be a number from 1 to 50, not '$ROUNDS'"; exit 2; }

js() { node "$HERE/cdp-eval.mjs" "$PORT" "$1"; }
attach() {
  local sock
  adb forward --remove "tcp:$PORT" >/dev/null 2>&1 || true
  sock=$(devtools_socket) || return 1
  adb forward "tcp:$PORT" "localabstract:$sock" >/dev/null
}

# One activity, nothing logged, every notice seen, the reminder and the check-in off. The
# page is kept from writing over it until it is opened again.
seed() {
  local created
  created=$(sh_ date -u +%Y-%m-%dT%H:%M:%S.000Z)
  js "(() => {
    localStorage.setItem('simple-calendar-storage', JSON.stringify({ version: 0, state: {
      activities: [{ id: 'swipe-203', name: 'Measure 203', color: '#10B981',
                     createdAt: '$created', updatedAt: '$created' }],
      logs: [], yearMode: 'byActivity',
      reminderEnabled: false, reminderOffered: true,
      firstOpenedAt: '$created', feedbackInviteSeen: true, storeReviewOffered: true,
      checkinEnabled: false, checkinId: null,
      checkinLastAttempt: null, updateNoticeSeenFor: null, updatesEnabled: false } }))
    Storage.prototype.setItem = () => {}
    return true
  })()"
}

# Today ticked, as localStorage has it.
ticked() {
  js "(() => {
    const d = new Date(), p = (n) => String(n).padStart(2, '0')
    const today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
    const s = JSON.parse(localStorage.getItem('simple-calendar-storage') || '{}').state || {}
    return (s.logs || []).some((l) => l.date === today && l.completed) ? 'ticked' : 'not ticked'
  })()" 2>&1 | tr -d '"'
}

# Opens the day's sheet and ticks the activity. Says "ticked" when the box reads checked.
TICK='(async () => {
  const wait = async (find, what, ms = 10000) => {
    const end = Date.now() + ms
    for (;;) {
      const el = find()
      if (el) return el
      if (Date.now() > end) throw new Error("no " + what)
      await new Promise((r) => setTimeout(r, 50))
    }
  }
  const visible = (sel) => [...document.querySelectorAll(sel)].find((e) => e.offsetParent !== null)
  ;(await wait(() => visible("[data-testid=log-today-bar]"), "Log today")).click()
  await wait(() => visible("[data-testid=quicklog-modal]"), "the day sheet")
  await wait(() => document.getAnimations().every((a) => a.playState !== "running"), "stillness")
  const box = await wait(() => visible("[data-testid=quicklog-activity-checkbox]"), "the checkbox")
  box.click()
  await wait(() => box.checked || box.getAttribute("aria-checked") === "true", "the tick")
  return "ticked"
})()'

read -r W H < <(sh_ wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | tr x ' ')

# The recents key, then the card in the middle swiped up and off.
swipe_away() {
  sh_ input keyevent KEYCODE_APP_SWITCH
  sleep 0.8
  sh_ input swipe $((W / 2)) $((H * 55 / 100)) $((W / 2)) $((H * 5 / 100)) 150
}

device_ready || exit 1
network_off "before anything is installed" || exit 1
sh_ svc power stayon true >/dev/null 2>&1 || true
sh_ input keyevent KEYCODE_WAKEUP >/dev/null 2>&1 || true
sh_ wm dismiss-keyguard >/dev/null 2>&1 || true

adb uninstall "$PKG" >/dev/null 2>&1 || true
adb install "$APK" >"$OUT/install.txt" 2>&1 || { log "install failed"; exit 1; }
adb logcat -c
log "screen ${W}x${H}"

: >"$OUT/rounds.txt"
declare -A kept lost
notrun=0 alive=0
for d in $DELAYS; do
  kept[$d]=0 lost[$d]=0
  for i in $(seq 1 "$ROUNDS"); do
    tag="d$d-$i"
    sh_ am force-stop "$PKG"
    sh_ pm clear "$PKG" >/dev/null 2>&1
    sh_ am start -W -n "$ACTIVITY" >/dev/null
    if ! attach || ! seed >"$OUT/seed-$tag.txt" 2>&1; then
      echo "$tag NOT RUN  (could not seed)" | tee -a "$OUT/rounds.txt"; notrun=$((notrun + 1)); continue
    fi
    sleep 2
    sh_ am force-stop "$PKG"
    sh_ am start -W -n "$ACTIVITY" >/dev/null
    attach || { echo "$tag NOT RUN  (no socket after reopening)" | tee -a "$OUT/rounds.txt"; notrun=$((notrun + 1)); continue; }
    sleep 3
    t=$(js "$TICK" 2>&1)
    if [[ "$t" != *ticked* ]]; then
      echo "$tag NOT RUN  (page: $t)" | tee -a "$OUT/rounds.txt"; notrun=$((notrun + 1))
      sh_ screencap -p /sdcard/s.png && adb pull /sdcard/s.png "$OUT/$tag-not-run.png" >/dev/null 2>&1
      continue
    fi
    [ "$d" -gt 0 ] && sleep "$(awk -v ms="$d" 'BEGIN { printf "%.3f", ms / 1000 }')"
    swiped=$(date +%T.%N | cut -c1-12)
    swipe_away
    sleep 3
    pid=$(sh_ pidof "$PKG")
    sh_ input keyevent KEYCODE_HOME
    if [ -n "$pid" ]; then
      echo "$tag ALIVE  (swiped $d ms after the tick, at $swiped; process $pid still running)" | tee -a "$OUT/rounds.txt"
      alive=$((alive + 1)); continue
    fi
    sleep 1
    sh_ am start -W -n "$ACTIVITY" >/dev/null
    if ! attach; then
      echo "$tag NOT RUN  (no socket on reopening to read)" | tee -a "$OUT/rounds.txt"; notrun=$((notrun + 1)); continue
    fi
    sleep 2
    r=$(ticked)
    if [ "$r" = ticked ]; then v=KEPT; kept[$d]=$((kept[$d] + 1))
    elif [ "$r" = "not ticked" ]; then v=LOST; lost[$d]=$((lost[$d] + 1))
    else echo "$tag NOT RUN  (could not read: $r)" | tee -a "$OUT/rounds.txt"; notrun=$((notrun + 1)); continue; fi
    echo "$tag $v  (swiped $d ms after the tick, at $swiped; process gone)" | tee -a "$OUT/rounds.txt"
  done
done

adb logcat -d >"$OUT/logcat.txt" 2>&1 || true
guard_ok=true
checkin_logcat_guard || guard_ok=false
[ "$NETWORK_GUARD" = held ] || guard_ok=false

total_lost=0 counted=0
{
  echo "A tick, and Daylo swiped away from recents (#203), $(date -u '+%Y-%m-%d %H:%M UTC')"
  cat "$OUT/device.txt"
  sed "s/^/  /" apks/daylo-test.txt 2>/dev/null || true
  echo "network guard: $($guard_ok && echo held || echo BROKEN)"
  echo "the swipe left the process running (ALIVE, not counted): $alive"
  echo
  for d in $DELAYS; do
    echo "swiped $d ms after the tick: KEPT ${kept[$d]}   LOST ${lost[$d]}"
    total_lost=$((total_lost + lost[$d])); counted=$((counted + kept[$d] + lost[$d]))
  done
  echo "not run: $notrun"
  if [ "$counted" -eq 0 ]; then echo "verdict: nothing measured"
  elif [ "$total_lost" -gt 0 ]; then echo "verdict: reproduced, $total_lost of $counted ticks lost"
  else echo "verdict: did not reproduce on the emulator in $counted rounds (not the same as: works)"; fi
  echo
  cat "$OUT/rounds.txt"
} | tee "$OUT/summary.txt"

$guard_ok || exit 1
exit 0
