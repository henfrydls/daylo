#!/usr/bin/env bash
# Does the daily reminder alert again the next day, when the day before's is still in the
# notification shade (#357)? On the CI emulator, with its clock moved from one day to the
# next.
#
# Usage: android-measure-reminder-alert.sh <apk> <out-dir>
#
#   apk  DEBUG build of the branch being measured: the DevTools protocol is how the state is
#        seeded.
#
# The notification plugin builds every notification with setOnlyAlertOnce(true) and posts
# the reminder under the same id each day. Android then treats the next day's as an update
# of the one still in the shade, and an update with that flag makes no sound and does not
# show on top of the screen.
#
# Whether a post alerted is read from Daylo's NotificationRecord in dumpsys notification:
# mInterruptionTimeMs, when it last interrupted (sound and heads-up), and mUpdateTimeMs,
# when it was last posted. API 34 keeps no audible-alert time (first run, 52855899458),
# and an update with setOnlyAlertOnce does not interrupt. The whole record is kept as
# record-<tag>.txt. F1 is the control: the first reminder of all, which nothing can keep
# quiet, must read as having interrupted, or nothing here tells anything apart.
#
# Observables, named before measuring:
#   F1  Day 1, 09:00, nothing in the shade: the reminder is posted and alerts. The control.
#   S1  Day 1 again, after Daylo was opened and armed the reminder for 09:00 once more
#       (as opening the app, changing the hour or a restart can do): it is posted again
#       (mUpdateTimeMs moves), with the first still in the shade, and does NOT interrupt
#       again (mInterruptionTimeMs stays). Daylo's process is ended as Android ends it in
#       the background, not force-stopped, which would clear the shade and the alarm.
#   F2  Day 2, 09:00, with day 1's still in the shade, Daylo not opened: the reminder is
#       posted and alerts.
#   T1  After F2, Daylo has one notification in the shade, not two.
#
# The clock is set as root (google_apis images are userdebug), with automatic time off.
# Exact alarms are allowed with appops, as on a phone that granted them; inexact, the ring
# could come at any time in the hour after 09:00 (first run).
# The network rule is measurement A's, from android-measure-common.sh.
#
# Exits 0 only when F1, S1, F2 and T1 pass and the network guard held.

set -uo pipefail

APK=${1:?the APK is missing}
OUT=${2:?the output directory is missing}
PORT=9338
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$OUT"
# PKG, ACTIVITY, CHECKIN_HOST, log, sh_, devtools_socket, device_ready, network_off and
# checkin_logcat_guard.
. "$HERE/android-measure-common.sh"

[ -f "$APK" ] || { echo "::error::no such APK: $APK"; exit 2; }

js() { node "$HERE/cdp-eval.mjs" "$PORT" "$1"; }
set_result() { printf -v "R_$1" '%s' "$2"; log "$1: $2"; }
attach() {
  local sock
  adb forward --remove "tcp:$PORT" >/dev/null 2>&1 || true
  sock=$(devtools_socket) || return 1
  adb forward "tcp:$PORT" "localabstract:$sock" >/dev/null
}

DAY1=2027-01-04
DAY2=2027-01-05
DAY3=2027-01-06

# Sets the device clock to "<YYYY-MM-DD> <hh:mm:ss>" and says what it reads afterwards.
set_clock() {
  local d=$1 t=$2
  sh_ date "${d:5:2}${d:8:2}${t:0:2}${t:3:2}${d:0:4}.${t:6:2}" >>"$OUT/clock.txt" 2>&1
  echo "asked $d $t, reads $(sh_ date +%Y-%m-%d_%H:%M:%S)" >>"$OUT/clock.txt"
}
now_ms() { echo $(( $(sh_ date +%s) * 1000 )); }

# Daylo's alarm on TimedNotificationPublisher is for `day` at 09:00 (origWhen= on API 34).
alarm_for() {
  local tag=$1 day=$2
  sh_ dumpsys alarm >"$OUT/dumpsys-alarm-$tag.txt" 2>&1
  grep -A8 "Alarm{.*$PKG" "$OUT/dumpsys-alarm-$tag.txt" >"$OUT/alarm-$tag.txt" || true
  grep -q TimedNotificationPublisher "$OUT/alarm-$tag.txt" \
    && grep -Eq "(origWhen|when)=$day 09:00:00" "$OUT/alarm-$tag.txt"
}
alarm_moves_to() {
  local tag=$1 day=$2
  for _ in $(seq 1 "${3:-20}"); do
    alarm_for "$tag" "$day" && return 0
    sleep 1
  done
  return 1
}

