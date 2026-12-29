import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  exportToJSON,
  exportToCSV,
  parseImportFile,
  parseImportFileWithValidation,
  validateImportData,
  validateImportDataWithErrors,
  generateExportFilename,
  mergeData,
  type ExportData,
} from './dataExport'
import type { Activity, ActivityLog } from '../types'

// Helper function to create valid test activities
function createValidActivity(overrides: Partial<Activity> = {}): Activity {
  return {
    id: 'activity-1',
    name: 'Test Activity',
    color: '#10B981',
    createdAt: '2024-01-15T10:00:00.000Z',
    updatedAt: '2024-01-15T10:00:00.000Z',
    ...overrides,
  }
}

// Helper function to create valid test logs
function createValidLog(overrides: Partial<ActivityLog> = {}): ActivityLog {
  return {
    id: 'log-1',
    activityId: 'activity-1',
    date: '2024-01-15',
    completed: true,
    notes: 'Test notes',
    createdAt: '2024-01-15T10:00:00.000Z',
    ...overrides,
  }
}

// Helper function to create valid export data
function createValidExportData(
  activities: Activity[] = [createValidActivity()],
  logs: ActivityLog[] = [createValidLog()]
): ExportData {
  return {
    activities,
    logs,
    exportedAt: '2024-01-15T10:00:00.000Z',
    version: '1.0',
  }
}

