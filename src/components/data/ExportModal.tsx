import { useState } from 'react'
import { Modal, Button, useToast } from '../ui'
import { useCalendarStore } from '../../store'
import { exportToJSON, exportToCSV, generateExportFilename } from '../../lib/dataExport'
import { saveTextFile, formatSavedMessage } from '../../lib/fileSave'
import { count } from '../../lib/plural'

interface ExportModalProps {
  isOpen: boolean
  onClose: () => void
}

type ExportFormat = 'json' | 'csv'

export function ExportModal({ isOpen, onClose }: ExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>('json')
  const [isExporting, setIsExporting] = useState(false)
  const { activities, logs } = useCalendarStore()
  const { showToast } = useToast()

  const handleExport = async () => {
    setIsExporting(true)

    try {
      const filename = generateExportFilename(format)
      const content =
        format === 'json' ? exportToJSON(activities, logs) : exportToCSV(activities, logs)
      const mimeType = format === 'json' ? 'application/json' : 'text/csv'

      const result = await saveTextFile(content, filename, mimeType)

      // Closing the dialog without choosing is not a failure. Nothing is announced and the
      // modal stays open, so choosing again does not mean reopening it.
      if (!result.saved) {
        return
      }

      // Only a dialog knows where the file really went. When the browser decided, naming a
      // folder would be a guess, and a wrong location is worse than no location.
      if (result.path) {
        showToast(formatSavedMessage(result.path, filename), 'success')
      }

      onClose()
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setIsExporting(false)
    }
  }

  const hasData = activities.length > 0 || logs.length > 0

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Export Your Data"
      takeFocus
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" onClick={onClose} className="flex-1">
            Cancel
          </Button>
          <Button
            onClick={() => void handleExport()}
            disabled={!hasData || isExporting}
            className="flex-1"
          >
            {isExporting ? (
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
                Exporting...
              </span>
            ) : (
              <span className="flex items-center gap-2">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                  />
                </svg>
                Export {format.toUpperCase()}
              </span>
            )}
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Data summary */}
        <div className="bg-gray-50 rounded-lg p-4">
          <div className="text-sm text-gray-600">
            <p className="font-medium text-gray-900 mb-2">Data to export:</p>
            <ul className="space-y-1">
              <li className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                {count(activities.length, 'activity', 'activities')}
              </li>
              <li className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-blue-500" />
                {count(logs.length, 'log entry', 'log entries')}
              </li>
            </ul>
          </div>
        </div>

        {/* Format selection */}
        <div className="space-y-3">
          <p className="text-sm font-medium text-gray-700">Select format:</p>

          <label className="flex items-start gap-3 p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50">
            <input
              type="radio"
              name="exportFormat"
              value="json"
              checked={format === 'json'}
              onChange={() => setFormat('json')}
              className="app-radio mt-0.5"
            />
            <div className="min-w-0 flex-1">
              {/* flex-wrap: with the phone's text at 200%, "Recommended" goes under JSON
                  instead of past the edge of the dialog. */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium text-gray-900">JSON</span>
                <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full">
                  Recommended
                </span>
              </div>
              <p className="text-sm text-gray-500 mt-0.5">
                Your backup. The only format Daylo can import back.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50">
            <input
              type="radio"
              name="exportFormat"
              value="csv"
              checked={format === 'csv'}
              onChange={() => setFormat('csv')}
              className="app-radio mt-0.5"
            />
            <div className="min-w-0 flex-1">
              <span className="font-medium text-gray-900">CSV</span>
              <p className="text-sm text-gray-500 mt-0.5">
                For Excel or Google Sheets. Cannot be imported back into Daylo.
              </p>
            </div>
          </label>
        </div>

        {!hasData && (
          <p className="text-sm text-amber-600 text-center">
            No data to export. Add some activities first.
          </p>
        )}
      </div>
    </Modal>
  )
}
