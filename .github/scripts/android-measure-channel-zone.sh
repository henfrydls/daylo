#!/usr/bin/env bash
# The reminder's channel turned off, and a change of time zone (1.6.8, items 65 and 66 of
# the list after 1.6.7). On the CI emulator, with root, the clock set by hand.
#
# Usage: android-measure-channel-zone.sh <apk> <out-dir>
#
#   apk  DEBUG build of the branch being measured: the DevTools protocol drives the page.
#
# Run on main for the control and on the branch with the fix. Each line of summary.txt:
#
# The time zone. Each case starts from a clean app in zone A with the clock set, seeds an
# activity and the reminder, opens Daylo so that it arms, goes home, and reads the alarm
# (origWhen, in the zone the phone is in when it is read). Then the zone moves to B, and 10
# s later the alarm is read again, with whatever was posted in the meantime.
#   Z1  Santo Domingo -> Madrid, nothing logged, reminder 21:00, at 10:00 in Santo Domingo.
#       Right: 21:00 the same day in Madrid. Without re-arming: 02:00 the next day.
#   Z2  The same move, reminder 14:00: still to come in Santo Domingo, already gone in
#       Madrid (15:00). Right: 14:00 the next day, and nothing posted on the move.
#   Z3  Madrid -> Santo Domingo, today logged, reminder 21:00, at 12:00 in Madrid. Right:
#       21:00 the next day. The risk, read in the code: the first ring waits for the start
#       of tomorrow as an instant, midnight in Madrid, which is 19:00 in Santo Domingo, so
#       re-armed there it may come at 21:00 the same day, on a day already logged.
#   Z4  Santo Domingo -> Madrid, today logged, reminder 21:00, at 10:00. Right: 21:00 the
#       next day.
#
# The channel. What the plugin answers to is_permission_granted, asked through the page.
#   C1  A clean install with the permission granted, first start: true.
#   C2  The "Daily reminder" channel turned off in Android's settings for it: false with
#       the fix, true without it (the fault).
#   C4  Still off, Daylo's own way back: Settings, the reminder row says notifications are
#       off, and tapping its switch opens what Daylo opens. RIGHT when that screen has the
#       "Daily reminder" category with a switch, i.e. somewhere it can really be turned on.
#   C3  Turned on again there, and back to Daylo: true.
#
# Exits 0 when it ran and the network guard held, whatever it found.

set -uo pipefail

APK=${1:?the APK is missing}
OUT=${2:?the output directory is missing}
PORT=9341
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$OUT"
# PKG, ACTIVITY, log, sh_, devtools_socket, device_ready, network_off, checkin_logcat_guard.
. "$HERE/android-measure-common.sh"

[ -f "$APK" ] || { echo "::error::no such APK: $APK"; exit 2; }

SD=America/Santo_Domingo
MADRID=Europe/Madrid
DAY=2027-01-04
NEXT=2027-01-05

js() { node "$HERE/cdp-eval.mjs" "$PORT" "$1"; }
attach() {
  local sock
  adb forward --remove "tcp:$PORT" >/dev/null 2>&1 || true
  sock=$(devtools_socket) || return 1
  adb forward "tcp:$PORT" "localabstract:$sock" >/dev/null
}
: >"$OUT/results.txt"
result() { echo "$1  $2" | tee -a "$OUT/results.txt"; }

# The phone's zone, as a person changing it in the settings would: through the alarm
# service, which sends TIMEZONE_CHANGED. Setting the property alone sends nothing.
set_zone() {
  sh_ cmd alarm set-timezone "$1" >>"$OUT/zone.txt" 2>&1
  # Read back rather than trusting the exit code: an unknown `cmd` subcommand exits 0.
  if [ "$(sh_ getprop persist.sys.timezone)" != "$1" ]; then
    echo "set-timezone did not take; trying service call" >>"$OUT/zone.txt"
    sh_ service call alarm 3 s16 "$1" >>"$OUT/zone.txt" 2>&1
  fi
  echo "asked $1, reads $(sh_ getprop persist.sys.timezone) $(sh_ date +%Y-%m-%d_%H:%M:%S_%Z)" >>"$OUT/zone.txt"
}

# The clock, as "<YYYY-MM-DD> <hh:mm:ss>" in the phone's zone.
set_clock() {
  local d=$1 t=$2
  sh_ date "${d:5:2}${d:8:2}${t:0:2}${t:3:2}${d:0:4}.${t:6:2}" >>"$OUT/clock.txt" 2>&1
  echo "asked $d $t, reads $(sh_ date +%Y-%m-%d_%H:%M:%S_%Z)" >>"$OUT/clock.txt"
}

# When Daylo's reminder is next due, as dumpsys alarm prints it, or "none".
due() {
  local tag=$1
  sh_ dumpsys alarm >"$OUT/dumpsys-alarm-$tag.txt" 2>&1
  grep -A8 "Alarm{.*$PKG" "$OUT/dumpsys-alarm-$tag.txt" >"$OUT/alarm-$tag.txt" || true
  if grep -q TimedNotificationPublisher "$OUT/alarm-$tag.txt"; then
    grep -m1 -oE "origWhen=[0-9-]+ [0-9:]+" "$OUT/alarm-$tag.txt" | cut -d= -f2 || echo "none"
  else
    echo none
  fi
}