# Daylo's NotificationRecords, as dumpsys notification lists them, kept as record-<tag>.txt.
read_records() {
  local tag=$1
  sh_ dumpsys notification --noredact >"$OUT/dumpsys-notification-$tag.txt" 2>&1
  awk -v pkg="$PKG" '
    /NotificationRecord\(/ { keep = index($0, "pkg=" pkg) > 0 }
    /^  [A-Z]/ && !/NotificationRecord/ { keep = 0 }
    keep' "$OUT/dumpsys-notification-$tag.txt" >"$OUT/record-$tag.txt"
}
records() { grep -c "NotificationRecord(.*pkg=$PKG" "$OUT/record-$1.txt" || true; }
# A field of the (first) record, in ms; empty when the record does not have it.
field_ms() { grep -oE "$2=[0-9-]+" "$OUT/record-$1.txt" | head -1 | grep -oE "[0-9-]+$"; }
interrupted_ms() { field_ms "$1" mInterruptionTimeMs; }
posted_ms() { field_ms "$1" mUpdateTimeMs; }

# Waits for the alarm to fire, which the plugin shows as the reminder and then re-arms for
# the next day.
fire() {
  local tag=$1 next=$2
  alarm_moves_to "$tag-fired" "$next" 150
}

device_ready || exit 1
network_off "before anything is installed" || exit 1
adb root >"$OUT/root.txt" 2>&1
adb wait-for-device
sleep 3
device_ready || exit 1
sh_ settings put global auto_time 0
sh_ settings put global auto_time_zone 0
sh_ svc power stayon true >/dev/null 2>&1 || true
sh_ input keyevent KEYCODE_WAKEUP >/dev/null 2>&1 || true
sh_ wm dismiss-keyguard >/dev/null 2>&1 || true
# The notification stream up, in case the image starts it at 0: a muted stream never
# alerts audibly, and F1 would read as quiet for that alone.
sh_ cmd media_session volume --stream 5 --set 5 >"$OUT/volume.txt" 2>&1 || true
set_clock "$DAY1" 08:50:00

adb logcat -c
adb uninstall "$PKG" >/dev/null 2>&1 || true
adb install "$APK" >"$OUT/install.txt" 2>&1 || { log "install failed"; exit 1; }
sh_ pm grant "$PKG" android.permission.POST_NOTIFICATIONS
sh_ appops set "$PKG" SCHEDULE_EXACT_ALARM allow

# The reminder on at 09:00, one activity, every notice seen and the check-in off.
sh_ am start -W -n "$ACTIVITY" >/dev/null
attach || { log "no DevTools socket after 60 s (is this a debug APK?)"; exit 1; }
created=$(sh_ date -u +%Y-%m-%dT%H:%M:%S.000Z)
js "(() => {
  localStorage.setItem('simple-calendar-storage', JSON.stringify({ version: 0, state: {
    activities: [{ id: 'alert-357', name: 'Measure 357', color: '#10B981',
                   createdAt: '$created', updatedAt: '$created' }],
    logs: [], yearMode: 'byActivity',
    reminderEnabled: true, reminderHour: 9, reminderMinute: 0,
    reminderTimeChosen: true, reminderOffered: true,
    firstOpenedAt: '$created', feedbackInviteSeen: true, storeReviewOffered: true,
    checkinEnabled: false, checkinId: null,
    checkinLastAttempt: null, updateNoticeSeenFor: null, updatesEnabled: false } }))
  Storage.prototype.setItem = () => {}
  return true
})()" >"$OUT/seed.txt" 2>&1 || { log "could not seed the state"; exit 1; }
sleep 20
sh_ am force-stop "$PKG"

# Opened again in a new process, which arms the reminder at launch, then sent home. A
# process still in memory would only be brought to the front, and arm nothing (first run).
# Ended as Android ends one in the background: a force-stop would also clear the shade and
# take the alarm off.
open_and_leave() {
  local pid
  sh_ am kill "$PKG"
  sleep 2
  pid=$(sh_ pidof "$PKG")
  [ -n "$pid" ] && { sh_ run-as "$PKG" kill -9 "$pid"; sleep 2; }
  [ -z "$(sh_ pidof "$PKG")" ] || { log "Daylo's process outlived the kill"; return 1; }
  sh_ am start -W -n "$ACTIVITY" >/dev/null
  attach || return 1
  sleep 8
  sh_ input keyevent KEYCODE_HOME
  sleep 2
}
open_and_leave || { log "no DevTools socket after reopening"; exit 1; }
js "(() => { const s = JSON.parse(localStorage.getItem('simple-calendar-storage') || '{}').state || {}
             return { activities: (s.activities || []).length, reminderEnabled: !!s.reminderEnabled } })()" \
  >"$OUT/seed-reopened.txt" 2>&1
