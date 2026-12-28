import { useState, useCallback, useRef } from 'react'
import { Modal, Button, ConfirmDialog } from '../ui'
import { useCalendarStore } from '../../store'
import { mergeData, parseImportFileWithValidation } from '../../lib/dataExport'
import type { Activity, ActivityLog } from '../../types'
import type { ValidationError } from '../../lib/dataExport'
import { count } from '../../lib/plural'
import { useMediaQuery } from '../../hooks/useMediaQuery'

interface ImportModalProps {
  isOpen: boolean
  onClose: () => void
}

type ImportMode = 'merge' | 'replace'

interface ParsedData {
  activities: Activity[]
  logs: ActivityLog[]
}

export function ImportModal({ isOpen, onClose }: ImportModalProps) {
  const [importMode, setImportMode] = useState<ImportMode>('merge')
  const [isDragging, setIsDragging] = useState(false)
  const [parsedData, setParsedData] = useState<ParsedData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [validationErrors, setValidationErrors] = useState<ValidationError[]>([])
  const [showConfirm, setShowConfirm] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  // A phone has nothing to drop a file from and no mouse to click with, so the zone speaks
  // in the one verb that fits a finger. Asked of the pointer and not the width: a narrow
  // window on a computer can still have a file dropped on it.
  const touchOnly = useMediaQuery('(hover: none) and (pointer: coarse)')

  const { activities, logs } = useCalendarStore()

  const clearState = () => {
    setParsedData(null)
    setError(null)
    setValidationErrors([])
    setImportMode('merge')
    setShowConfirm(false)
    setIsImporting(false)
  }

  const resetState = useCallback(() => {
    clearState()
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }, [])

  // Closed from outside, by the prop, and not through Cancel: a tap on the daily reminder
  // does that to open today's sheet (#277). Stays mounted, as App keeps it so the leaving
  // frames happen, so the close has to be as complete as Cancel's. Without this the
  // "Replace All Data?" confirmation, which follows its own flag and not the prop, stayed
  // open behind today's sheet, and the file and the replace choice were still there the
  // next time Import opened. Done during the render, so no frame shows the old state. The
  // file input needs nothing: Modal takes its content out of the page once it has left, so
  // the next open draws a new, empty one.
  const [wasOpen, setWasOpen] = useState(isOpen)
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen)
    if (!isOpen) clearState()
  }

  const handleClose = () => {
    resetState()
    onClose()
  }

  const processFile = useCallback((file: File) => {
    setError(null)
    setValidationErrors([])
    setParsedData(null)

    // Validate file type
    if (!file.name.endsWith('.json')) {
      setError('Please select a JSON file (.json)')
      return
    }

    // Validate file size (max 10MB)
    const MAX_FILE_SIZE = 10 * 1024 * 1024
    if (file.size > MAX_FILE_SIZE) {
      setError('File is too large. Maximum file size is 10MB.')
      return
    }

    const reader = new FileReader()
    reader.onload = (e) => {
      const content = e.target?.result as string
      const result = parseImportFileWithValidation(content)

      if (!result.valid || !result.sanitizedData) {
        if (result.errors.length > 0) {
          // Show the first error as the main error message
          setError(result.errors[0].message)
          // Store all errors for detailed display
          setValidationErrors(result.errors)
        } else {
          setError(
            'Invalid file format. Please ensure the file was exported from Activity Tracker.'
          )
        }
        return
      }

      setParsedData(result.sanitizedData)
    }
    reader.onerror = () => {
      setError('Failed to read file. Please try again.')
    }
    reader.readAsText(file)
  }, [])

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      setIsDragging(false)

      const file = e.dataTransfer.files[0]
      if (file) {
        processFile(file)
      }
    },
    [processFile]
  )

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (file) {
        processFile(file)
      }
    },
    [processFile]
  )

  const handleImportClick = () => {
    setShowConfirm(true)
  }

  const handleConfirmImport = () => {
    if (!parsedData) return

    setIsImporting(true)
    setShowConfirm(false)

    try {
      const store = useCalendarStore.getState()

      if (importMode === 'replace') {
        // Replace all data. Through the store, which keeps the first day of what goes.
        store.replaceRecords(parsedData.activities, parsedData.logs)
      } else {
        // Merge with existing data, through the store like replacing.
        store.mergeRecords(parsedData.activities, parsedData.logs)
      }

      handleClose()
    } finally {
      setIsImporting(false)
    }
  }

  const getConfirmMessage = () => {
    if (!parsedData) return ''

    if (importMode === 'replace') {
      return `This will replace all your current data (${count(activities.length, 'activity', 'activities')}, ${count(logs.length, 'log', 'logs')}) with the imported data (${count(parsedData.activities.length, 'activity', 'activities')}, ${count(parsedData.logs.length, 'log', 'logs')}). This action cannot be undone.`
    }

    // What the merge would do, worked out on what is here now (#195): the same merge the
    // store runs on Import, so what this says is what happens.
    const { joinedByName, notesAdded, notesTooLong } = mergeData(
      activities,
      logs,
      parsedData.activities,
      parsedData.logs
    )
    const said = [
      `This will merge ${count(parsedData.activities.length, 'activity', 'activities')} and ${count(parsedData.logs.length, 'log', 'logs')} with your existing data.`,
    ]
    if (joinedByName === 1) {
      said.push(
        '1 of these has the same name as one you already have. Its entries will be added to yours.'
      )
    } else if (joinedByName > 1) {
      said.push(
        `${joinedByName} of these have the same name as ones you already have. Their entries will be added to yours.`
      )
    }
    said.push(
      notesAdded > 0
        ? 'Entries already here stay, and notes from the file are added to them.'
        : 'Entries already here stay as they are.'
    )
    // Never in a backup Daylo wrote: no screen writes a note that long. Said all the same,
    // so that nothing is left out without a word.
    if (notesTooLong > 0) {
      said.push(
        `${count(notesTooLong, 'note', 'notes')} from the file would make an entry too long to import again, and ${notesTooLong === 1 ? 'is' : 'are'} left out.`
      )
    }
    return said.join(' ')
  }

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={handleClose}
        title="Import Data"
        takeFocus
        footer={
          <div className="flex gap-3">
            <Button variant="secondary" onClick={handleClose} className="flex-1">
              Cancel
            </Button>
            <Button
              onClick={handleImportClick}
              disabled={!parsedData || isImporting}
              className="flex-1"
            >
              {isImporting ? (
                <span className="flex items-center gap-2">
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                      fill="none"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                  Importing...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
                    />
                  </svg>
                  Import Data
                </span>
              )}
            </Button>
          </div>
        }
      >
        <div className="space-y-6">
          {/* A label and not a div, which is the whole of the fix.
              It was a div with an onClick, carrying no role, no tabIndex and no key
              handler, over an input that was `hidden`: display:none, so not focusable and
              not in the accessibility tree either. Somebody on a keyboard or a screen
              reader opened Import and found nothing to activate, with Cancel the only
              enabled control. A backup matters on exactly one day, and on that day they
              could not reach it.
              Wrapping the input makes the browser do all of it: the whole zone stays
              clickable, Tab reaches the input, Enter opens the picker because that is what
              a focused file input does, and the words inside become its accessible name.
              No roles, no key handlers, nothing to keep in step with native behaviour. */}
          <label
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`
              relative block border-2 border-dashed rounded-lg p-8 text-center cursor-pointer
              focus-within:outline-none focus-within:ring-2 focus-within:ring-emerald-500
              transition-colors duration-200
              ${
                isDragging
                  ? 'border-emerald-500 bg-emerald-50'
                  : parsedData
                    ? 'border-emerald-300 bg-emerald-50'
                    : error
                      ? 'border-red-300 bg-red-50'
                      : 'border-gray-300 hover:border-emerald-400 hover:bg-gray-50'
              }
            `}
          >
            {/* sr-only and not hidden: it has to stay focusable and stay in the
                accessibility tree. The ring above is drawn on the zone instead, because
                the input itself is a pixel nobody can see. */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleFileChange}
              className="sr-only"
            />

            {parsedData ? (
              <div className="space-y-2">
                <div className="w-12 h-12 mx-auto rounded-full bg-emerald-100 flex items-center justify-center">
                  <svg
                    className="w-6 h-6 text-emerald-600"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </div>
                <p className="text-sm font-medium text-gray-900">File validated</p>
                {/* The same words with a mouse or a finger: "Click to select" asked for a
                    mouse, and choosing is what both do. */}
                <p className="text-sm text-gray-500">Choose a different file</p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="w-12 h-12 mx-auto rounded-full bg-gray-100 flex items-center justify-center">
                  <svg
                    className="w-6 h-6 text-gray-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                    />
                  </svg>
                </div>
                {touchOnly ? (
                  <p className="text-sm font-medium text-gray-900">Choose your backup file</p>
                ) : (
                  <>
                    <p className="text-sm font-medium text-gray-900">Drop your backup file here</p>
                    <p className="text-sm text-gray-500">or click to browse</p>
                  </>
                )}
                <p className="text-xs text-gray-400 mt-1">Supports JSON files only</p>
              </div>
            )}
          </label>

          {/* Error message */}
          {error && (
            <div className="space-y-2">
              <div className="flex items-start gap-2 p-3 bg-red-50 rounded-lg">
                <svg
                  className="w-5 h-5 text-red-500 flex-shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <p className="text-sm text-red-700">{error}</p>
              </div>
              {/* Show additional validation errors if there are more than one */}
              {validationErrors.length > 1 && (
                <div className="p-3 bg-red-50 rounded-lg">
                  <p className="text-xs font-medium text-red-700 mb-2">
                    Additional validation errors ({validationErrors.length - 1}):
                  </p>
                  <ul className="text-xs text-red-600 space-y-1 max-h-32 overflow-y-auto">
                    {validationErrors.slice(1, 6).map((err, idx) => (
                      <li key={idx} className="flex items-start gap-1">
                        <span className="text-red-400">-</span>
                        <span>{err.message}</span>
                      </li>
                    ))}
                    {validationErrors.length > 6 && (
                      <li className="text-red-400 italic">
                        ...and {validationErrors.length - 6} more errors
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Preview */}
          {parsedData && (
            <div className="bg-gray-50 rounded-lg p-4">
              <p className="text-sm font-medium text-gray-900 mb-2">Found in file:</p>
              <ul className="space-y-1 text-sm text-gray-600">
                <li className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  {count(parsedData.activities.length, 'activity', 'activities')}
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-blue-500" />
                  {count(parsedData.logs.length, 'log entry', 'log entries')}
                </li>
              </ul>
            </div>
          )}

          {/* Import mode selection */}
          {parsedData && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-gray-700">Import mode:</p>

              <label className="flex items-start gap-3 p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50">
                <input
                  type="radio"
                  name="importMode"
                  value="merge"
                  checked={importMode === 'merge'}
                  onChange={() => setImportMode('merge')}
                  className="app-radio mt-0.5"
                />
                <div className="flex-1">
                  <span className="font-medium text-gray-900">Merge with existing</span>
                  <p className="text-sm text-gray-500 mt-0.5">
                    Add new items, skip duplicates. Your current data stays intact.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50">
                <input
                  type="radio"
                  name="importMode"
                  value="replace"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                  className="app-radio mt-0.5"
                />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-gray-900">Replace all</span>
                    <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">
                      Caution
                    </span>
                  </div>
                  <p className="text-sm text-gray-500 mt-0.5">
                    Clear all current data and import fresh.
                  </p>
                </div>
              </label>
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={showConfirm}
        onClose={() => setShowConfirm(false)}
        onConfirm={handleConfirmImport}
        title={importMode === 'replace' ? 'Replace All Data?' : 'Confirm Import'}
        message={getConfirmMessage()}
        confirmText={importMode === 'replace' ? 'Replace All' : 'Import'}
        variant={importMode === 'replace' ? 'warning' : 'default'}
      />
    </>
  )
}
