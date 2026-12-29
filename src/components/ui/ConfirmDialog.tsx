import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { Button } from './Button'
import {
  useFocusTrap,
  useFirstFocus,
  useAnimatedPresence,
  useArrival,
  useCountsAsOpenDialog,
} from '../../hooks'
import { DIALOG_CURVE, DIALOG_STAYS_FOR } from './Modal'

interface ConfirmDialogProps {
  isOpen: boolean
  /** Closes it, whichever way: the cancel button, the backdrop, Escape, or after confirming. */
  onClose: () => void
  onConfirm: () => void
  /**
   * The cancel button only, called before onClose. For a question where saying no is an
   * answer and tapping beside the dialog is not (the reminder offer): without it the two
   * are the same door.
   */
  onCancel?: () => void
  title: string
  /**
   * One paragraph, or several: each string its own paragraph. A long question centered on a
   * phone reads as one block, so a count that matters goes first and alone (#219).
   */
  message: string | string[]
  /** Anything to do before answering, such as saving a copy, between the words and the buttons. */
  children?: ReactNode
  /** The cancel button, for something in `children` that has to leave the focus there. */
  cancelRef?: Ref<HTMLButtonElement>
  confirmText?: string
  cancelText?: string
  variant?: 'danger' | 'warning' | 'default'
  'data-testid'?: string
}

/**
 * Whether more of what `box` holds waits below its bottom edge. Measured again when it is
 * scrolled, and whenever the box or anything directly in it changes size: the window
 * turning, the text size, a line appearing.
 */
function useMoreBelow(box: HTMLElement | null): boolean {
  const [moreBelow, setMoreBelow] = useState(false)
  useLayoutEffect(() => {
    if (!box) return
    const measure = () => setMoreBelow(box.scrollTop + box.clientHeight < box.scrollHeight - 1)
    measure()
    box.addEventListener('scroll', measure, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    if (observer) {
      observer.observe(box)
      for (const child of box.children) observer.observe(child)
    }
    return () => {
      box.removeEventListener('scroll', measure)
      observer?.disconnect()
    }
  }, [box])
  return moreBelow
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  onCancel,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'default',
  children,
  cancelRef,
  'data-testid': testId,
}: ConfirmDialogProps) {
  const confirmButtonRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  /**
   * The same three fixes Modal needed, for the same three reasons, because this is a copy
   * of that shell rather than a use of it: a frame to come from, a transition that names
   * the property Tailwind actually writes, and long enough in the page to finish leaving.
   * It had all three faults and nobody had looked, because what opens it is a question
   * somebody is already reading rather than a screen they are watching.
   */
  const { shouldRender, isVisible } = useAnimatedPresence(isOpen, DIALOG_STAYS_FOR)
  const arrived = useArrival(isVisible)

  // Use focus trap with autoFocus disabled so we can focus the cancel button instead
  useFocusTrap(dialogRef, isOpen, { onEscape: onClose, autoFocus: false })
  useCountsAsOpenDialog(isOpen)

  // Cancel, the safer default, which is its first control, once the dialog is on the page.
  useFirstFocus(dialogRef, isOpen && shouldRender)

  // What is asked, while more of it waits below the bottom of its box. Then a fade over that
  // edge says there is more: on a phone held sideways with large text, the last lines and
  // the button to save a copy were below the cut with nothing to say so, and the button to
  // replace in plain sight. A line over the buttons was tried first and hardly showed, and
  // the room it took left the text cut between two lines, as if the question ended there.
  // The fade leaves the half line in sight, and goes once the box is scrolled to its end.
  const [asked, setAsked] = useState<HTMLDivElement | null>(null)
  const moreBelow = useMoreBelow(asked)

  if (!shouldRender) return null

  const handleConfirm = () => {
    onConfirm()
    onClose()
  }

  const iconByVariant = {
    danger: (
      <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mb-4">
        <svg className="w-6 h-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
          />
        </svg>
      </div>
    ),
    warning: (
      <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center mb-4">
        <svg
          className="w-6 h-6 text-amber-600"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          />
        </svg>
      </div>
    ),
    default: (
      <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mb-4">
        <svg
          className="w-6 h-6 text-gray-600"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      </div>
    ),
  }

  const confirmButtonClass =
    variant === 'danger'
      ? 'bg-red-600 hover:bg-red-700 focus-visible:ring-red-500 text-white'
      : variant === 'warning'
        ? 'bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-500 text-white'
        : ''

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div
        className={`absolute inset-0 bg-black/50 transition-opacity duration-[250ms] ${arrived ? 'opacity-100' : 'opacity-0'}`}
        onClick={onClose}
        aria-hidden="true"
        data-testid="confirm-dialog-backdrop"
        // Read by index.css, which dims the scrollbar's strip along with the page.
        data-backdrop="dim"
        data-shown={arrived}
      />
      <div
        ref={dialogRef}
        className={`relative bg-white rounded-t-xl sm:rounded-xl shadow-xl max-w-sm w-full mx-0 sm:mx-4 p-4 pb-[calc(1rem+var(--inset-bottom))] sm:px-6 sm:pt-6 sm:pb-[calc(1.5rem+var(--inset-bottom))] max-h-[90dvh] flex flex-col overflow-hidden motion-safe:transition-[translate,scale,opacity] duration-[250ms] ${DIALOG_CURVE} ${
          arrived
            ? 'translate-y-0 opacity-100 sm:scale-100'
            : 'translate-y-full opacity-0 sm:translate-y-0 sm:scale-95'
        }`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        data-testid={testId}
      >
        {/* What is asked scrolls, and the buttons that answer it stay in the window, as in
            Modal. Without a height of its own, a phone held sideways with large text pushed
            the confirm button below the bottom of the screen, where nothing could reach it. */}
        <div className="relative flex-1 min-h-0 flex flex-col -mx-1">
          <div ref={setAsked} className="flex-1 overflow-y-auto min-h-0 px-1">
            <div className="text-center">
              {/* The icon only decorates, and on a window this low, a phone held sideways,
                  it took nearly two lines of what is asked, where room is shortest. */}
              <div className="[@media(max-height:480px)]:hidden" data-testid="confirm-dialog-icon">
                {iconByVariant[variant]}
              </div>
              <h2
                id="confirm-dialog-title"
                className="text-base sm:text-lg font-semibold text-gray-900 mb-2"
              >
                {title}
              </h2>
              <div
                id="confirm-dialog-message"
                className="mb-4 space-y-2 text-sm text-gray-500 sm:mb-6"
              >
                {(Array.isArray(message) ? message : [message]).map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </div>

            {children}
          </div>
          {moreBelow && (
            <div
              aria-hidden="true"
              className="more-below pointer-events-none absolute inset-x-0 bottom-0 h-3"
              data-testid="confirm-dialog-more"
            />
          )}
        </div>

        <div className="shrink-0 flex flex-col sm:flex-row gap-2 sm:gap-3">
          <Button
            ref={cancelRef}
            variant="ghost"
            className="flex-1 order-2 sm:order-1"
            onClick={() => {
              onCancel?.()
              onClose()
            }}
            data-testid="confirm-dialog-cancel"
          >
            {cancelText}
          </Button>
          <button
            ref={confirmButtonRef}
            onClick={handleConfirm}
            className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 min-h-[44px] sm:min-h-0 order-1 sm:order-2 ${
              confirmButtonClass ||
              'bg-emerald-500 hover:bg-emerald-600 focus-visible:ring-emerald-500 text-white'
            }`}
            data-testid="confirm-dialog-confirm"
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