# How many of Daylo's notifications are in the shade.
posted() {
  sh_ dumpsys notification --noredact >"$OUT/dumpsys-notification-$1.txt" 2>&1
  grep -c "NotificationRecord(.*pkg=$PKG" "$OUT/dumpsys-notification-$1.txt" || true
}

# A clean Daylo with one activity and the reminder on at $1:00, today ($2) logged or not.
seed_and_arm() {
  local hour=$1 logged=$2 tag=$3 created logs='[]'
  sh_ am force-stop "$PKG"
  sh_ pm clear "$PKG" >/dev/null 2>&1
  sh_ pm grant "$PKG" android.permission.POST_NOTIFICATIONS
  sh_ appops set "$PKG" SCHEDULE_EXACT_ALARM allow
  sh_ am start -W -n "$ACTIVITY" >/dev/null
  attach || { log "$tag: no DevTools socket"; return 1; }
  created=$(sh_ date -u +%Y-%m-%dT%H:%M:%S.000Z)
  if [ "$logged" != none ]; then
    logs="[{ id: 'z-$logged', activityId: 'zone-168', date: '$logged', completed: true, createdAt: '$created' }]"
  fi
  js "(() => {
    localStorage.setItem('simple-calendar-storage', JSON.stringify({ version: 0, state: {
      activities: [{ id: 'zone-168', name: 'Measure 168', color: '#10B981',
                     createdAt: '$created', updatedAt: '$created' }],
      logs: $logs, yearMode: 'byActivity',
      reminderEnabled: true, reminderHour: $hour, reminderMinute: 0,
      reminderTimeChosen: true, reminderOffered: true,
      firstOpenedAt: '$created', feedbackInviteSeen: true, storeReviewOffered: true,
      checkinEnabled: false, checkinId: null,
      checkinLastAttempt: null, updateNoticeSeenFor: null, updatesEnabled: false } }))
    Storage.prototype.setItem = () => {}
    return true
  })()" >"$OUT/seed-$tag.txt" 2>&1 || { log "$tag: could not seed"; return 1; }
  sleep 3
  sh_ am force-stop "$PKG"
  # Opened again from the seeded state, which arms the reminder; then home.
  sh_ am start -W -n "$ACTIVITY" >/dev/null
  attach || { log "$tag: no DevTools socket after reopening"; return 1; }
  sleep 8
  sh_ input keyevent KEYCODE_HOME
  sleep 2
}

# One case: zone A and clock, seeded and armed, then zone B.
zone_case() {
  local name=$1 from=$2 day=$3 time=$4 hour=$5 logged=$6 to=$7 right=$8 before after shade
  set_zone "$from"
  set_clock "$day" "$time"
  if ! seed_and_arm "$hour" "$logged" "$name"; then
    result "$name" "NOT RUN  (could not seed or open; see log.txt)"; return
  fi
  before=$(due "$name-before")
  set_zone "$to"
  sleep 10
  after=$(due "$name-after")
  shade=$(posted "$name-after")
  if [ "$after" = "$right" ] && [ "$shade" -eq 0 ]; then verdict=RIGHT; else verdict=WRONG; fi
  result "$name" "$verdict  ($from -> $to at $day $time, reminder $hour:00, logged: $logged; due before the move: $before ($from); after: $after ($to); right: $right; in the shade after the move: $shade)"
}

# What the plugin says about the permission, asked through the page.
granted() {
  attach >/dev/null 2>&1 || { echo "no socket"; return; }
  js "window.__TAURI_INTERNALS__.invoke('plugin:notification|is_permission_granted').then(String, (e) => 'rejected ' + e)" 2>&1 | tr -d '"'
}

# The importance Android has for the channel, from dumpsys notification.
importance() {
  sh_ dumpsys notification --noredact >"$OUT/dumpsys-notification-$1.txt" 2>&1
  grep -m1 -oE "NotificationChannel\{mId='default'[^}]*mImportance=[0-9]+" "$OUT/dumpsys-notification-$1.txt" \
    | grep -oE "mImportance=[0-9]+" || echo "no channel"
}

