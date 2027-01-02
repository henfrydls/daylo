#!/usr/bin/env bash
# What Android's own backup brings back when Daylo is reinstalled (#327). On the CI
# emulator, with the local transport in place of Google's.
#
# Usage: android-measure-backup.sh <apk> <out-dir>
#
#   apk  DEBUG build: the DevTools protocol seeds and reads the page.
#
# Everything Daylo keeps is in the WebView's localStorage, inside the app's data folder.
# The manifest does not set android:allowBackup, so it is true, and Android's auto backup
# takes the data folder unless told otherwise. Whether it comes back decides what the
# Play listing says about data, and what somebody on a new phone finds.
#
# Steps, each written to summary.txt:
#   B0  What the installed package says: ALLOW_BACKUP among its flags or not.
#   B1  Seeded: three activities and five days logged. Daylo closed, the backup run
#       (bmgr backupnow), and what it says. The files the local transport keeps, listed.
#   B2  Uninstalled and installed again, opened: what localStorage has. This is the
#       reinstall, and the nearest the emulator comes to a new phone.
#   B3  When B2 found nothing: data cleared, then bmgr restore asked for by hand, opened:
#       what localStorage has. Says whether the backup holds the data at all.
#
# A real phone sends this to Google's transport, once a day, on Wi-Fi and charging;
# none of that is measured here, only what the backup contains and what it restores.
#
# Exits 0 when it ran and the network guard held, whatever it found.

set -uo pipefail

APK=${1:?the APK is missing}
OUT=${2:?the output directory is missing}
PORT=9345
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$OUT"
# PKG, ACTIVITY, log, sh_, devtools_socket, device_ready, network_off, checkin_logcat_guard.
. "$HERE/android-measure-common.sh"

[ -f "$APK" ] || { echo "::error::no such APK: $APK"; exit 2; }

js() { node "$HERE/cdp-eval.mjs" "$PORT" "$1"; }
attach() {
  local sock
  adb forward --remove "tcp:$PORT" >/dev/null 2>&1 || true
  sock=$(devtools_socket) || return 1
  adb forward "tcp:$PORT" "localabstract:$sock" >/dev/null
}
: >"$OUT/results.txt"
result() { echo "$1  $2" | tee -a "$OUT/results.txt"; }

# What localStorage holds, as activities and logs, or "empty".
contents() {
  js "(() => {
    const raw = localStorage.getItem('simple-calendar-storage')
    if (!raw) return 'empty'
    const s = JSON.parse(raw).state || {}
    return (s.activities || []).length + ' activities, ' + (s.logs || []).length + ' logs'
  })()" 2>&1 | tr -d '"'
}

open_and_read() {
  sh_ am start -W -n "$ACTIVITY" >/dev/null
  attach || { echo "no DevTools socket"; return; }
  sleep 3
  contents
}

device_ready || exit 1
network_off "before anything is installed" || exit 1
adb root >"$OUT/root.txt" 2>&1
adb wait-for-device
sleep 3
device_ready || exit 1
sh_ svc power stayon true >/dev/null 2>&1 || true
sh_ input keyevent KEYCODE_WAKEUP >/dev/null 2>&1 || true
sh_ wm dismiss-keyguard >/dev/null 2>&1 || true

# The local transport, which keeps backups on the device, and restore at install on.
{
  sh_ bmgr enable true
  sh_ bmgr list transports
  sh_ bmgr transport com.android.localtransport/.LocalTransport
  sh_ bmgr autorestore true
  sh_ bmgr list transports
} >"$OUT/bmgr-setup.txt" 2>&1

adb uninstall "$PKG" >/dev/null 2>&1 || true
adb install "$APK" >"$OUT/install.txt" 2>&1 || { log "install failed"; exit 1; }
adb logcat -c

sh_ dumpsys package "$PKG" >"$OUT/dumpsys-package.txt" 2>&1
flags=$(grep -m1 -E "^\s+flags=\[" "$OUT/dumpsys-package.txt" | tr -s ' ')
result B0 "$(grep -q ALLOW_BACKUP <<<"$flags" && echo "ALLOW_BACKUP set" || echo "ALLOW_BACKUP not set") ($flags)"