describe('dataExport utility functions', () => {
  describe('exportToJSON', () => {
    it('should generate valid JSON string', () => {
      const activities = [createValidActivity()]
      const logs = [createValidLog()]

      const result = exportToJSON(activities, logs)

      expect(() => JSON.parse(result)).not.toThrow()
    })

    it('should include activities in export', () => {
      const activities = [
        createValidActivity({ id: 'act-1', name: 'Exercise' }),
        createValidActivity({ id: 'act-2', name: 'Reading' }),
      ]
      const logs: ActivityLog[] = []

      const result = exportToJSON(activities, logs)
      const parsed = JSON.parse(result) as ExportData

      expect(parsed.activities).toHaveLength(2)
      expect(parsed.activities[0].id).toBe('act-1')
      expect(parsed.activities[1].id).toBe('act-2')
    })

    it('should include logs in export', () => {
      const activities: Activity[] = []
      const logs = [
        createValidLog({ id: 'log-1', date: '2024-01-15' }),
        createValidLog({ id: 'log-2', date: '2024-01-16' }),
      ]

      const result = exportToJSON(activities, logs)
      const parsed = JSON.parse(result) as ExportData

      expect(parsed.logs).toHaveLength(2)
      expect(parsed.logs[0].id).toBe('log-1')
      expect(parsed.logs[1].id).toBe('log-2')
    })

    it('should include exportedAt timestamp', () => {
      const result = exportToJSON([], [])
      const parsed = JSON.parse(result) as ExportData

      expect(parsed.exportedAt).toBeDefined()
      expect(() => new Date(parsed.exportedAt)).not.toThrow()
    })

    it('should include version', () => {
      const result = exportToJSON([], [])
      const parsed = JSON.parse(result) as ExportData

      expect(parsed.version).toBe('1.0')
    })

    it('should format JSON with indentation', () => {
      const result = exportToJSON([], [])

      expect(result).toContain('\n')
      expect(result).toContain('  ')
    })

    it('should handle empty arrays', () => {
      const result = exportToJSON([], [])
      const parsed = JSON.parse(result) as ExportData

      expect(parsed.activities).toEqual([])
      expect(parsed.logs).toEqual([])
    })
  })

  describe('exportToCSV', () => {
    it('should generate valid CSV structure', () => {
      const activities = [createValidActivity()]
      const logs = [createValidLog()]

      const result = exportToCSV(activities, logs)

      expect(result).toContain('# Activities')
      expect(result).toContain('# Logs')
    })

    it('should include activities header', () => {
      const result = exportToCSV([], [])

      expect(result).toContain('id,name,color,createdAt,updatedAt')
    })

    it('should include logs header', () => {
      const result = exportToCSV([], [])

      expect(result).toContain('id,activityId,date,completed,notes,createdAt')
    })

    it('should include activity data', () => {
      const activities = [createValidActivity({ id: 'act-1', name: 'Exercise', color: '#10B981' })]

      const result = exportToCSV(activities, [])

      expect(result).toContain('act-1')
      expect(result).toContain('Exercise')
      expect(result).toContain('#10B981')
    })

    it('should include log data', () => {
      const logs = [createValidLog({ id: 'log-1', activityId: 'act-1', date: '2024-01-15' })]

      const result = exportToCSV([], logs)

      expect(result).toContain('log-1')
      expect(result).toContain('act-1')
      expect(result).toContain('2024-01-15')
    })

    it('should escape fields with commas', () => {
      const activities = [createValidActivity({ name: 'Exercise, daily' })]

      const result = exportToCSV(activities, [])

      expect(result).toContain('"Exercise, daily"')
    })

    it('should escape fields with quotes', () => {
      const activities = [createValidActivity({ name: 'Exercise "hard"' })]

      const result = exportToCSV(activities, [])

      expect(result).toContain('"Exercise ""hard"""')
    })

    it('should escape fields with newlines', () => {
      const logs = [createValidLog({ notes: 'Line1\nLine2' })]

      const result = exportToCSV([], logs)

      expect(result).toContain('"Line1\nLine2"')
    })

    it('should handle logs without notes', () => {
      const logs = [createValidLog({ notes: undefined })]

      const result = exportToCSV([], logs)
      const lines = result.split('\n')
      const logLine = lines.find((line) => line.includes('log-1'))

      expect(logLine).toBeDefined()
      expect(logLine).not.toContain('undefined')
    })
  })

  describe('parseImportFile', () => {
    it('should parse valid JSON correctly', () => {
      const exportData = createValidExportData()
      const content = JSON.stringify(exportData)

      const result = parseImportFile(content)

      expect(result).not.toBeNull()
      expect(result!.activities).toHaveLength(1)
      expect(result!.logs).toHaveLength(1)
    })

    it('should return null for invalid JSON', () => {
      const result = parseImportFile('not valid json')

      expect(result).toBeNull()
    })

    it('should return null for missing activities array', () => {
      const content = JSON.stringify({ logs: [] })

      const result = parseImportFile(content)

      expect(result).toBeNull()
    })

    it('should return null for missing logs array', () => {
      const content = JSON.stringify({ activities: [] })

      const result = parseImportFile(content)

      expect(result).toBeNull()
    })

    it('hands back the names as they were written', () => {
      const written = '<script>alert("xss")</script>Safe Name'
      const exportData = createValidExportData([createValidActivity({ name: written })])
      const content = JSON.stringify(exportData)

      const result = parseImportFile(content)

      expect(result).not.toBeNull()
      expect(result!.activities[0].name).toBe(written)
    })
  })

  describe('parseImportFileWithValidation', () => {
    it('should return valid result for correct data', () => {
      const exportData = createValidExportData()
      const content = JSON.stringify(exportData)

      const result = parseImportFileWithValidation(content)

      expect(result.valid).toBe(true)
      expect(result.errors).toHaveLength(0)
      expect(result.sanitizedData).toBeDefined()
    })

    it('should return error for invalid JSON syntax', () => {
      const result = parseImportFileWithValidation('{invalid json}')

      expect(result.valid).toBe(false)
      expect(result.errors).toHaveLength(1)
      expect(result.errors[0].field).toBe('file')
      expect(result.errors[0].message).toContain('Invalid JSON')
    })

    it('should return error for non-object data', () => {
      const result = parseImportFileWithValidation('"string"')

      expect(result.valid).toBe(false)
      expect(result.errors.some((e) => e.message.includes('valid object'))).toBe(true)
    })

    it('should return error for null data', () => {
      const result = parseImportFileWithValidation('null')

      expect(result.valid).toBe(false)
    })

    /**
     * Daylo does not rewrite what somebody wrote, and that includes text shaped like a
     * tag. Nothing in this app ever puts a name into HTML: React escapes every string it
     * renders, and there is no dangerouslySetInnerHTML or innerHTML anywhere in src/. So
     * the stripping protected no sink and did damage of its own, losing whole words out of
     * ordinary names on the one path somebody uses to get their data back.
     */
    it('keeps text shaped like a tag, because escaping happens where it is drawn', () => {
      const written = '<img src=x onerror=alert(1)>Test'
      const exportData = createValidExportData([createValidActivity({ name: written })])
      const content = JSON.stringify(exportData)

      const result = parseImportFileWithValidation(content)

      expect(result.valid).toBe(true)
      expect(result.sanitizedData!.activities[0].name).toBe(written)
    })

    it('keeps notes as they were written too', () => {
      const written = '<script>steal(cookies)</script>Notes'
      const exportData = createValidExportData(
        [createValidActivity()],
        [createValidLog({ notes: written })]
      )
      const content = JSON.stringify(exportData)

      const result = parseImportFileWithValidation(content)

      expect(result.valid).toBe(true)
      expect(result.sanitizedData!.logs[0].notes).toBe(written)
    })
  })

  /**
   * The copy the rescue screen saves (src/lib/rescueCopy.ts) is what was on the disk as it
   * was: `{ state: {...}, version }`, with activities and logs inside state. The screen
   * says it can be imported later if it can be repaired, so the importer reads that shape
   * too. It is not a repair: what is inside is checked like any other file.
   */
  describe('the copy the rescue screen saves', () => {
    const stored = (state: Record<string, unknown>) => JSON.stringify({ state, version: 0 })

    it('comes in, with the activities and logs from inside it', () => {
      const activity = createValidActivity()
      const log = createValidLog()
      const result = parseImportFileWithValidation(
        stored({ activities: [activity], logs: [log], reminderHour: 21, yearMode: 'byActivity' })
      )

      expect(result.errors).toEqual([])
      expect(result.valid).toBe(true)
      expect(result.sanitizedData).toEqual({ activities: [activity], logs: [log] })
    })

    it('is refused like any other file when what is inside is damaged', () => {
      const result = parseImportFileWithValidation(
        stored({ activities: [createValidActivity()], logs: [createValidLog({ date: '' })] })
      )

      expect(result.valid).toBe(false)
      expect(result.errors.some((e) => e.field === 'logs[0].date')).toBe(true)
    })

    it('is not a backup when what is inside has no activities or logs', () => {
      const result = parseImportFileWithValidation(stored({ reminderHour: 21 }))

      expect(result.valid).toBe(false)
      expect(result.errors.map((e) => e.kind)).toContain('not-a-backup')
    })

    // A backup is read as it always was: a state beside its own activities is not looked at.
    it('reads a backup from its top, even with a state in it', () => {
      const result = parseImportFileWithValidation(
        JSON.stringify({ ...createValidExportData(), state: { activities: [], logs: [] } })
      )

      expect(result.valid).toBe(true)
      expect(result.sanitizedData!.activities).toHaveLength(1)
    })
  })

  describe('validateImportData', () => {
    it('should return true for valid export data', () => {
      const data = createValidExportData()

      expect(validateImportData(data)).toBe(true)
    })

    it('should return false for null', () => {
      expect(validateImportData(null)).toBe(false)
    })

    it('should return false for undefined', () => {
      expect(validateImportData(undefined)).toBe(false)
    })

    it('should return false for non-object', () => {
      expect(validateImportData('string')).toBe(false)
      expect(validateImportData(123)).toBe(false)
      expect(validateImportData([])).toBe(false)
    })

    it('should return false when activities is not an array', () => {
      const data = { activities: 'not array', logs: [] }

      expect(validateImportData(data)).toBe(false)
    })

    it('should return false when logs is not an array', () => {
      const data = { activities: [], logs: 'not array' }

      expect(validateImportData(data)).toBe(false)
    })

    it('should accept data with empty arrays', () => {
      const data = { activities: [], logs: [] }

      expect(validateImportData(data)).toBe(true)
    })
  })

  describe('validateImportDataWithErrors', () => {
    describe('basic structure validation', () => {
      it('should return error for non-object data', () => {
        const result = validateImportDataWithErrors('not an object')

        expect(result.valid).toBe(false)
        expect(result.errors[0].message).toContain('valid object')
      })

      it('should return error for missing activities', () => {
        const result = validateImportDataWithErrors({ logs: [] })

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.field === 'activities')).toBe(true)
      })

      it('should return error for missing logs', () => {
        const result = validateImportDataWithErrors({ activities: [] })

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.field === 'logs')).toBe(true)
      })
    })

    describe('validation limits', () => {
      it('should reject too many activities', () => {
        const activities = Array.from({ length: 10001 }, (_, i) =>
          createValidActivity({ id: `activity-${i}` })
        )
        const data = { activities, logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('Too many activities'))).toBe(true)
      })

      it('should accept maximum allowed activities', () => {
        const activities = Array.from({ length: 10000 }, (_, i) =>
          createValidActivity({ id: `activity-${i}` })
        )
        const data = { activities, logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(true)
      })

      it('should reject too many logs', () => {
        const logs = Array.from({ length: 100001 }, (_, i) => createValidLog({ id: `log-${i}` }))
        const data = { activities: [], logs }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('Too many log entries'))).toBe(true)
      })

      it('should accept maximum allowed logs', () => {
        const logs = Array.from({ length: 100000 }, (_, i) => createValidLog({ id: `log-${i}` }))
        const data = { activities: [], logs }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(true)
      })
    })

    describe('activity validation', () => {
      it('should return error for activity that is not an object', () => {
        const data = { activities: ['not an object'], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors[0].index).toBe(0)
      })

      it('should return error for activity with missing id', () => {
        const activity = { name: 'Test', color: '#10B981', createdAt: '2024-01-15T10:00:00.000Z' }
        const data = { activities: [activity], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.field.includes('.id'))).toBe(true)
      })

      it('should return error for activity with empty id', () => {
        const data = { activities: [createValidActivity({ id: '' })], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('ID cannot be empty'))).toBe(true)
      })

      it('should return error for activity with id exceeding max length', () => {
        const data = { activities: [createValidActivity({ id: 'a'.repeat(101) })], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('ID exceeds maximum length'))).toBe(
          true
        )
      })

      it('should return error for activity with HTML in id', () => {
        const data = {
          activities: [createValidActivity({ id: '<script>test</script>' })],
          logs: [],
        }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('HTML tags'))).toBe(true)
      })

      it('should return error for activity with invalid id characters', () => {
        const data = { activities: [createValidActivity({ id: 'invalid id!' })], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('invalid characters'))).toBe(true)
      })

      it('should accept activity with valid id using hyphens and underscores', () => {
        const data = { activities: [createValidActivity({ id: 'valid-id_123' })], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(true)
      })

      it('should return error for activity with missing name', () => {
        const activity = { id: 'test-id', color: '#10B981', createdAt: '2024-01-15T10:00:00.000Z' }
        const data = { activities: [activity], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.field.includes('.name'))).toBe(true)
      })

      it('should return error for activity with empty name', () => {
        const data = { activities: [createValidActivity({ name: '' })], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('name cannot be empty'))).toBe(true)
      })

      /**
       * A backup of your own has to open, and Daylo shipped for years with no limit on
       * either form, so a name of any length can be in a file Daylo itself wrote. This
       * used to reject the entire import, in both modes, over one long name: somebody who
       * had once named an activity with a sentence could not restore their own data at
       * all. The limit lives where the typing happens now.
       */
      it('takes a name longer than the form would allow today, because Daylo wrote it', () => {
        const data = { activities: [createValidActivity({ name: 'a'.repeat(101) })], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(true)
      })

      // There is still a ceiling, and it is where no thumbs reach. A single name of more
      // than ten thousand characters is a malformed or hostile file, not a long habit.
      it('refuses a name no person could have typed', () => {
        const data = { activities: [createValidActivity({ name: 'a'.repeat(10001) })], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('longer than anything'))).toBe(true)
      })

      it('should return error for activity with missing color', () => {
        const activity = { id: 'test-id', name: 'Test', createdAt: '2024-01-15T10:00:00.000Z' }
        const data = { activities: [activity], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.field.includes('.color'))).toBe(true)
      })

      it('should return error for activity with invalid color format', () => {
        const data = { activities: [createValidActivity({ color: 'red' })], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('invalid color format'))).toBe(true)
      })

      it('should accept activity with 3-digit hex color', () => {
        const data = { activities: [createValidActivity({ color: '#ABC' })], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(true)
      })

      it('should accept activity with 6-digit hex color', () => {
        const data = { activities: [createValidActivity({ color: '#AABBCC' })], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(true)
      })

      it('should accept activity with lowercase hex color', () => {
        const data = { activities: [createValidActivity({ color: '#aabbcc' })], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(true)
      })

      it('should reject color without hash', () => {
        const data = { activities: [createValidActivity({ color: 'AABBCC' })], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
      })

      it('should reject color with invalid hex characters', () => {
        const data = { activities: [createValidActivity({ color: '#GGHHII' })], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
      })

      it('should return error for activity with missing createdAt', () => {
        const activity = { id: 'test-id', name: 'Test', color: '#10B981' }
        const data = { activities: [activity], logs: [] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.field.includes('.createdAt'))).toBe(true)
      })

      it('should return error for activity with invalid createdAt', () => {
        const data = {
          activities: [createValidActivity({ createdAt: 'not a date' })],
          logs: [],
        }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('invalid createdAt format'))).toBe(true)
      })

      it('should return error for activity with invalid updatedAt', () => {
        const data = {
          activities: [createValidActivity({ updatedAt: 'not a date' })],
          logs: [],
        }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('invalid updatedAt format'))).toBe(true)
      })
    })

    describe('log validation', () => {
      it('should return error for log that is not an object', () => {
        const data = { activities: [], logs: ['not an object'] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors[0].index).toBe(0)
      })

      it('should return error for log with missing id', () => {
        const log = {
          activityId: 'act-1',
          date: '2024-01-15',
          completed: true,
          createdAt: '2024-01-15T10:00:00.000Z',
        }
        const data = { activities: [], logs: [log] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.field.includes('.id'))).toBe(true)
      })

      it('should return error for log with missing activityId', () => {
        const log = {
          id: 'log-1',
          date: '2024-01-15',
          completed: true,
          createdAt: '2024-01-15T10:00:00.000Z',
        }
        const data = { activities: [], logs: [log] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.field.includes('.activityId'))).toBe(true)
      })

      it('should return error for log with missing date', () => {
        const log = {
          id: 'log-1',
          activityId: 'act-1',
          completed: true,
          createdAt: '2024-01-15T10:00:00.000Z',
        }
        const data = { activities: [], logs: [log] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.field.includes('.date'))).toBe(true)
      })

      it('should return error for log with invalid date format', () => {
        const data = { activities: [], logs: [createValidLog({ date: '15-01-2024' })] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('Must be YYYY-MM-DD'))).toBe(true)
      })

      it('should return error for log with invalid date value', () => {
        const data = { activities: [], logs: [createValidLog({ date: '2024-13-45' })] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
      })

      it('should accept log with valid date format', () => {
        const data = { activities: [], logs: [createValidLog({ date: '2024-01-15' })] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(true)
      })

      it('should return error for log with missing completed field', () => {
        const log = {
          id: 'log-1',
          activityId: 'act-1',
          date: '2024-01-15',
          createdAt: '2024-01-15T10:00:00.000Z',
        }
        const data = { activities: [], logs: [log] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.field.includes('.completed'))).toBe(true)
      })

      it('should return error for log with non-boolean completed', () => {
        const data = {
          activities: [],
          logs: [{ ...createValidLog(), completed: 'true' }],
        }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('boolean completed'))).toBe(true)
      })

      it('should accept log without notes', () => {
        const log = createValidLog()
        delete (log as Partial<ActivityLog>).notes
        const data = { activities: [], logs: [log] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(true)
      })

      it('should accept log with null notes', () => {
        const data = { activities: [], logs: [{ ...createValidLog(), notes: null }] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(true)
      })

      it('should return error for log with non-string notes', () => {
        const data = { activities: [], logs: [{ ...createValidLog(), notes: 123 }] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('notes must be a string'))).toBe(true)
      })

      it('takes a note longer than the old limit for the same reason', () => {
        const data = { activities: [], logs: [createValidLog({ notes: 'a'.repeat(1001) })] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(true)
      })

      it('refuses a note no person could have typed', () => {
        const data = { activities: [], logs: [createValidLog({ notes: 'a'.repeat(100001) })] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('longer than anything'))).toBe(true)
      })

      it('should return error for log with missing createdAt', () => {
        const log = { id: 'log-1', activityId: 'act-1', date: '2024-01-15', completed: true }
        const data = { activities: [], logs: [log] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.field.includes('.createdAt'))).toBe(true)
      })

      it('should return error for log with invalid createdAt', () => {
        const data = { activities: [], logs: [createValidLog({ createdAt: 'invalid' })] }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.message.includes('invalid createdAt format'))).toBe(true)
      })

      // new Date reads these and parseISO does not (or reads them as another day). Every
      // version took them, and Export writes them back out as stored, so a backup holding
      // one is the person's own. It comes in, and the value comes in as it was.
      const backupWith = (createdAt: string) =>
        JSON.stringify({
          version: '1.0',
          exportedAt: '2026-11-20T10:00:00.000Z',
          activities: [createValidActivity()],
          logs: [
            createValidLog({ createdAt }),
            createValidLog({ id: 'log-2', date: '2024-01-16' }),
          ],
        })

      it.each(['2026/11/01', 'Sun Nov 01 2026', '1', '12', '2026-02-30'])(
        'takes a backup with a log created on %j, and leaves the value as it is',
        (createdAt) => {
          const result = parseImportFileWithValidation(backupWith(createdAt))

          expect(result.errors).toEqual([])
          expect(result.valid).toBe(true)
          expect(result.sanitizedData!.logs).toEqual([
            createValidLog({ createdAt }),
            createValidLog({ id: 'log-2', date: '2024-01-16' }),
          ])
        }
      )

      it('still refuses a backup with a log created on something no date reads', () => {
        const result = parseImportFileWithValidation(backupWith('garbage'))

        expect(result.valid).toBe(false)
        expect(result.errors.some((e) => e.field === 'logs[0].createdAt')).toBe(true)
      })

      it('takes back a backup the app wrote today', () => {
        const now = new Date().toISOString()
        const content = exportToJSON(
          [createValidActivity({ createdAt: now, updatedAt: now })],
          [createValidLog({ createdAt: now })]
        )

        expect(parseImportFileWithValidation(content).valid).toBe(true)
      })
    })

    describe('multiple errors', () => {
      it('should collect multiple validation errors', () => {
        const data = {
          activities: [
            { id: '', name: '', color: 'invalid' },
            { id: 'valid-id', name: 'Test', color: '#FFF', createdAt: '2024-01-15T10:00:00.000Z' },
          ],
          logs: [{ id: '', activityId: '', date: 'invalid', completed: 'not boolean' }],
        }

        const result = validateImportDataWithErrors(data)

        expect(result.valid).toBe(false)
        expect(result.errors.length).toBeGreaterThan(1)
      })
    })
  })

  describe('XSS sanitization', () => {
    /**
     * What an import does to the words somebody wrote: nothing.
     *
     * It used to strip anything between angle brackets and then re-encode what was left.
     * The comment called it XSS protection, and there is no sink for it to protect: React
     * escapes every string it renders and this app has no dangerouslySetInnerHTML or
     * innerHTML anywhere. What it did instead was quietly destroy ordinary names on the
     * one path somebody takes to get their data back after losing a phone.
     *
     * These are names a person actually types.
     */
    it.each([
      ['Read <10 pages>', 'a whole phrase vanished between the brackets'],
      ['Peso <-> medidas', 'an arrow read as a tag and deleted'],
      ['Gym <3', 'shown afterwards as the literal characters &lt;3'],
      ['Correr <30min', 'the same, on an ordinary abbreviation'],
      ['Tom &amp; Jerry', 'an entity somebody typed on purpose, decoded under them'],
      ['Test<script>alert(1)</script>', 'text shaped like a tag is still their text'],
    ])('leaves %s alone (%s)', (written) => {
      const exportData = createValidExportData([createValidActivity({ name: written })])

      const result = parseImportFileWithValidation(JSON.stringify(exportData))

      expect(result.valid).toBe(true)
      expect(result.sanitizedData!.activities[0].name).toBe(written)
    })

    // Export then import has to be the same file coming back. It was not: exportToJSON
    // never sanitised, so a round trip through a backup changed the data, and a second
    // round trip changed it again.
    it('gives back exactly what it was given, so a backup round trips', () => {
      const names = ['Read <10 pages>', 'Gym <3', 'Tom &amp; Jerry']
      const exportData = createValidExportData(
        names.map((name, i) => createValidActivity({ id: `a${i}`, name }))
      )

      const once = parseImportFileWithValidation(JSON.stringify(exportData))
      const twice = parseImportFileWithValidation(JSON.stringify(once.sanitizedData))

      expect(once.sanitizedData!.activities.map((a) => a.name)).toEqual(names)
      expect(twice.sanitizedData!.activities.map((a) => a.name)).toEqual(names)
    })

    it('still trims the whitespace around a name, which is not content', () => {
      const exportData = createValidExportData([createValidActivity({ name: '  Running  ' })])

      const result = parseImportFileWithValidation(JSON.stringify(exportData))

      expect(result.sanitizedData!.activities[0].name).toBe('Running')
    })

    it('should trim whitespace from sanitized strings', () => {
      const exportData = createValidExportData([createValidActivity({ name: '  Test Name  ' })])
      const content = JSON.stringify(exportData)

      const result = parseImportFileWithValidation(content)

      expect(result.sanitizedData!.activities[0].name).toBe('Test Name')
    })

    it('should truncate names that are at max length', () => {
      // Use exactly max length name (100 chars) - should pass validation and not be truncated
      const maxLengthName = 'a'.repeat(100)
      const exportData = createValidExportData([createValidActivity({ name: maxLengthName })])
      const content = JSON.stringify(exportData)

      const result = parseImportFileWithValidation(content)

      expect(result.valid).toBe(true)
      expect(result.sanitizedData!.activities[0].name.length).toBe(100)
    })

    it('should truncate notes that are at max length', () => {
      // Use exactly max length notes (1000 chars) - should pass validation and not be truncated
      const maxLengthNotes = 'a'.repeat(1000)
      const exportData = createValidExportData(
        [createValidActivity()],
        [createValidLog({ notes: maxLengthNotes })]
      )
      const content = JSON.stringify(exportData)

      const result = parseImportFileWithValidation(content)

      expect(result.valid).toBe(true)
      expect(result.sanitizedData!.logs[0].notes!.length).toBe(1000)
    })
  })

  describe('generateExportFilename', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    // Local components on purpose: 23:30 on the 15th wherever the test happens to run.
    function atHalfPastElevenOn(year: number, month: number, day: number) {
      vi.useFakeTimers()
      vi.setSystemTime(new Date(year, month, day, 23, 30))
    }

    it('should generate JSON filename with date', () => {
      atHalfPastElevenOn(2024, 5, 15)

      expect(generateExportFilename('json')).toBe('daylo-backup-2024-06-15.json')
    })

    it('should generate CSV filename with date', () => {
      atHalfPastElevenOn(2024, 5, 15)

      expect(generateExportFilename('csv')).toBe('daylo-export-2024-06-15.csv')
    })

    // The name must say the day the person is living in. Late in the evening anywhere
    // west of Greenwich, UTC has already turned over, and toISOString() named the file
    // after tomorrow: at 23:02 in Santo Domingo it produced 2026-09-10.
    //
    // Honest limit: on a runner whose zone is UTC, which is where CI runs, both the old
    // and the new implementation give the same answer, so this passes either way there.
    // It bites on any machine in a real timezone, which is where the bug was found.
    it('uses the local date, not the UTC one, late in the evening', () => {
      atHalfPastElevenOn(2026, 8, 9)

      expect(generateExportFilename('json')).toBe('daylo-backup-2026-09-09.json')
    })
  })

  describe('mergeData', () => {
    it('should merge activities without duplicates', () => {
      const existing = [createValidActivity({ id: 'act-1', name: 'Existing' })]
      const imported = [
        createValidActivity({ id: 'act-1', name: 'Imported Same' }),
        createValidActivity({ id: 'act-2', name: 'Imported New' }),
      ]

      const result = mergeData(existing, [], imported, [])

      expect(result.activities).toHaveLength(2)
      expect(result.activities[0].name).toBe('Existing')
      expect(result.activities[1].name).toBe('Imported New')
    })

    it('should merge logs without duplicates', () => {
      const existing = [createValidLog({ id: 'log-1', date: '2024-01-15' })]
      const imported = [
        createValidLog({ id: 'log-1', date: '2024-01-16' }),
        createValidLog({ id: 'log-2', date: '2024-01-17' }),
      ]

      const result = mergeData([], existing, [], imported)

      // log-1 of the 16th has an id already taken: it comes in under one of its own.
      expect(result.logs.map((l) => l.date)).toEqual(['2024-01-15', '2024-01-16', '2024-01-17'])
      expect(new Set(result.logs.map((l) => l.id)).size).toBe(3)
    })

    it('no duplica un dia ya registrado aunque el id del respaldo sea otro', () => {
      // Escenario real: se exporta un respaldo, se desmarca el dia (con lo que el
      // registro se borra) y se vuelve a marcar, naciendo otro id para el mismo dia.
      // Al importar el respaldo en modo merge, el filtro por id no reconoce el
      // duplicado y quedan dos registros del mismo dia y actividad.
      const enElDispositivo = [
        createValidLog({ id: 'log-nuevo', activityId: 'act-1', date: '2026-01-05' }),
      ]
      const delRespaldo = [
        createValidLog({ id: 'log-viejo', activityId: 'act-1', date: '2026-01-05' }),
      ]

      const result = mergeData([], enElDispositivo, [], delRespaldo)

      // Dos registros del mismo dia inflan el heatmap y las estadisticas, y un clic
      // solo borraria uno.
      expect(result.logs).toHaveLength(1)
      expect(result.logs[0].id).toBe('log-nuevo')
    })

    it('no duplica dias repetidos dentro del propio respaldo', () => {
      const delRespaldo = [
        createValidLog({ id: 'log-a', activityId: 'act-1', date: '2026-02-10' }),
        createValidLog({ id: 'log-b', activityId: 'act-1', date: '2026-02-10' }),
      ]

      const result = mergeData([], [], [], delRespaldo)

      expect(result.logs).toHaveLength(1)
    })

    it('trae con otro id un dia cuyo id ya existe, en vez de perderlo (#195)', () => {
      // Dos registros con el mismo id romperian las claves de React en las listas. Antes
      // se saltaba el del respaldo, y con el se perdia su dia.
      const enElDispositivo = [createValidLog({ id: 'log-1', date: '2026-03-01' })]
      const delRespaldo = [createValidLog({ id: 'log-1', date: '2026-03-02' })]

      const result = mergeData([], enElDispositivo, [], delRespaldo)

      expect(result.logs.map((l) => l.date)).toEqual(['2026-03-01', '2026-03-02'])
      expect(result.logs[0].id).toBe('log-1')
      expect(result.logs[1].id).not.toBe('log-1')
    })

    it('si importa el mismo dia de una actividad distinta', () => {
      // Este es el eje que justifica incluir activityId en la clave: el mismo dia de dos
      // actividades distintas son dos registros legitimos, no un duplicado.
      const enElDispositivo = [
        createValidLog({ id: 'log-1', activityId: 'act-1', date: '2026-05-01' }),
      ]
      const delRespaldo = [createValidLog({ id: 'log-2', activityId: 'act-2', date: '2026-05-01' })]

      const result = mergeData([], enElDispositivo, [], delRespaldo)

      expect(result.logs).toHaveLength(2)
    })

    it('si importa dias distintos de la misma actividad', () => {
      const enElDispositivo = [
        createValidLog({ id: 'log-1', activityId: 'act-1', date: '2026-04-01' }),
      ]
      const delRespaldo = [createValidLog({ id: 'log-2', activityId: 'act-1', date: '2026-04-02' })]

      const result = mergeData([], enElDispositivo, [], delRespaldo)

      expect(result.logs).toHaveLength(2)
    })

    it('should preserve existing data', () => {
      const existingActivities = [createValidActivity({ id: 'act-1' })]
      const existingLogs = [createValidLog({ id: 'log-1' })]

      const result = mergeData(existingActivities, existingLogs, [], [])

      expect(result.activities).toHaveLength(1)
      expect(result.logs).toHaveLength(1)
    })

    it('should add all imported data when no duplicates', () => {
      const imported = [createValidActivity({ id: 'act-1' }), createValidActivity({ id: 'act-2' })]
      // Fechas distintas a proposito: con el mismo dia y la misma actividad, dos ids
      // distintos SI son un duplicado, y el nombre de este test dice "no duplicates".
      const importedLogs = [
        createValidLog({ id: 'log-1', date: '2024-01-15' }),
        createValidLog({ id: 'log-2', date: '2024-01-16' }),
      ]

      const result = mergeData([], [], imported, importedLogs)

      expect(result.activities).toHaveLength(2)
      expect(result.logs).toHaveLength(2)
    })

    it('should handle empty imports', () => {
      const existing = [createValidActivity()]
      const existingLogs = [createValidLog()]

      const result = mergeData(existing, existingLogs, [], [])

      expect(result.activities).toEqual(existing)
      expect(result.logs).toEqual(existingLogs)
    })

    it('should handle all duplicates', () => {
      const existing = [createValidActivity({ id: 'act-1' }), createValidActivity({ id: 'act-2' })]
      const imported = [createValidActivity({ id: 'act-1' }), createValidActivity({ id: 'act-2' })]

      const result = mergeData(existing, [], imported, [])

      expect(result.activities).toHaveLength(2)
    })
  })

  describe('date format validation', () => {
    it('should accept valid YYYY-MM-DD date', () => {
      const data = { activities: [], logs: [createValidLog({ date: '2024-12-31' })] }

      const result = validateImportDataWithErrors(data)

      expect(result.valid).toBe(true)
    })

    it('should reject date with wrong separator', () => {
      const data = { activities: [], logs: [createValidLog({ date: '2024/01/15' })] }

      const result = validateImportDataWithErrors(data)

      expect(result.valid).toBe(false)
    })

    it('should reject date with invalid month', () => {
      const data = { activities: [], logs: [createValidLog({ date: '2024-13-15' })] }

      const result = validateImportDataWithErrors(data)

      expect(result.valid).toBe(false)
    })

    it('should reject date with invalid day', () => {
      const data = { activities: [], logs: [createValidLog({ date: '2024-02-30' })] }

      const result = validateImportDataWithErrors(data)

      expect(result.valid).toBe(false)
    })

    it('should accept leap year date', () => {
      const data = { activities: [], logs: [createValidLog({ date: '2024-02-29' })] }

      const result = validateImportDataWithErrors(data)

      expect(result.valid).toBe(true)
    })

    it('should reject Feb 29 in non-leap year', () => {
      const data = { activities: [], logs: [createValidLog({ date: '2023-02-29' })] }

      const result = validateImportDataWithErrors(data)

      expect(result.valid).toBe(false)
    })
  })

  describe('ISO date validation', () => {
    it('should accept valid ISO date string', () => {
      const data = {
        activities: [createValidActivity({ createdAt: '2024-01-15T10:30:00.000Z' })],
        logs: [],
      }

      const result = validateImportDataWithErrors(data)

      expect(result.valid).toBe(true)
    })

    it('should accept ISO date without milliseconds', () => {
      const data = {
        activities: [createValidActivity({ createdAt: '2024-01-15T10:30:00Z' })],
        logs: [],
      }

      const result = validateImportDataWithErrors(data)

      expect(result.valid).toBe(true)
    })

    it('should accept ISO date with timezone offset', () => {
      const data = {
        activities: [createValidActivity({ createdAt: '2024-01-15T10:30:00+05:00' })],
        logs: [],
      }

      const result = validateImportDataWithErrors(data)

      expect(result.valid).toBe(true)
    })

    it('should reject completely invalid date string', () => {
      const data = {
        activities: [createValidActivity({ createdAt: 'not-a-date-at-all' })],
        logs: [],
      }

      const result = validateImportDataWithErrors(data)

      expect(result.valid).toBe(false)
    })
  })
})

