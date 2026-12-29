import { useMemo } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { useCalendarStore } from '../store'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { onAndroidApp } from '../lib/reminders'
import { formatDate } from '../lib/dates'
import { weekStartsOn } from '../lib/weekStart'
import type { Local } from './types'

/** Which kind of device this is, from what the webview says: nothing is asked or sent. */
function platformHere(): Local['platform'] {
  if (!isTauri()) return 'web'
  if (onAndroidApp()) return 'android'
  if (/\b(iPhone|iPad|iPod)\b/.test(navigator.userAgent)) return 'ios'
  return 'desktop'
}

/**
 * What a scene may read of this device (types.ts, `Local`): the platform, whether the side
 * bar is there (the same 1024px at which it takes over), and what is already stored.
 */
export function useLocal(): Local {
  const wide = useMediaQuery('(min-width: 1024px)')
  const weekStart = useCalendarStore((s) => s.weekStart)
  const doneColor = useCalendarStore((s) => s.doneColor)
  const activities = useCalendarStore((s) => s.activities)
  const logs = useCalendarStore((s) => s.logs)
  return useMemo(
    () => ({
      platform: platformHere(),
      wide,
      // Stored as any word, so a later build's day reads as Sunday here (#322).
      weekStart: weekStartsOn(weekStart) === 1 ? 'monday' : 'sunday',
      doneColor,
      activities,
      logs,
      today: formatDate(new Date()),
    }),
    [wide, weekStart, doneColor, activities, logs]
  )
}