if ! grep -q '"activities":1' "$OUT/seed-reopened.txt" || ! grep -q '"reminderEnabled":true' "$OUT/seed-reopened.txt"; then
  log "the seeded state did not survive reopening the app; nothing measured"
  exit 1
fi
alarm_moves_to armed-day1 "$DAY1" || { log "the reminder was not armed for $DAY1 09:00; see alarm-armed-day1.txt"; exit 1; }

# F1: day 1, nothing in the shade.
before=$(now_ms)
set_clock "$DAY1" 08:59:50
if fire f1 "$DAY2"; then
  sleep 3
  read_records f1
  a1=$(interrupted_ms f1)
  if [ -z "$a1" ]; then set_result F1 "NOT MEASURED  (the record says nothing of interrupting; see record-f1.txt)"
  elif [ "$a1" -ge "$before" ]; then set_result F1 "PASS  (interrupted at $a1; $(records f1) in the shade)"
  else set_result F1 "FAIL  (no interruption since $before: $a1; the control did not alert, see record-f1.txt)"; fi
else
  set_result F1 "FAIL  (the alarm did not fire and move to $DAY2; see alarm-f1-fired.txt)"
fi

# S1: day 1 again. Daylo opened at 08:55 arms 09:00 once more, with the first in the shade.
set_clock "$DAY1" 08:55:00
open_and_leave || true
if alarm_moves_to armed-again "$DAY1"; then
  set_clock "$DAY1" 08:59:50
  if fire s1 "$DAY2"; then
    sleep 3
    read_records s1
    s1=$(interrupted_ms s1)
    p1=$(posted_ms s1)
    if [ -z "${a1:-}" ] || [ -z "$s1" ] || [ -z "$p1" ]; then set_result S1 "NOT MEASURED  (no times to compare)"
    elif [ "$p1" -le "$a1" ]; then set_result S1 "NOT MEASURED  (not posted again: last post $p1)"
    elif [ "$s1" = "$a1" ]; then set_result S1 "PASS  (posted again at $p1, no new interruption: still $s1; $(records s1) in the shade)"
    else set_result S1 "FAIL  (interrupted again the same day: $a1 -> $s1)"; fi
  else
    set_result S1 "NOT MEASURED  (the alarm did not fire again; see alarm-s1-fired.txt)"
  fi
else
  set_result S1 "NOT MEASURED  (opening Daylo did not arm $DAY1 09:00 again; see alarm-armed-again.txt)"
fi

# F2 and T1: day 2, with day 1's in the shade, Daylo not opened.
read_records before-f2
before=$(now_ms)
set_clock "$DAY2" 08:59:50
if fire f2 "$DAY3"; then
  sleep 3
  read_records f2
  a2=$(interrupted_ms f2)
  if [ -z "$a2" ]; then set_result F2 "NOT MEASURED  (the record says nothing of interrupting; see record-f2.txt)"
  elif [ "$a2" -ge "$before" ]; then set_result F2 "PASS  (interrupted at $a2, posted at $(posted_ms f2))"
  else set_result F2 "FAIL  (posted at $(posted_ms f2) without interrupting: last interruption $a2)"; fi
  n=$(records f2)
  if [ "$n" = 1 ]; then set_result T1 "PASS  (one in the shade)"
  else set_result T1 "FAIL  ($n in the shade)"; fi
else
  set_result F2 "FAIL  (the alarm did not fire and move to $DAY3; see alarm-f2-fired.txt)"
  set_result T1 "NOT MEASURED  (no second day)"
fi

adb logcat -d >"$OUT/logcat.txt" 2>&1 || true
guard_ok=true
checkin_logcat_guard || guard_ok=false
[ "$NETWORK_GUARD" = held ] || guard_ok=false

{
  echo "The reminder alerts again the next day (#357), $(date -u '+%Y-%m-%d %H:%M UTC')"
  cat "$OUT/device.txt"
  echo "network guard: $($guard_ok && echo held || echo BROKEN)"
  echo
  for id in F1 S1 F2 T1; do r="R_$id"; printf '%-3s %s\n' "$id" "${!r:-NOT MEASURED}"; done
} | tee "$OUT/summary.txt"

$guard_ok || exit 1
for id in F1 S1 F2 T1; do r="R_$id"; [[ "${!r:-}" == PASS* ]] || exit 1; done
exit 0
