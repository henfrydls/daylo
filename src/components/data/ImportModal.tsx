import { useState, useCallback, useRef } from 'react'
import { isLeftToTheBackupInput } from '../../lib/strayDrops'
import { Modal, Button, ConfirmDialog, useToast } from '../ui'
import { useCalendarStore } from '../../store'
import {
  exportToJSON,
  generateExportFilename,
  mergeData,
  parseImportFileWithValidation,
} from '../../lib/dataExport'
import { saveTextFile } from '../../lib/fileSave'
import { importProblemBefore, importProblemOf, type ImportProblem } from '../../lib/importProblem'
import type { Activity, ActivityLog } from '../../types'
import { count } from '../../lib/plural'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { onAndroidApp } from '../../lib/reminders'

// What the file picker is asked for. In the Android app, not ".json" alone: older Android
// does not know it, on Android 9 the picker got an empty list of types and the app closed
// (#205). These are the types a backup is given on those phones. Elsewhere ".json" alone,
// because on Windows, macOS and Linux the types become the dialog's filter, and text and
// any file would offer far more than backups. Either way the name decides what gets in
// once a file is chosen (importProblemBefore).
const BACKUP_TYPES_ON_ANDROID = '.json,application/json,text/plain,application/octet-stream'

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
  const [problem, setProblem] = useState<ImportProblem | null>(null)
  const [showConfirm, setShowConfirm] = useState(false)
  // The copy offered before replacing (#219): not asked yet, being saved, saved, or why not.
  // `asked` is the web: the browser was handed a download and nothing comes back to say
  // whether it kept it, so the copy is not called saved and the button stays.
  const [copy, setCopy] = useState<
    'none' | 'saving' | 'saved' | { asked: string } | { failed: string }
  >('none')
  const [isImporting, setIsImporting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  // A phone has nothing to drop a file from and no mouse to click with, so the zone speaks
  // in the one verb that fits a finger. Asked of the pointer and not the width: a narrow
  // window on a computer can still have a file dropped on it.
  const touchOnly = useMediaQuery('(hover: none) and (pointer: coarse)')

  const { activities, logs } = useCalendarStore()
  const { showToast } = useToast()

  const clearState = () => {
    setParsedData(null)
    setProblem(null)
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
  // "Replace everything?" confirmation, which follows its own flag and not the prop, stayed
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
    setProblem(null)
    setParsedData(null)

    // A CSV export, another kind of file, or one larger than any backup: said before it is
    // read, in words that say what to look for instead.
    const before = importProblemBefore(file.name, file.size)
    if (before) {
      setProblem(before)
      return
    }

    const reader = new FileReader()
    reader.onload = (e) => {
      const content = e.target?.result as string
      const result = parseImportFileWithValidation(content)

      if (!result.valid || !result.sanitizedData) {
        setProblem(importProblemOf(result.errors))
        return
      }

      setParsedData(result.sanitizedData)
    }
    reader.onerror = () => {
      setProblem(importProblemOf([]))
    }
    reader.readAsText(file)
  }, [])

  // A file from a Linux desktop comes with no file in it, only its address (see
  // lib/strayDrops.ts): it is left to the file input under the pointer, whose own default
  // takes it and says so with a change. Lit all the same while it is over the zone.
  const handleDragOver = useCallback((e: React.DragEvent) => {
    if (!isLeftToTheBackupInput(e.nativeEvent)) e.preventDefault()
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
      setIsDragging(false)
      if (isLeftToTheBackupInput(e.nativeEvent)) return
      e.preventDefault()
      e.stopPropagation()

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
      // Emptied once read: an engine sends no change for a file the input already holds,
      // so the same backup dropped or chosen again would do nothing.
      e.target.value = ''
    },
    [processFile]
  )

  const handleImportClick = () => {
    setCopy('none')
    setShowConfirm(true)
  }

  // The same save as Export > JSON: the same file, under the same name, through the same
  // picker. Not required: replacing works without it, as it always did.
  const handleSaveCopy = async () => {
    // The button is disabled while it saves and gone once a save window has saved it (on
    // the web it stays): the focus would be lost with it. It waits on Cancel and not on
    // Replace all, so one Enter too many replaces nothing.
    cancelRef.current?.focus()
    setCopy('saving')
    try {
      const name = generateExportFilename('json')
      const result = await saveTextFile(exportToJSON(activities, logs), name, 'application/json')
      // Saved only when a save window chose where. A download is the browser's to finish or
      // to drop, refused or blocked as well, and nothing comes back to say which: said as
      // the rescue screen says it (src/lib/rescueCopy.ts).
      if (!result.saved) setCopy('none')
      else if (result.viaDialog) setCopy('saved')
      else setCopy({ asked: name })
    } catch (failure) {
      setCopy({ failed: failure instanceof Error ? failure.message : String(failure) })
    }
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

      // It used to close without a word, leaving whether anything happened to be found out.
      const now = useCalendarStore.getState()
      showToast(
        `Imported. You now have ${count(now.activities.length, 'activity', 'activities')} and ${count(now.logs.length, 'entry', 'entries')}.`,
        'success'
      )
      handleClose()
    } finally {
      setIsImporting(false)
    }
  }

  const both = (a: number, e: number) =>
    `${count(a, 'activity', 'activities')} and ${count(e, 'entry', 'entries')}`

  const nothingHere = activities.length === 0 && logs.length === 0

  // Paragraphs, the count first and alone: four sentences run together and centered were
  // hard to read on a phone.
  const getConfirmMessage = (): string[] => {
    if (!parsedData) return []
    const coming = both(parsedData.activities.length, parsedData.logs.length)

    if (importMode === 'replace') {
      if (nothingHere) return [`Nothing is here yet. The ${coming} in this file will be imported.`]
      return [
        `The ${both(activities.length, logs.length)} here will be replaced by the ${coming} in this file.`,
        'This cannot be undone.',
      ]
    }

    // What the merge would do, worked out on what is here now (#195): the same merge the
    // store runs on Import, so what this says is what happens.
    const { joinedByName, activitiesAdded, entriesAdded, notesAdded, notesTooLong } = mergeData(
      activities,
      logs,
      parsedData.activities,
      parsedData.logs
    )
    const said: string[] = []
    if (joinedByName === 1) {
      said.push(
        '1 of these has the same name as one you already have. Its entries will be added to yours.'
      )
    } else if (joinedByName > 1) {
      said.push(
        `${joinedByName} of these have the same name as ones you already have. Their entries will be added to yours.`
      )
    }
    // Days, not entries: a note from the file may be joined to an entry here, so "entries
    // stay as they are" would not be true. Notes are not named at all: no screen in Daylo
    // shows one, and a question should not promise what nobody can find (review of 1.6.6).
    said.push('Days you already have stay as they are.')
    // Never in a backup Daylo wrote: no screen writes a note that long. Said all the same,
    // so that nothing is left out without a word.
    const tooLong =
      notesTooLong > 0
        ? `${count(notesTooLong, 'note', 'notes')} in the file ${notesTooLong === 1 ? 'is' : 'are'} too long to add, and ${notesTooLong === 1 ? 'is' : 'are'} left out.`
        : null
    if (tooLong) said.push(tooLong)
    // Nothing new: saying the file's count would promise what does not happen, as it did
    // for a file imported a second time. A note left out is still said.
    if (activitiesAdded === 0 && entriesAdded === 0) {
      // "Everything is already here" is not true of a note that is not, nor of a file with
      // no entry at all: there, what is so is that no entry is new.
      if (notesAdded > 0 || parsedData.logs.length === 0) {
        const none = 'There are no new entries in this file.'
        return tooLong ? [none, tooLong] : [none]
      }
      if (tooLong) return ['Nothing new will be added from this file.', tooLong]
      return ['Everything in this file is already here.']
    }
    const allNew =
      activitiesAdded === parsedData.activities.length && entriesAdded === parsedData.logs.length
    let counted: string
    if (allNew) counted = `${coming} will be added to what is here.`
    else {
      const parts = [
        activitiesAdded > 0 ? count(activitiesAdded, 'activity', 'activities') : null,
        entriesAdded > 0 ? count(entriesAdded, 'entry', 'entries') : null,
      ].filter((part): part is string => part !== null)
      const one = parts.length === 1 && (activitiesAdded === 1 || entriesAdded === 1)
      counted = `${parts.join(' and ')} in this file ${one ? 'is' : 'are'} new and will be added to what is here.`
    }
    return [counted, said.join(' ')]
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
                    : problem
                      ? 'border-red-300 bg-red-50'
                      : 'border-gray-300 hover:border-emerald-400 hover:bg-gray-50'
              }
            `}
          >
            {/* Over the whole zone and unseen, and not hidden: it has to stay focusable
                and stay in the accessibility tree. The ring above is drawn on the zone,
                because the input itself is never seen. It covers the zone so that a file
                from a Linux desktop is let go on it, the one thing that takes such a file
                (see lib/strayDrops.ts); a click on it opens the picker, as a click on the
                label did. Over the zone's 2px border too, which is the label's and would
                take the drop otherwise. An empty title, or Chromium names the file chosen
                on hover. */}
            <input
              ref={fileInputRef}
              type="file"
              accept={onAndroidApp() ? BACKUP_TYPES_ON_ANDROID : '.json'}
              onChange={handleFileChange}
              data-backup-drop=""
              title=""
              className="absolute -inset-0.5 cursor-pointer opacity-0"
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

          {/* Why the file cannot be imported, in words; the technical ones folded. */}
          {problem && (
            <div className="space-y-2 rounded-lg bg-red-50 p-3">
              <div className="flex items-start gap-2">
                <svg
                  className="w-5 h-5 text-red-500 flex-shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <p className="text-sm text-red-700">{problem.message}</p>
              </div>
              {problem.details.length > 0 && (
                <details className="pl-7 text-xs text-red-600">
                  <summary className="cursor-pointer font-medium">Details</summary>
                  <ul className="mt-1 max-h-32 space-y-1 overflow-y-auto">
                    {problem.details.slice(0, 5).map((line, idx) => (
                      <li key={idx}>{line}</li>
                    ))}
                    {problem.details.length > 5 && <li>and {problem.details.length - 5} more</li>}
                  </ul>
                </details>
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
                  {count(parsedData.logs.length, 'entry', 'entries')}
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
                    Add what is new. Nothing here is taken away.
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
        title={importMode === 'replace' ? 'Replace everything?' : 'Import this backup?'}
        message={getConfirmMessage()}
        confirmText={importMode === 'replace' ? 'Replace all' : 'Import'}
        variant={importMode === 'replace' ? 'warning' : 'default'}
        cancelRef={cancelRef}
      >
        {importMode === 'replace' && !nothingHere && (
          <div className="mb-4 text-center sm:mb-6">
            {copy !== 'saved' && (
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => void handleSaveCopy()}
                disabled={copy === 'saving'}
              >
                Save a copy of what is here first
              </Button>
            )}
            {/* There before anything is said in them, so a screen reader hears what is. */}
            <p
              role="status"
              className="flex items-center justify-center gap-1.5 text-sm font-medium text-emerald-700"
            >
              {copy === 'saved' && (
                <>
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                  Saved a copy.
                </>
              )}
              {typeof copy === 'object' && 'asked' in copy && (
                <span className="font-normal text-gray-600">
                  Your browser was asked to save a copy as {copy.asked}.
                </span>
              )}
            </p>
            <p role="alert" className="text-sm text-red-700 empty:hidden [&:not(:empty)]:mt-2">
              {typeof copy === 'object' && 'failed' in copy ? copy.failed : null}
            </p>
          </div>
        )}
      </ConfirmDialog>
    </>
  )
}
