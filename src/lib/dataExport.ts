import type { Activity, ActivityLog } from '../types'
import { LONGEST_NAME } from './limits'
import { isPlainObject, isTimestamp, isValidDateFormat } from './recordShape'
import { generateId } from './dates'

export interface ExportData {
  activities: Activity[]
  logs: ActivityLog[]
  exportedAt: string
  version: string
}

// Validation constants
const VALIDATION_LIMITS = {
  MAX_ACTIVITIES: 10_000,
  MAX_LOGS: 100_000,
  /** What the forms let somebody type. Enforced there, where it can be seen happening. */
  MAX_NAME_LENGTH: LONGEST_NAME,
  /**
   * What an import will take. Far above the form's limit on purpose: Daylo shipped for
   * years with no limit on either form, so longer names exist in real files that Daylo
   * itself wrote, and a backup of your own has to open. This one only catches the absurd.
   */
  LONGEST_NAME_ACCEPTED: 10000,
  LONGEST_NOTES_ACCEPTED: 100000,
  MAX_COLOR_LENGTH: 20,
  MAX_ID_LENGTH: 100,
  MAX_NOTES_LENGTH: 1000,
} as const

// Validation error types
export interface ValidationError {
  field: string
  message: string
  index?: number
  /**
   * What is wrong with the file as a whole, when it is that and not one record: what
   * somebody is told depends on it (src/lib/importProblem.ts). None means a record.
   */
  kind?: 'unreadable' | 'not-a-backup' | 'too-many'
}

export interface ValidationResult {
  valid: boolean
  errors: ValidationError[]
  sanitizedData?: {
    activities: Activity[]
    logs: ActivityLog[]
  }
}

/**
 * Export activities and logs to JSON format
 */
export function exportToJSON(activities: Activity[], logs: ActivityLog[]): string {
  const exportData: ExportData = {
    activities,
    logs,
    exportedAt: new Date().toISOString(),
    version: '1.0',
  }
  return JSON.stringify(exportData, null, 2)
}

/**
 * Export activities and logs to CSV format
 * Creates a combined CSV with sections for activities and logs
 */
export function exportToCSV(activities: Activity[], logs: ActivityLog[]): string {
  const lines: string[] = []

  // Activities section
  lines.push('# Activities')
  lines.push('id,name,color,createdAt,updatedAt')
  activities.forEach((activity) => {
    lines.push(
      `${escapeCSV(activity.id)},${escapeCSV(activity.name)},${escapeCSV(activity.color)},${escapeCSV(activity.createdAt)},${escapeCSV(activity.updatedAt)}`
    )
  })

  lines.push('')

  // Logs section
  lines.push('# Logs')
  lines.push('id,activityId,date,completed,notes,createdAt')
  logs.forEach((log) => {
    lines.push(
      `${escapeCSV(log.id)},${escapeCSV(log.activityId)},${escapeCSV(log.date)},${log.completed},${escapeCSV(log.notes || '')},${escapeCSV(log.createdAt)}`
    )
  })

  return lines.join('\n')
}

/**
 * Escape CSV field values
 */
