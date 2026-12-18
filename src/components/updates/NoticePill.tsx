import { CheckCircleIcon, RefreshIcon } from '../ui'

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
 * On the narrowest phones not even the word fits beside a long run: measured in DejaVu
 * Sans with a run of 1000 days, the title, the run and the corner leave 79px at 360px and
 * 39px at 320px, and the word takes 75px ("Update") or 105px ("What's new"). Below those
 * widths the pill is its icon alone, 36px, and its name still says it all.
 */
// Written out whole, so Tailwind finds them: below 360px for "Update", 390px for "What's new".
const NARROW = {
  update: {
    pad: 'px-3 max-[359px]:px-2.5',
    icon: 'hidden max-[359px]:block sm:block',
    word: 'max-[359px]:hidden lg:hidden',
  },
  'whats-new': {
    pad: 'px-3 max-[389px]:px-2.5',
    icon: 'hidden max-[389px]:block sm:block',
    word: 'max-[389px]:hidden lg:hidden',
  },
}
interface NoticePillProps {
  kind: 'update' | 'whats-new'
  version: string
  onOpen: () => void
}

export function NoticePill({ kind, version, onOpen }: NoticePillProps) {
  const update = kind === 'update'
  const Icon = update ? RefreshIcon : CheckCircleIcon
  const narrow = NARROW[kind]
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={update ? `Daylo ${version} is out. Update` : `What's new in ${version}`}
      className="group inline-flex h-11 min-w-0 shrink-0 items-center focus:outline-none"
      data-testid={update ? 'update-pill' : 'whats-new-pill'}
    >
      <span
        className={`inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-500 text-sm font-medium whitespace-nowrap text-white transition-colors group-hover:bg-emerald-600 group-focus-visible:ring-2 group-focus-visible:ring-emerald-500 group-focus-visible:ring-offset-2 ${narrow.pad}`}
      >
        <Icon className={`h-4 w-4 shrink-0 ${narrow.icon}`} aria-hidden="true" />
        <span className={narrow.word}>{update ? 'Update' : "What's new"}</span>
        <span className="hidden lg:inline">
          {update ? `Daylo ${version} is out` : `What's new in ${version}`}
        </span>
      </span>
    </button>
  )
}
