import { useMemo, useState, type MouseEvent } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { Button, Modal, RefreshIcon } from '../ui'
import { changesUrlFor } from '../../lib/whatsNew'
import { openLink } from '../../lib/openLink'
import { newsFor } from '../../whatsNew/registry'
import { ScenePlayer } from '../../whatsNew/Player'
import type { Local, NewsTarget } from '../../whatsNew/types'

/**
 * What changed in this version, when its pill is pressed (#325): the app's own dialog,
 * which on a phone is a sheet from the bottom. Asked for, so it takes the focus.
 *
 * With something drawn for this version (src/whatsNew/scenes/<version>.tsx) it draws it,
 * once, where the sentence used to be: the person's own month, moving as the new thing
 * moves it. Under it, its title and a line for what is not drawn, with All changes in it;
 * Show me takes the person to where the new thing is. With nothing drawn, or nothing that
 * applies to this device, it is the sheet it always was: the one sentence of
 * changelog.d/RELEASE-NOTE.md, All changes and Got it.
 */
interface WhatsNewSheetProps {
  isOpen: boolean
  version: string
  note: string
  /** What is on this device: what is drawn, and whether it applies. */
  local: Local
  onClose: () => void
  /** Show me: the sheet has closed, and the person is to be taken here. */
  onShowMe: (target: NewsTarget) => void
  /** Where the focus goes once it closes: the pill that opened it has gone. */
  fallbackFocus?: () => HTMLElement | null
}

/** The drawing waits for the sheet to arrive before it moves, on the same clock. */
const ARRIVES_IN = 350

function prefersLessMovement(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

export function WhatsNewSheet({
  isOpen,
  version,
  note,
  local,
  onClose,
  onShowMe,
  fallbackFocus,
}: WhatsNewSheetProps) {
  const news = useMemo(() => newsFor(version, local), [version, local])
  const drawn = news.scenes.length > 0

  const [at, setAt] = useState(0)
  const [run, setRun] = useState(0)
  const [ended, setEnded] = useState(false)
  const [reduced, setReduced] = useState(false)

  // Each opening starts from the first thing drawn, and asks again about movement: the
  // person may have changed it since.
  const [wasOpen, setWasOpen] = useState(false)
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    if (isOpen) {
      setAt(0)
      setEnded(false)
      setReduced(prefersLessMovement())
    }
  }

  const scene = news.scenes[Math.min(at, news.scenes.length - 1)]

  /**
   * All changes is a real link to the whole list. In a browser the anchor opens it; inside
   * the app an anchor would navigate the webview away from Daylo, so there the click is
   * taken, now, before the webview follows it, and handed to the system (lib/openLink).
   */
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isTauri()) return
    event.preventDefault()
    void openLink(changesUrlFor(version))
  }

  const allChanges = (
    <a
      href={changesUrlFor(version)}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="whats-new-sheet-all"
      onClick={follow}
      className="font-medium whitespace-nowrap text-emerald-700 underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
    >
      All changes
    </a>
  )

  const goTo = (next: number) => {
    setAt(next)
    setEnded(false)
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`What's new in ${version}`}
      takeFocus
      fallbackFocus={fallbackFocus}
      data-testid="whats-new-sheet"
      footer={
        drawn ? (
          <div className="flex gap-3">
            <Button
              variant="secondary"
              onClick={onClose}
              className="flex-1"
              data-testid="whats-new-sheet-close"
            >
              Got it
            </Button>
            <Button
              onClick={() => {
                onClose()
                onShowMe(scene.target)
              }}
              className="flex-1"
              data-testid="whats-new-sheet-show"
            >
              Show me
            </Button>
          </div>
        ) : (
          <div className="flex gap-3">
            {/* A link that looks like the secondary button it replaces. */}
            <a
              href={changesUrlFor(version)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="whats-new-sheet-all"
              onClick={follow}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-900 transition-colors duration-200 hover:bg-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-500 focus-visible:ring-offset-2 sm:min-h-0"
            >
              All changes
            </a>
            <Button onClick={onClose} className="flex-1" data-testid="whats-new-sheet-close">
              Got it
            </Button>
          </div>
        )
      }
    >
      {drawn ? (
        <>
          <ScenePlayer
            key={`${at}-${scene.id}`}
            scene={scene}
            local={local}
            reduced={reduced}
            run={run}
            delay={ARRIVES_IN}
            onEnd={() => setEnded(true)}
          />
          <div className="mt-1 flex min-h-[44px] items-center justify-between gap-2">
            <h3 className="font-semibold text-gray-900">{scene.title}</h3>
            {!reduced && ended && (
              <button
                type="button"
                onClick={() => setRun((count) => count + 1)}
                aria-label="Play again"
                title="Play again"
                className="news-replay-in -mr-1 flex size-11 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                data-testid="whats-new-sheet-again"
              >
                <RefreshIcon className="size-5" />
              </button>
            )}
          </div>
          <p className="text-sm text-gray-500">
            {news.also && <>{news.also} </>}
            {allChanges}
          </p>
          {news.scenes.length > 1 && (
            <div className="mt-3 flex min-h-[44px] items-center justify-between gap-2">
              {at > 0 ? (
                <Button variant="ghost" size="sm" onClick={() => goTo(at - 1)}>
                  Back
                </Button>
              ) : (
                <span />
              )}
              <span className="flex items-center gap-2 text-xs text-gray-500">
                <span className="flex gap-1.5" aria-hidden="true">
                  {news.scenes.map((_, dot) => (
                    <i
                      key={dot}
                      className={`size-1.5 rounded-full ${dot === at ? 'bg-emerald-700' : 'bg-gray-300'}`}
                    />
                  ))}
                </span>
                {at + 1} of {news.scenes.length}
              </span>
              {at < news.scenes.length - 1 ? (
                <Button variant="ghost" size="sm" onClick={() => goTo(at + 1)}>
                  Next
                </Button>
              ) : (
                <span />
              )}
            </div>
          )}
        </>
      ) : (
        <p className="text-sm text-gray-600" data-testid="whats-new-note">
          {note}
        </p>
      )}
    </Modal>
  )
}
