import type { ValidationError } from './dataExport'

/**
 * What somebody is told when a file cannot be imported (#219).
 *
 * The validation speaks in field names and indexes ("Activity at index 3 must have a valid
 * string ID."), which says nothing to the person whose backup it is. The message says what
 * happened in their words and, where there is one, what to look for instead; the technical
 * words go under Details, folded, for whoever wants them or has to send them to us.
 */
export interface ImportProblem {
  message: string
  details: string[]
}

/** The largest file Daylo reads, and more than any backup it makes. */
export const LARGEST_IMPORT = 10 * 1024 * 1024

const LOOK_FOR = 'Look for the file called daylo-backup, ending in .json.'
const NOT_A_BACKUP = `That is not a Daylo backup. ${LOOK_FOR}`
const UNREADABLE =
  'Daylo could not read this file. It may be damaged, or it may not be a Daylo backup.'

/** Refused by its name or its size, before it is read; null when it may be a backup. */
export function importProblemBefore(name: string, size: number): ImportProblem | null {
  const lower = name.toLowerCase()
  if (lower.endsWith('.csv')) {
    return { message: `A CSV export cannot be imported. ${LOOK_FOR}`, details: [] }
  }
  if (!lower.endsWith('.json')) return { message: NOT_A_BACKUP, details: [] }
  if (size > LARGEST_IMPORT) {
    return { message: 'This file is larger than any backup Daylo makes (10 MB).', details: [] }
  }
  return null
}

/** Refused once read, from what the validation found. */
export function importProblemOf(errors: ValidationError[]): ImportProblem {
  const details = errors.map((e) => e.message)
  const kinds = new Set(errors.map((e) => e.kind))
  if (kinds.has('not-a-backup')) return { message: NOT_A_BACKUP, details: [] }
  if (kinds.has('too-many')) {
    return { message: 'This file holds more than any backup Daylo makes.', details: [] }
  }
  return { message: UNREADABLE, details }
}
