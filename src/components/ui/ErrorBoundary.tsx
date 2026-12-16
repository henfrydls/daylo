import { Component, useState } from 'react'
import type { ReactNode, ErrorInfo } from 'react'
import { Button } from './Button'
import { readStoredAsIs, saveCopy, type CopyOutcome } from '../../lib/rescueCopy'
import { reopen } from '../../lib/reopen'
import { WriteToUs } from './WriteToUs'

interface ErrorBoundaryProps {
  children: ReactNode
  fallback?: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  error: Error | null
  errorInfo: ErrorInfo | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    }
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo })

    // Log error to console in development
    if (import.meta.env.DEV) {
      console.error('ErrorBoundary caught an error:', error)
      console.error('Component stack:', errorInfo.componentStack)
    }
  }

  render(): ReactNode {
    const { hasError, error, errorInfo } = this.state
    const { children, fallback } = this.props

    if (hasError) {
      if (fallback) {
        return fallback
      }

      return <RanIntoAProblem error={error} errorInfo={errorInfo} />
    }

    return children
  }
}

/**
 * What somebody sees when something broke while Daylo was drawing.
 *
 * It used to say "An unexpected error occurred. Please try reloading the page." with
 * "Reload Page" and "Try Again". There is no page in an app; it did not say the data was
 * still there; and because Settings is inside this boundary, a failure that depends on the
 * data came back on every launch with Export out of reach. So this says the data is safe,
 * and it hands over a copy itself: the stored text exactly as it is on the disk, the same
 * copy the could-not-open screen makes, because whatever broke may be in the data and
 * nothing that reads it is trusted to make the copy.
 */
export function RanIntoAProblem({
  error,
  errorInfo,
}: {
  error: Error | null
  errorInfo: ErrorInfo | null
}) {
  // Read once, when the screen comes up: whether there is anything to copy decides whether
  // the button is there at all, and pressing it saves what was there then.
  const [stored] = useState(readStoredAsIs)
  const [said, setSaid] = useState<CopyOutcome>(null)
  const isDev = import.meta.env.DEV

  const save = async () => {
    if (stored === null) return
    setSaid(null)
    setSaid(await saveCopy(stored, 'daylo-copy'))
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm max-w-lg w-full p-6 sm:p-8">
        {/* Error Icon */}
        <div className="flex justify-center mb-6">
          <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center">
            <svg
              className="w-8 h-8 text-red-500"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
          </div>
        </div>

        <div className="text-center mb-6">
          <h1 className="text-xl font-semibold text-gray-900 mb-2">Daylo ran into a problem</h1>
          <p className="text-gray-600 text-sm">
            Your data is still on this device. Open Daylo again. If this keeps happening, save a
            copy and send it to us at <WriteToUs />.
          </p>
        </div>

        {/* Error Details (Development only) */}
        {isDev && error && (
          <div className="mb-6">
            <details className="group">
              <summary className="cursor-pointer text-sm font-medium text-gray-700 hover:text-gray-900 transition-colors">
                <span className="ml-1">Show error details</span>
              </summary>
              <div className="mt-3 space-y-3">
                <div className="bg-gray-50 rounded-lg p-3 overflow-auto">
                  <p className="text-xs font-mono text-red-600 break-all">
                    {error.name}: {error.message}
                  </p>
                </div>
                {errorInfo?.componentStack && (
                  <div className="bg-gray-50 rounded-lg p-3 overflow-auto max-h-40">
                    <p className="text-xs font-mono text-gray-600 whitespace-pre-wrap">
                      {errorInfo.componentStack}
                    </p>
                  </div>
                )}
              </div>
            </details>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Button variant="primary" onClick={reopen} className="min-h-[44px] sm:min-h-0">
            Open again
          </Button>
          {/* Nothing stored, nothing to copy: the same rule as the could-not-open screen. */}
          {stored === null ? null : (
            <Button
              variant="secondary"
              onClick={() => void save()}
              className="min-h-[44px] sm:min-h-0"
            >
              Save a copy
            </Button>
          )}
        </div>

        {said === null ? null : (
          <p
            className={`mt-4 text-center text-sm ${said.good ? 'text-gray-600' : 'text-red-600'}`}
            aria-live="polite"
            data-testid={said.good ? 'ran-into-a-problem-saved' : 'ran-into-a-problem-failed'}
          >
            {said.text}
          </p>
        )}
      </div>
    </div>
  )
}
