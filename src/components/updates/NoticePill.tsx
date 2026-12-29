import { useLayoutEffect, useRef, useState } from 'react'
import { MegaphoneIcon, RefreshIcon } from '../ui'

/**
 * A newer version, or what changed in this one, said in the header and not in the page
 * (#325): a pill beside the run that opens the details when it is pressed. It takes nothing
 * from the calendar, and it puts nothing in front of anybody: it is not one of the notices
 * of lib/notices.ts, and it holds none of them back.
 *
 * Filled green, as the Done button is. Below 1024px there is room for a word; from there,
 * for the sentence. Its name is the sentence everywhere, with the word in it, so what is
 * read out and what is on screen agree.
 *
 * On a phone the word may not fit beside a long run: measured in DejaVu Sans with a run of
 * 1000 days, the title, the run and the corner leave 79px at 360px and 39px at 320px, and
 * the word takes 75px ("Update") or 105px ("What's new"). With `fit`, the pill measures the
 * room its row leaves it, and shows the word whenever it fits and its icon alone (36px)
 * when it does not. Measured rather than decided by the width of the screen or the digits
 * of the run, because both depend on the font, and the font is the system's.
 */
type Kind = 'update' | 'restart' | 'whats-new'

interface Says {
  word: string
  sentence: (version: string) => string
  name: (version: string) => string
}

const SAYS: Record<Kind, Says> = {
  update: {
    word: 'Update',
    sentence: (v) => `Daylo ${v} is out`,
    name: (v) => `Daylo ${v} is out. Update`,
  },
  // Installed by this copy, and the relaunch did not happen (useUpdates).
  restart: {
    word: 'Restart',
    sentence: (v) => `Daylo ${v} is ready`,
    name: (v) => `Daylo ${v} is ready. Restart`,
  },
  // The visual what's new (1.6.6): it invites a look rather than states a version.
  'whats-new': {
    word: "What's new",
    sentence: () => "See what's new",
    name: (v) => `See what's new in Daylo ${v}`,
  },
}

const PILL =
  'inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-500 text-sm font-medium whitespace-nowrap text-white'

interface NoticePillProps {
  kind: Kind
  version: string
  onOpen: () => void
  /**
   * In a row that may not have room for the word: the row's width and its other children
   * decide whether the word is shown. The row has to take the free width of its own parent
   * (flex-1), so that its width does not depend on the pill.
   */
  fit?: boolean
  /**
   * What's new only: the visit it is in. A fixed halo marks it, and two waves go out at the
   * start of each visit, and stop (index.css, `.news-signal`). Keyed on the visit, so a new
   * visit starts them again; nothing pulses for ever.
   */
  visit?: number
}

export function NoticePill({ kind, version, onOpen, fit = false, visit }: NoticePillProps) {
  const says = SAYS[kind]
  const signal = kind === 'whats-new'
  const Icon = signal ? MegaphoneIcon : RefreshIcon
  const buttonRef = useRef<HTMLButtonElement>(null)
  const withWordRef = useRef<HTMLSpanElement>(null)
  const [roomForWord, setRoomForWord] = useState(true)

  // Before the first paint, so a pill that does not fit is never drawn with its word.
  useLayoutEffect(() => {
    const button = buttonRef.current
    const withWord = withWordRef.current
    const row = button?.parentElement
    if (!fit || !button || !withWord || !row) return
    const measure = () => {
      const others = [...row.children].filter((e) => e !== button)
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0
      const free =
        row.getBoundingClientRect().width -
        others.reduce((sum, e) => sum + e.getBoundingClientRect().width, 0) -
        gap * others.length
      setRoomForWord(free >= withWord.getBoundingClientRect().width)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    // The row (the screen turning), the run (a day added), and the copy with the word (the
    // font arriving).
    const observer = new ResizeObserver(measure)
    const observeAll = () => {
      observer.disconnect()
      observer.observe(row)
      observer.observe(withWord)
      for (const other of row.children) if (other !== button) observer.observe(other)
    }
    observeAll()
    // And what the row gains or loses after the pill came: the run arrives with the second
    // day ticked while the pill is up, and a child nobody watched left the pill with its word
    // over the title (29-dic).
    const children =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => {
            observeAll()
            measure()
          })
    children?.observe(row, { childList: true })
    return () => {
      observer.disconnect()
      children?.disconnect()
    }
  }, [fit, kind, version])

  const iconOnly = fit && !roomForWord
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={says.name(version)}
      className="group relative inline-flex h-11 min-w-0 shrink-0 items-center focus:outline-none"
      data-testid={kind === 'whats-new' ? 'whats-new-pill' : 'update-pill'}
    >
      <span
        key={signal ? visit : undefined}
        className={`${PILL} transition-colors group-hover:bg-emerald-600 group-focus-visible:ring-2 group-focus-visible:ring-emerald-500 group-focus-visible:ring-offset-2 ${iconOnly ? (signal ? 'px-2' : 'px-2.5') : 'px-3'} ${signal ? `news-signal ${iconOnly ? 'news-signal-alone' : ''}` : ''}`}
        data-testid={signal ? 'news-signal' : undefined}
      >
        {/* Alone in its circle, the megaphone is 20px: it reads better there than at 16. */}
        <Icon
          className={`shrink-0 ${iconOnly && signal ? 'h-5 w-5' : 'h-4 w-4'} ${iconOnly ? 'block' : signal ? 'hidden lg:block' : 'hidden sm:block'}`}
          aria-hidden="true"
        />
        {iconOnly ? null : <span className="lg:hidden">{says.word}</span>}
        <span className="hidden lg:inline">{says.sentence(version)}</span>
      </span>
      {/* The pill as it is with its word, out of the flow and unseen: what the word needs. */}
      {fit ? (
        <span
          ref={withWordRef}
          aria-hidden="true"
          className={`${PILL} pointer-events-none invisible absolute top-0 left-0 px-3`}
          data-testid="pill-with-word"
        >
          {says.word}
        </span>
      ) : null}
      {/* And as it is at its narrowest, its icon alone: what the run in the same row
          measures against, so that the run gives way only when the pill has given all it
          can (StreakChip's `fit`). */}
      {fit ? (
        <span
          aria-hidden="true"
          className={`${PILL} pointer-events-none invisible absolute top-0 left-0 ${signal ? 'px-2' : 'px-2.5'}`}
          data-pill-narrowest=""
        >
          <Icon className={`block shrink-0 ${signal ? 'h-5 w-5' : 'h-4 w-4'}`} aria-hidden="true" />
        </span>
      ) : null}
    </button>
  )
}