# Opens Android's screen for the channel and taps its switch. Says what it tapped.
flip_channel() {
  local tag=$1 b x1 y1 x2 y2
  sh_ am start -W -a android.settings.CHANNEL_NOTIFICATION_SETTINGS \
    --es android.provider.extra.APP_PACKAGE "$PKG" \
    --es android.provider.extra.CHANNEL_ID default >/dev/null 2>&1
  sleep 3
  sh_ uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb pull /sdcard/ui.xml "$OUT/ui-$tag.xml" >/dev/null 2>&1 || return 1
  sh_ screencap -p /sdcard/s.png && adb pull /sdcard/s.png "$OUT/channel-$tag.png" >/dev/null 2>&1
  # The first switch on the screen is the channel's own, at the top.
  b=$(grep -oE '<node [^>]*class="android.widget.Switch"[^>]*bounds="[^"]*"' "$OUT/ui-$tag.xml" \
    | head -1 | grep -oE 'bounds="[^"]*"')
  [ -n "$b" ] || return 1
  read -r x1 y1 x2 y2 < <(grep -oE '[0-9]+' <<<"$b" | tr '\n' ' ')
  sh_ input tap $(( (x1 + x2) / 2 )) $(( (y1 + y2) / 2 ))
  sleep 2
  echo "tapped $b"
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

adb logcat -c
adb uninstall "$PKG" >/dev/null 2>&1 || true
adb install "$APK" >"$OUT/install.txt" 2>&1 || { log "install failed"; exit 1; }

zone_case Z1 "$SD" "$DAY" 10:00:00 21 none "$MADRID" "$DAY 21:00:00"
zone_case Z2 "$SD" "$DAY" 10:00:00 14 none "$MADRID" "$NEXT 14:00:00"
zone_case Z3 "$MADRID" "$DAY" 12:00:00 21 "$DAY" "$SD" "$NEXT 21:00:00"
zone_case Z4 "$SD" "$DAY" 10:00:00 21 "$DAY" "$MADRID" "$NEXT 21:00:00"

# The channel, from a clean app that has the permission.
set_zone "$SD"
sh_ am force-stop "$PKG"
sh_ pm clear "$PKG" >/dev/null 2>&1
sh_ pm grant "$PKG" android.permission.POST_NOTIFICATIONS
sh_ am start -W -n "$ACTIVITY" >/dev/null
sleep 5
c1=$(granted)
result C1 "$([ "$c1" = true ] && echo RIGHT || echo WRONG)  (clean install, permission granted: is_permission_granted=$c1, channel $(importance c1))"

flipped=$(flip_channel c2-off) || flipped="no switch found"
sh_ am start -W -n "$ACTIVITY" >/dev/null
sleep 3
c2=$(granted)
result C2 "$([ "$c2" = false ] && echo RIGHT || echo WRONG)  (channel turned off, $flipped: channel $(importance c2), is_permission_granted=$c2)"
sh_ screencap -p /sdcard/s.png && adb pull /sdcard/s.png "$OUT/daylo-after-c2.png" >/dev/null 2>&1

# C4: Daylo's way back to the setting, with the channel still off.
C4_FLOW='(async () => {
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
  const gear = visible("[data-testid=settings-button]")
  if (gear) gear.click()
  else {
    ;(await wait(() => visible("[aria-label=\"More options\"]"), "More options")).click()
    const item = await wait(() => [...document.querySelectorAll("[role=menu] *")]
      .find((e) => e.textContent.trim() === "Settings" && e.offsetParent !== null), "Settings in the menu")
    item.click()
  }
  const sw = await wait(() => visible("[data-testid=reminder-switch]"), "the reminder switch")
  await new Promise((r) => setTimeout(r, 1500))
  const row = sw.closest("label, div")
  const line = (row && row.parentElement ? row.parentElement.textContent : "").replace(/\s+/g, " ").trim()
  sw.click()
  return "row: " + line.slice(0, 120)
})()'
attach >/dev/null 2>&1
c4row=$(js "$C4_FLOW" 2>&1 | tr -d '"')
sleep 3
c4focus=$(sh_ dumpsys window | grep -m1 mCurrentFocus | tr -s ' ')
sh_ uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
adb pull /sdcard/ui.xml "$OUT/ui-c4.xml" >/dev/null 2>&1
sh_ screencap -p /sdcard/s.png && adb pull /sdcard/s.png "$OUT/c4-where-daylo-sends.png" >/dev/null 2>&1
if grep -q 'text="Daily reminder"' "$OUT/ui-c4.xml" 2>/dev/null && grep -q 'class="android.widget.Switch"' "$OUT/ui-c4.xml"; then c4=RIGHT; else c4=WRONG; fi
result C4 "$c4  (Daylo $c4row; opened: $c4focus; \"Daily reminder\" on that screen: $(grep -c 'text="Daily reminder"' "$OUT/ui-c4.xml" 2>/dev/null || echo 0); see c4-where-daylo-sends.png)"
sh_ input keyevent KEYCODE_HOME

flipped=$(flip_channel c3-on) || flipped="no switch found"
sh_ am start -W -n "$ACTIVITY" >/dev/null
sleep 3
c3=$(granted)
result C3 "$([ "$c3" = true ] && echo RIGHT || echo WRONG)  (channel turned on again, $flipped: channel $(importance c3), is_permission_granted=$c3)"

adb logcat -d >"$OUT/logcat.txt" 2>&1 || true
guard_ok=true
checkin_logcat_guard || guard_ok=false
[ "$NETWORK_GUARD" = held ] || guard_ok=false

{
  echo "The reminder's channel, and a change of time zone, $(date -u '+%Y-%m-%d %H:%M UTC')"
  cat "$OUT/device.txt"
  sed "s/^/  /" apks/daylo-test.txt 2>/dev/null || true
  echo "network guard: $($guard_ok && echo held || echo BROKEN)"
  echo
  cat "$OUT/results.txt"
} | tee "$OUT/summary.txt"

$guard_ok || exit 1
exit 0
