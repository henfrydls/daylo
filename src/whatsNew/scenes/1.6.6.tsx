import { inWeekOrder, weekStartsOn, WEEK_STARTS } from '../../lib/weekStart'
import { pick, shiftWeek, tap } from '../gestures'
import { MiniChoice, MiniMonth } from '../kit'
import type { DrawingProps, Scene } from '../types'

/** What 1.6.6 brings, drawn: the week can start on Monday (#348). */

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/** The person's month as it is today, and the two cards of "Week starts on" under it. */
function drawWeekStart({ local, still }: DrawingProps) {
  return (
    <>
      <MiniMonth local={local} from="sunday" still={still} />
      {still === undefined && (
        <MiniChoice
          options={WEEK_STARTS.map((start) => ({
            ...start,
            letters: inWeekOrder(LETTERS, weekStartsOn(start.id)),
          }))}
          chosen="sunday"
          tapOn="monday"
        />
      )}
    </>
  )
}

export const scenes: Scene[] = [
  {
    id: 'week-start',
    target: 'week-start',
    title: 'Start your week on Monday',
    alt: 'A calendar where each week starts on Sunday. Monday is picked in Settings, and Sunday moves to the end of the week.',
    applies: () => true,
    duration: 3200,
    gestures: [tap(0.25, 'monday'), pick(0.93, 'sunday', 'monday'), shiftWeek(1.28)],
    draw: drawWeekStart,
  },
]

export const also = 'Also: importing a backup no longer duplicates activities you already have.'
