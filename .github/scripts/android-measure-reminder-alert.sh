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
# of the one still in the shade, and an update with that flag makes no sound.
#
# Whether a post alerted is read from Android's event log: NotificationManagerService writes
# a notification_alert event, with the notification's key and whether it buzzed, beeped or
# blinked, each time a post alerts, and none when it does not. The records of dumpsys
# notification do not say it: mInterruptionTimeMs starts again with every post, update or
# not, and mIsInterruptive is about what is drawn, not about sound (runs 52855899458 and
# 52858088956). A post is told apart from no post by the record's address, which is new
# with every post. F1 is the control: the first reminder of all, which nothing can keep
# quiet, must alert, or nothing here tells anything apart.
#
# Observables, named before measuring:
#   F1  Day 1, 09:00, nothing in the shade: the reminder is posted and alerts. The control.
#   S1  Day 1 again: Daylo updated (adb install -r) at 08:55, which re-arms the reminder for
#       09:00 and leaves the shade alone, as a restart does. At 09:00 it is posted again,
#       with the first still in the shade, and does NOT alert again. Opening Daylo does not
#       serve for this: arming from the app takes the reminder off the shade first, so the
#       next post is a new one and alerts, before this change and after (second run).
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
# The record's address: new with every post.
record_id() { grep -m1 -oE "NotificationRecord\(0x[0-9a-f]+" "$OUT/record-$1.txt" | cut -c20-; }
interruptive() { grep -m1 -oE "mIsInterruptive=[a-z]+" "$OUT/record-$1.txt" | cut -d= -f2; }

# How many times the reminder has alerted, by the event log, kept as alerts-<tag>.txt.
alerts() {
  adb logcat -b events -d 2>/dev/null | grep "notification_alert" \
    | grep "|$PKG|1|" >"$OUT/alerts-$1.txt" || true
  wc -l <"$OUT/alerts-$1.txt" | tr -d ' '
}

# Waits for the alarm to fire, which the plugin shows as the reminder and then re-arms for
# the next day.
fire() { alarm_moves_to "$1-fired" "$2" 150; }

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
# The notification stream up, in case the image starts it at 0: a muted stream does not
# beep, and F1 would read as quiet for that alone.
sh_ cmd media_session volume --stream 5 --set 5 >"$OUT/volume.txt" 2>&1 || true
set_clock "$DAY1" 08:50:00

adb logcat -c
adb logcat -b events -c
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

# Opened again, from the seeded state, which arms today's reminder at 09:00; then home.
sh_ am start -W -n "$ACTIVITY" >/dev/null
attach || { log "no DevTools socket after reopening"; exit 1; }
sleep 8
js "(() => { const s = JSON.parse(localStorage.getItem('simple-calendar-storage') || '{}').state || {}
             return { activities: (s.activities || []).length, reminderEnabled: !!s.reminderEnabled } })()" \
  >"$OUT/seed-reopened.txt" 2>&1
sh_ input keyevent KEYCODE_HOME
sleep 2
if ! grep -q '"activities":1' "$OUT/seed-reopened.txt" || ! grep -q '"reminderEnabled":true' "$OUT/seed-reopened.txt"; then
  log "the seeded state did not survive reopening the app; nothing measured"
  exit 1
fi
alarm_moves_to armed-day1 "$DAY1" || { log "the reminder was not armed for $DAY1 09:00; see alarm-armed-day1.txt"; exit 1; }

# F1: day 1, nothing in the shade.
n0=$(alerts start)
set_clock "$DAY1" 08:59:50
if fire f1 "$DAY2"; then
  sleep 3
  read_records f1
  n1=$(alerts f1)
  if [ "$n1" -gt "$n0" ]; then set_result F1 "PASS  (alerted: $n0 -> $n1 alerts; $(records f1) in the shade, interruptive=$(interruptive f1))"
  else set_result F1 "FAIL  (no alert: $n0 -> $n1; the control did not alert, see alerts-f1.txt)"; fi
else
  set_result F1 "FAIL  (the alarm did not fire and move to $DAY2; see alarm-f1-fired.txt)"
fi

# S1: day 1 again, re-armed by an update of Daylo, with the first in the shade.
set_clock "$DAY1" 08:55:00
adb install -r "$APK" >"$OUT/install-again.txt" 2>&1
if alarm_moves_to armed-again "$DAY1" 30; then
  read_records before-s1
  n1=$(alerts before-s1)
  set_clock "$DAY1" 08:59:50
  if fire s1 "$DAY2"; then
    sleep 3
    read_records s1
    n2=$(alerts s1)
    if [ "$(records before-s1)" != 1 ]; then set_result S1 "NOT MEASURED  (the first was no longer in the shade; see record-before-s1.txt)"
    elif [ "$(record_id s1)" = "$(record_id before-s1)" ]; then set_result S1 "NOT MEASURED  (not posted again: same record $(record_id s1))"
    elif [ "$n2" = "$n1" ]; then set_result S1 "PASS  (posted again, no new alert: still $n2; $(records s1) in the shade)"
    else set_result S1 "FAIL  (alerted again the same day: $n1 -> $n2)"; fi
  else
    set_result S1 "NOT MEASURED  (the alarm did not fire again; see alarm-s1-fired.txt)"
  fi
else
  set_result S1 "NOT MEASURED  (the update did not arm $DAY1 09:00 again; see alarm-armed-again.txt)"
fi

# F2 and T1: day 2, with day 1's in the shade, Daylo not opened.
read_records before-f2
n2=$(alerts before-f2)
set_clock "$DAY2" 08:59:50
if fire f2 "$DAY3"; then
  sleep 3
  read_records f2
  n3=$(alerts f2)
  if [ "$(records before-f2)" != 1 ]; then set_result F2 "NOT MEASURED  (day 1's was no longer in the shade; see record-before-f2.txt)"
  elif [ "$n3" -gt "$n2" ]; then set_result F2 "PASS  (alerted: $n2 -> $n3, interruptive=$(interruptive f2))"
  else set_result F2 "FAIL  (posted without alerting: still $n3, interruptive=$(interruptive f2))"; fi
  n=$(records f2)
  if [ "$n" = 1 ]; then set_result T1 "PASS  (one in the shade)"
  else set_result T1 "FAIL  ($n in the shade)"; fi
else
  set_result F2 "FAIL  (the alarm did not fire and move to $DAY3; see alarm-f2-fired.txt)"
  set_result T1 "NOT MEASURED  (no second day)"
fi

adb logcat -d >"$OUT/logcat.txt" 2>&1 || true
adb logcat -b events -d >"$OUT/events.txt" 2>&1 || true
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