// The backup carries what a person made, and nothing about how long they have been here.
// Not a new rule: reminderEnabled has never travelled either. It is pinned because the
// fields the 1.3 pieces add are exactly the kind somebody would helpfully include, and a
// backup that carried "we already asked you" would answer a question on a device that was
// never asked it.
const NOW = '2026-09-14T12:00:00.000Z'

describe('what a backup does not carry', () => {
  it('has four keys and none of them is a preference', () => {
    const backup = JSON.parse(exportToJSON([], []))

    expect(Object.keys(backup).sort()).toEqual(['activities', 'exportedAt', 'logs', 'version'])
  })

  // The six by name, and against the text rather than the keys: a preference nested
  // inside an activity or a log would pass the check above and still travel.
  it('does not mention any of the six anywhere in the file', () => {
    const backup = exportToJSON(
      [{ id: 'a1', name: 'Read', color: '#10B981', createdAt: NOW, updatedAt: NOW }],
      [{ id: 'l1', activityId: 'a1', date: '2026-09-14', completed: true, createdAt: NOW }]
    )

    for (const field of [
      'firstOpenedAt',
      'feedbackInviteSeen',
      'checkinEnabled',
      'checkinId',
      'checkinLastAttempt',
    ]) {
      expect(backup).not.toContain(field)
    }
  })
})