function escapeCSV(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

/**
 * Trigger file download in the browser
 */
export function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * Parse imported JSON file content
 * @returns Object with activities and logs if valid, null otherwise
 * @deprecated Use parseImportFileWithValidation for detailed error messages
 */
export function parseImportFile(
  content: string
): { activities: Activity[]; logs: ActivityLog[] } | null {
  const result = parseImportFileWithValidation(content)
  if (!result.valid || !result.sanitizedData) {
    return null
  }
  return result.sanitizedData
}

/**
 * What a file holds where activities and logs are looked for.
 *
 * A backup has them at its top. The copy the rescue screen saves (src/lib/rescueCopy.ts,
 * from CouldNotOpen and ErrorBoundary) is what was on the disk as it was, the store's own
 * `{ state: {...}, version }`, with them inside `state`; that screen says the copy can be
 * imported later if it can be repaired. So a file with neither at its top and an object
 * in `state` is read from there. Nothing is repaired: what is inside is checked like any
 * other file.
 */
function storedCopyContents(data: unknown): unknown {
  if (!isPlainObject(data) || 'activities' in data || 'logs' in data) return data
  return isPlainObject(data.state) ? data.state : data
}

/**
 * Parse and validate imported JSON file content with detailed error messages
 */
export function parseImportFileWithValidation(content: string): ValidationResult {
  // Try to parse JSON
  let data: unknown
  try {
    data = JSON.parse(content)
  } catch {
    return {
      valid: false,
      errors: [
        {
          field: 'file',
          message: 'Invalid JSON format. The file could not be parsed.',
          kind: 'unreadable',
        },
      ],
    }
  }

  // Validate structure
  const structureResult = validateImportDataWithErrors(storedCopyContents(data))
  if (!structureResult.valid) {
    return structureResult
  }

  // Sanitize and return data
  const exportData = storedCopyContents(data) as ExportData
  const sanitizedActivities = exportData.activities.map(sanitizeActivity)
  const sanitizedLogs = exportData.logs.map(sanitizeActivityLog)

  return {
    valid: true,
    errors: [],
    sanitizedData: {
      activities: sanitizedActivities,
      logs: sanitizedLogs,
    },
  }
}

/**
 * Validate the structure of imported data
 * @deprecated Use validateImportDataWithErrors for detailed error messages
 */
export function validateImportData(data: unknown): data is ExportData {
  const result = validateImportDataWithErrors(data)
  return result.valid
}

/**
 * Validate the structure of imported data with detailed error messages
 */
export function validateImportDataWithErrors(data: unknown): ValidationResult {
  const errors: ValidationError[] = []

  if (!data || typeof data !== 'object') {
    return {
      valid: false,
      errors: [
        { field: 'data', message: 'Import data must be a valid object.', kind: 'not-a-backup' },
      ],
    }
  }

  const obj = data as Record<string, unknown>

  // Check activities array exists
  if (!Array.isArray(obj.activities)) {
    errors.push({
      field: 'activities',
      message: 'Missing or invalid "activities" array.',
      kind: 'not-a-backup',
    })
  } else {
    // Check activities count limit
    if (obj.activities.length > VALIDATION_LIMITS.MAX_ACTIVITIES) {
      errors.push({
        field: 'activities',
        kind: 'too-many',
        message: `Too many activities. Maximum allowed is ${VALIDATION_LIMITS.MAX_ACTIVITIES}, but found ${obj.activities.length}.`,
      })
    } else {
      // Validate each activity
      for (let i = 0; i < obj.activities.length; i++) {
        const activityErrors = validateActivity(obj.activities[i], i)
        errors.push(...activityErrors)
      }
    }
  }

  // Check logs array exists
  if (!Array.isArray(obj.logs)) {
    errors.push({
      field: 'logs',
      message: 'Missing or invalid "logs" array.',
      kind: 'not-a-backup',
    })
  } else {
    // Check logs count limit
    if (obj.logs.length > VALIDATION_LIMITS.MAX_LOGS) {
      errors.push({
        field: 'logs',
        kind: 'too-many',
        message: `Too many log entries. Maximum allowed is ${VALIDATION_LIMITS.MAX_LOGS}, but found ${obj.logs.length}.`,
      })
    } else {
      // Validate each log
      for (let i = 0; i < obj.logs.length; i++) {
        const logErrors = validateActivityLog(obj.logs[i], i)
        errors.push(...logErrors)
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

/**
 * Validate activity with detailed error messages
 */
function validateActivity(obj: unknown, index: number): ValidationError[] {
  const errors: ValidationError[] = []
  const prefix = `activities[${index}]`

  if (!obj || typeof obj !== 'object') {
    errors.push({
      field: prefix,
      message: `Activity at index ${index} must be a valid object.`,
      index,
    })
    return errors
  }

  const activity = obj as Record<string, unknown>

  // Validate ID
  if (typeof activity.id !== 'string') {
    errors.push({
      field: `${prefix}.id`,
      message: `Activity at index ${index} must have a valid string ID.`,
      index,
    })
  } else {
    const idErrors = validateId(activity.id, `${prefix}.id`, index)
    errors.push(...idErrors)
  }

  // Validate name
  if (typeof activity.name !== 'string') {
    errors.push({
      field: `${prefix}.name`,
      message: `Activity at index ${index} must have a valid string name.`,
      index,
    })
  } else {
    if (activity.name.length === 0) {
      errors.push({
        field: `${prefix}.name`,
        message: `Activity at index ${index} name cannot be empty.`,
        index,
      })
    }
    // Deliberately no maximum here, and the reason is that Daylo never had one either.
    // The forms have never limited what you can type, so a name of any length can be in a
    // file Daylo itself wrote. Refusing it threw out the WHOLE import, in both modes, so a
    // person who had once named an activity with a sentence could not restore their own
    // backup at all. The limit is enforced where it belongs now, in the two places a name
    // is typed, which stops new ones without disowning the old.
    //
    // What is still refused is the absurd, below: a single name of more than ten thousand
    // characters did not come from anybody's thumbs and is the shape of a malformed or
    // hostile file.
    if (activity.name.length > VALIDATION_LIMITS.LONGEST_NAME_ACCEPTED) {
      errors.push({
        field: `${prefix}.name`,
        message: `Activity at index ${index} has a name of ${activity.name.length} characters, which is longer than anything Daylo could have written.`,
        index,
      })
    }
  }

  // Validate color
  if (typeof activity.color !== 'string') {
    errors.push({
      field: `${prefix}.color`,
      message: `Activity at index ${index} must have a valid string color.`,
      index,
    })
  } else {
    if (!isValidHexColor(activity.color)) {
      errors.push({
        field: `${prefix}.color`,
        message: `Activity at index ${index} has invalid color format. Must be a hex color (#RGB or #RRGGBB).`,
        index,
      })
    }
    if (activity.color.length > VALIDATION_LIMITS.MAX_COLOR_LENGTH) {
      errors.push({
        field: `${prefix}.color`,
        message: `Activity at index ${index} color exceeds maximum length of ${VALIDATION_LIMITS.MAX_COLOR_LENGTH} characters.`,
        index,
      })
    }
  }

  // Validate createdAt
  if (typeof activity.createdAt !== 'string') {
    errors.push({
      field: `${prefix}.createdAt`,
      message: `Activity at index ${index} must have a valid createdAt timestamp.`,
      index,
    })
  } else if (!isTimestamp(activity.createdAt)) {
    errors.push({
      field: `${prefix}.createdAt`,
      message: `Activity at index ${index} has invalid createdAt format. Must be a valid ISO date string.`,
      index,
    })
  }

  // Validate updatedAt (optional but if present must be valid)
  if (activity.updatedAt !== undefined) {
    if (typeof activity.updatedAt !== 'string') {
      errors.push({
        field: `${prefix}.updatedAt`,
        message: `Activity at index ${index} updatedAt must be a valid string if provided.`,
        index,
      })
    } else if (!isTimestamp(activity.updatedAt)) {
      errors.push({
        field: `${prefix}.updatedAt`,
        message: `Activity at index ${index} has invalid updatedAt format. Must be a valid ISO date string.`,
        index,
      })
    }
  }

  return errors
}

/**
 * Validate activity log with detailed error messages
 */
function validateActivityLog(obj: unknown, index: number): ValidationError[] {
  const errors: ValidationError[] = []
  const prefix = `logs[${index}]`

  if (!obj || typeof obj !== 'object') {
    errors.push({ field: prefix, message: `Log at index ${index} must be a valid object.`, index })
    return errors
  }

  const log = obj as Record<string, unknown>

  // Validate ID
  if (typeof log.id !== 'string') {
    errors.push({
      field: `${prefix}.id`,
      message: `Log at index ${index} must have a valid string ID.`,
      index,
    })
  } else {
    const idErrors = validateId(log.id, `${prefix}.id`, index)
    errors.push(...idErrors)
  }

  // Validate activityId
  if (typeof log.activityId !== 'string') {
    errors.push({
      field: `${prefix}.activityId`,
      message: `Log at index ${index} must have a valid string activityId.`,
      index,
    })
  } else {
    const activityIdErrors = validateId(log.activityId, `${prefix}.activityId`, index)
    errors.push(...activityIdErrors)
  }

  // Validate date (YYYY-MM-DD format)
  if (typeof log.date !== 'string') {
    errors.push({
      field: `${prefix}.date`,
      message: `Log at index ${index} must have a valid string date.`,
      index,
    })
  } else if (!isValidDateFormat(log.date)) {
    errors.push({
      field: `${prefix}.date`,
      message: `Log at index ${index} has invalid date format. Must be YYYY-MM-DD.`,
      index,
    })
  }

  // Validate completed
  if (typeof log.completed !== 'boolean') {
    errors.push({
      field: `${prefix}.completed`,
      message: `Log at index ${index} must have a boolean completed field.`,
      index,
    })
  }

  // Validate notes (optional)
  if (log.notes !== undefined && log.notes !== null) {
    if (typeof log.notes !== 'string') {
      errors.push({
        field: `${prefix}.notes`,
        message: `Log at index ${index} notes must be a string if provided.`,
        index,
      })
    } else if (log.notes.length > VALIDATION_LIMITS.LONGEST_NOTES_ACCEPTED) {
      // Same reasoning as the name above: what Daylo wrote, Daylo takes back.
      errors.push({
        field: `${prefix}.notes`,
        message: `Log at index ${index} has a note of ${log.notes.length} characters, which is longer than anything Daylo could have written.`,
        index,
      })
    }
  }

  // Validate createdAt
  if (typeof log.createdAt !== 'string') {
    errors.push({
      field: `${prefix}.createdAt`,
      message: `Log at index ${index} must have a valid createdAt timestamp.`,
      index,
    })
  } else if (!isTimestamp(log.createdAt)) {
    errors.push({
      field: `${prefix}.createdAt`,
      message: `Log at index ${index} has invalid createdAt format. Must be a valid ISO date string.`,
      index,
    })
  }

  return errors
}

/**
 * Validate ID format - must be non-empty string, reasonable length, no HTML
 */
function validateId(id: string, field: string, index?: number): ValidationError[] {
  const errors: ValidationError[] = []

  if (id.length === 0) {
    errors.push({ field, message: `ID cannot be empty.`, index })
  }

  if (id.length > VALIDATION_LIMITS.MAX_ID_LENGTH) {
    errors.push({
      field,
      message: `ID exceeds maximum length of ${VALIDATION_LIMITS.MAX_ID_LENGTH} characters.`,
      index,
    })
  }

  // Check for potentially malicious characters (HTML/script tags)
  if (containsHTML(id)) {
    errors.push({
      field,
      message: `ID contains invalid characters (HTML tags are not allowed).`,
      index,
    })
  }

  // IDs should only contain alphanumeric characters, hyphens, underscores
  const validIdPattern = /^[a-zA-Z0-9_-]+$/
  if (!validIdPattern.test(id)) {
    errors.push({
      field,
      message: `ID contains invalid characters. Only alphanumeric characters, hyphens, and underscores are allowed.`,
      index,
    })
  }

  return errors
}

/**
 * Validate hex color format (#RGB or #RRGGBB)
 */
function isValidHexColor(color: string): boolean {
  const hexColorPattern = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/
  return hexColorPattern.test(color)
}

/**
 * Check if string contains HTML tags
 */
function containsHTML(str: string): boolean {
  const htmlPattern = /<[^>]*>/
  return htmlPattern.test(str)
}

/**
 * The words somebody wrote, given back unchanged except for the space around them.
 *
 * This used to strip everything between angle brackets and then re-encode what was left,
 * under a comment saying it prevented XSS. There is no sink for it to have protected:
 * React escapes every string it renders, and this app has no dangerouslySetInnerHTML and
 * no innerHTML anywhere. What it did have was teeth. Measured against names people type:
 *
 *   Read <10 pages>  became  Read
 *   Peso <-> medidas became  Peso  medidas
 *   Gym <3           was shown as  Gym &lt;3
 *   Tom &amp; Jerry  became  Tom & Jerry
 *
 * And it only bit on the way back in. Nothing sanitises on the way out and nothing
 * sanitises a name typed into the app, so the single path that changed somebody's data was
 * the one they take after losing a phone. A backup that comes back different is not a
 * backup.
 *
 * Trimming stays: the space around a name is not content, and it is what the form does
 * when the name is typed in the first place.
 */
function tidy(str: string): string {
  return str.trim()
}

/**
 * Sanitize activity data
 */
function sanitizeActivity(activity: Activity): Activity {
  return {
    ...activity,
    id: activity.id.trim(),
    name: tidy(activity.name),
    color: activity.color.trim().slice(0, VALIDATION_LIMITS.MAX_COLOR_LENGTH),
    createdAt: activity.createdAt,
    updatedAt: activity.updatedAt,
  }
}

/**
 * Sanitize activity log data
 */
function sanitizeActivityLog(log: ActivityLog): ActivityLog {
  return {
    ...log,
    id: log.id.trim(),
    activityId: log.activityId.trim(),
    date: log.date.trim(),
    completed: log.completed,
    notes: log.notes ? tidy(log.notes) : undefined,
    createdAt: log.createdAt,
  }
}

/**
 * Generate export filename with current date.
 *
 * Only JSON can be imported back, so only JSON is called a backup. Naming a CSV
 * "backup" would invite someone to keep one as their only copy and find out later.
 */
export function generateExportFilename(format: 'json' | 'csv'): string {
  // The date the person is living in, not the one in UTC. toISOString() was naming
  // backups after tomorrow every evening west of Greenwich: at 23:02 in Santo Domingo it
  // produced 2026-09-10, and the file the user saved tonight looked like it came from a
  // day that had not happened yet.
  const now = new Date()
  const date = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')
  const kind = format === 'json' ? 'backup' : 'export'
  return `daylo-${kind}-${date}.${format}`
}

/** Identidad de negocio de un registro: una actividad en un dia concreto. */
function logKey(log: ActivityLog): string {
  return `${log.activityId}|${log.date}`
}

/** Whether `part` is in `whole` as one or more whole blocks between blank lines. */
function holdsBlock(whole: string, part: string): boolean {
  return (
    whole === part ||
    whole.startsWith(`${part}\n\n`) ||
    whole.endsWith(`\n\n${part}`) ||
    whole.includes(`\n\n${part}\n\n`)
  )
}

/**
 * Two notes of one day, as one. Neither is lost, and neither is added twice: a note already
 * in the other as a whole block is not added again, so importing the same file a second
 * time leaves every note as the first time did. Only as a whole block: "run" is not in
 * "long run".
 */
function bothNotes(here: string | undefined, there: string | undefined): string | undefined {
  if (!there) return here
  if (!here) return there
  if (holdsBlock(here, there)) return here
  if (holdsBlock(there, here)) return there
  return `${here}\n\n${there}`
}

/** A name as two people would read it the same: no space around it, no capitals. */
function sameName(name: string): string {
  return name.trim().toLocaleLowerCase()
}

/**
 * Merge imported data with existing data, skipping duplicates.
 *
 * Activities are matched by id, and then by name (#195). Somebody who reinstalls makes
 * "Read" again before finding Import, and the backup's "Read" has another id: matched by
 * id alone it came in as a second "Read", the history in one and the new days in the
 * other, and deleting either lost its days. So an imported activity whose id is not here
 * but whose name is (no space around it, no capitals) is not added: its days go to the one
 * here. Only when exactly one activity here and one in the file have that name. Daylo lets
 * two activities share a name, and with two on either side which one the days belong to
 * cannot be told, so those come in as they always did. Nor with an activity here whose id
 * is in the file too: that is the file's own, perhaps renamed. Joined, the activity keeps
 * its name, color, id and place here, and the older of the two dates it was made.
 *
 * Before the name, an imported activity is looked for by its entries: one whose entries are
 * here already (the same id on the same day), all under one activity, is that one. That is
 * what an activity joined by name once looks like, and it is how it is found again after
 * either side renames it, without keeping anything new on the disk. The name never joins
 * anything to an activity here that the entries gave to another of the file.
 *
 * Los registros se descartan por actividad y dia, porque el id de un dia marcado NO es
 * estable: al desmarcar, el registro se borra, y volver a marcar crea otro id para el
 * mismo dia. Sin esta comprobacion, importar un respaldo hecho antes de ese ciclo mete un
 * segundo registro del mismo dia: el heatmap pinta un nivel que no corresponde, las
 * estadisticas cuentan el dia dos veces y un clic solo borra uno de los dos. La
 * comprobacion tambien acumula lo ya aceptado, para que un respaldo que traiga el mismo dia
 * repetido no lo duplique contra si mismo.
 *
 * A day on both sides stays the one here, done or not done as it is here: a day unticked
 * on purpose and kept for its note is not ticked again by an older backup. The file's note
 * is added to it (bothNotes), unless that would make a note longer than an import takes,
 * which would make the next backup one that cannot be imported: then the one here stays
 * and it is counted. The same day twice in the file, and not here, is done if either is.
 * A day whose id is already taken by another day comes in under a new id: two entries with
 * one id would break the lists' keys, and dropping it dropped the day.
 */
export function mergeData(
  existingActivities: Activity[],
  existingLogs: ActivityLog[],
  importedActivities: Activity[],
  importedLogs: ActivityLog[]
): {
  activities: Activity[]
  logs: ActivityLog[]
  /**
   * Imported activities whose entries went to the one of the same name here. Not those
   * found by their entries already here: they were joined before, and nothing about them
   * is new.
   */
  joinedByName: number
  /** Activities from the file that were not here, by id or by name, and come in. */
  activitiesAdded: number
  /** Entries from the file whose day was not here, and come in. */
  entriesAdded: number
  /** Entries already here that took a note from the file. */
  notesAdded: number
  /** Notes from the file left out because the note would have grown past the limit. */
  notesTooLong: number
} {
  const existingActivityIds = new Set(existingActivities.map((a) => a.id))

  // How many have each name, on each side.
  const tally = (list: Activity[]) => {
    const counts = new Map<string, number>()
    for (const a of list) counts.set(sameName(a.name), (counts.get(sameName(a.name)) ?? 0) + 1)
    return counts
  }
  const hereByName = tally(existingActivities)
  const thereByName = tally(importedActivities)

  // An activity here whose id is in the file is that one of the file, whatever either is
  // called now: renamed, its name may be another habit's of the file, which must not join it.
  const importedIds = new Set(importedActivities.map((a) => a.id))

  // Where the file's entries already are here: for each activity of the file, the
  // activities here holding one of its entries, the same id on the same day. A join by
  // name keeps no record of the file's activity id, but its entries come in under their
  // own ids, and those stay on both sides. So an activity joined once and renamed
  // afterwards, here or in the file, is still found by them, and its history is not
  // added a second time as a new activity. Ids are made from the time and a random part,
  // so two entries made apart do not share one; the day has to match as well all the same.
  const hereEntry = new Map(existingLogs.map((l) => [`${l.id}|${l.date}`, l.activityId]))
  const holders = new Map<string, Set<string>>()
  for (const log of importedLogs) {
    const holder = hereEntry.get(`${log.id}|${log.date}`)
    if (holder === undefined) continue
    const found = holders.get(log.activityId) ?? new Set<string>()
    found.add(holder)
    holders.set(log.activityId, found)
  }

  // An imported activity's id, to the id its days go to here.
  const moved = new Map<string, string>()
  let joinedByName = 0
  // The id of an activity here, to the earliest it was made on either side.
  const madeOn = new Map<string, string>()
  const join = (imported: Activity, here: Activity) => {
    moved.set(imported.id, here.id)
    // Made again after a reinstall, it was "made" today. The year counts each day's
    // habits by when they were made, so the older date stays, or a past day with one of
    // three done would show as all of them. Compared as instants: an offset in the text
    // makes a later string an earlier moment.
    const earliest = madeOn.get(here.id) ?? here.createdAt
    if (Date.parse(imported.createdAt) < Date.parse(earliest)) {
      madeOn.set(here.id, imported.createdAt)
    }
  }
  // Two passes, so that two habits of the file never end up in one here. First the entries:
  // they say which activity it is, whatever either is called now. Only when they are all
  // under one activity here, and not one the file holds under its own id as well (then the
  // entries are that one's, and this is another habit). Two of the file found this way
  // under the same one here both go to it: their entries are already together there, and
  // either one coming in again would be a copy of what is here.
  const unsettled = importedActivities.filter((imported) => !existingActivityIds.has(imported.id))
  // The activities here that an activity of the file has been found in by its entries.
  const takenByEntries = new Set<string>()
  for (const imported of unsettled) {
    const found = holders.get(imported.id)
    const holder = found?.size === 1 ? existingActivities.find((a) => found.has(a.id)) : undefined
    if (holder && !importedIds.has(holder.id)) {
      join(imported, holder)
      takenByEntries.add(holder.id)
    }
  }
  // Then the name, for what the entries left, and never into an activity here that the
  // entries gave to another of the file. That one is the file's renamed habit, and a new
  // habit of the file with its old name is another one: joined, the two would be mixed in
  // one, which cannot be undone and is worse than a copy too many. It comes in instead.
  const newActivities: Activity[] = []
  for (const imported of unsettled) {
    if (moved.has(imported.id)) continue
    const name = sameName(imported.name)
    const here =
      hereByName.get(name) === 1 && thereByName.get(name) === 1
        ? existingActivities.find((a) => sameName(a.name) === name)
        : undefined
    if (here && !importedIds.has(here.id) && !takenByEntries.has(here.id)) {
      join(imported, here)
      joinedByName += 1
    } else newActivities.push(imported)
  }
  const keptActivities = existingActivities.map((a) =>
    madeOn.has(a.id) ? { ...a, createdAt: madeOn.get(a.id)! } : a
  )

  const logs = [...existingLogs]
  let notesAdded = 0
  let notesTooLong = 0
  const seenIds = new Set(existingLogs.map((l) => l.id))
  const atKey = new Map(existingLogs.map((l, at) => [logKey(l), at]))

  for (const original of importedLogs) {
    const log = { ...original, activityId: moved.get(original.activityId) ?? original.activityId }
    const at = atKey.get(logKey(log))
    if (at !== undefined) {
      const here = logs[at]
      const wasHere = at < existingLogs.length
      let notes = bothNotes(here.notes, log.notes)
      if (notes !== undefined && notes.length > VALIDATION_LIMITS.LONGEST_NOTES_ACCEPTED) {
        notes = here.notes
        notesTooLong += 1
      }
      const completed = wasHere ? here.completed : here.completed || log.completed
      if (notes !== here.notes || completed !== here.completed) {
        logs[at] = { ...here, completed, ...(notes === undefined ? {} : { notes }) }
        if (wasHere && notes !== here.notes) notesAdded += 1
      }
      continue
    }
    if (seenIds.has(log.id)) log.id = generateId()
    seenIds.add(log.id)
    atKey.set(logKey(log), logs.length)
    logs.push(log)
  }

  return {
    activities: [...keptActivities, ...newActivities],
    logs,
    joinedByName,
    activitiesAdded: newActivities.length,
    entriesAdded: logs.length - existingLogs.length,
    notesAdded,
    notesTooLong,
  }
}