# Seeded, with the page kept from writing over it; then opened once more so it is the
# page's own state that gets backed up.
sh_ am start -W -n "$ACTIVITY" >/dev/null
attach || { log "no DevTools socket"; exit 1; }
created=$(sh_ date -u +%Y-%m-%dT%H:%M:%S.000Z)
js "(() => {
  const acts = ['Read', 'Walk', 'Water'].map((name, i) => ({ id: 'b-' + i, name, color: '#10B981',
    createdAt: '$created', updatedAt: '$created' }))
  const logs = ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05'].map((date, i) =>
    ({ id: 'l-' + i, activityId: 'b-0', date, completed: true, createdAt: '$created' }))
  localStorage.setItem('simple-calendar-storage', JSON.stringify({ version: 0, state: {
    activities: acts, logs, yearMode: 'byActivity', reminderEnabled: false, reminderOffered: true,
    firstOpenedAt: '$created', feedbackInviteSeen: true, storeReviewOffered: true,
    checkinEnabled: false, checkinId: null, checkinLastAttempt: null,
    updateNoticeSeenFor: null, updatesEnabled: false } }))
  Storage.prototype.setItem = () => {}
  return true
})()" >"$OUT/seed.txt" 2>&1 || { log "could not seed"; exit 1; }
sleep 3
sh_ am force-stop "$PKG"
before=$(open_and_read)
sleep 3
sh_ input keyevent KEYCODE_HOME
# Home, and left alone, not force-stopped: Android does not back up an app in the stopped
# state that force-stop leaves it in ("Backup is not allowed", the first run). The wait is
# for the WebView to write localStorage to disk on going to the back.
sleep 8

sh_ bmgr backupnow "$PKG" >"$OUT/backupnow.txt" 2>&1
sh_ find /data/cache/backup -type f -exec ls -l {} \; >"$OUT/transport-files.txt" 2>&1 || true
kept=$(grep -c "$PKG" "$OUT/transport-files.txt" || true)
result B1 "before the backup: $before; bmgr says: $(tr '\n' ' ' <"$OUT/backupnow.txt" | cut -c1-300); files under the transport naming Daylo: $kept"

adb uninstall "$PKG" >"$OUT/uninstall.txt" 2>&1
adb install "$APK" >"$OUT/install-again.txt" 2>&1 || { log "reinstall failed"; exit 1; }
sleep 3
b2=$(open_and_read)
result B2 "after uninstalling and installing again: $b2"

if [[ "$b2" != *" 5 logs"* ]]; then
  sh_ am force-stop "$PKG"
  sh_ pm clear "$PKG" >/dev/null 2>&1
  # bmgr restore wants the backup set's token now, from bmgr list sets.
  token=$(sh_ bmgr list sets | grep -m1 -oE '^ *[0-9a-f]+' | tr -d ' ')
  { sh_ bmgr list sets; echo "token: $token"; sh_ bmgr restore "$token" "$PKG"; } >"$OUT/restore.txt" 2>&1
  sleep 5
  b3=$(open_and_read)
  result B3 "restore asked for by hand: $b3; bmgr says: $(tr '\n' ' ' <"$OUT/restore.txt" | cut -c1-300)"
else
  result B3 "not needed: the reinstall brought it back"
fi

adb logcat -d >"$OUT/logcat.txt" 2>&1 || true
guard_ok=true
checkin_logcat_guard || guard_ok=false
[ "$NETWORK_GUARD" = held ] || guard_ok=false

{
  echo "What Android's backup brings back on a reinstall (#327), $(date -u '+%Y-%m-%d %H:%M UTC')"
  cat "$OUT/device.txt"
  sed "s/^/  /" apks/daylo-test.txt 2>/dev/null || true
  echo "network guard: $($guard_ok && echo held || echo BROKEN)"
  echo
  cat "$OUT/results.txt"
} | tee "$OUT/summary.txt"

$guard_ok || exit 1
exit 0
