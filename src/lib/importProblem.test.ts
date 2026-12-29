import { describe, it, expect } from 'vitest'
import { importProblemBefore, importProblemOf } from './importProblem'
import { parseImportFileWithValidation } from './dataExport'

const MB = 1024 * 1024
const LOOK = 'Look for the file called daylo-backup, ending in .json.'

// What somebody is told when a file cannot be imported, in words and not in field names
// (#219). The technical words are kept for Details, folded.
describe('a file refused before it is read', () => {
  it('is a CSV export, said as such', () => {
    expect(importProblemBefore('daylo-backup-2026-12-28.csv', 2000)).toEqual({
      message: `A CSV export cannot be imported. ${LOOK}`,
      details: [],
    })
  })

  it('is any other kind of file', () => {
    expect(importProblemBefore('photo.png', 2000)?.message).toBe(
      `That is not a Daylo backup. ${LOOK}`
    )
  })

  it('is larger than any backup Daylo makes', () => {
    expect(importProblemBefore('daylo-backup.json', 10 * MB + 1)?.message).toBe(
      'This file is larger than any backup Daylo makes (10 MB).'
    )
  })

  it('is nothing when the name and the size are a backup', () => {
    expect(importProblemBefore('daylo-backup.json', 10 * MB)).toBeNull()
    expect(importProblemBefore('DAYLO-BACKUP.JSON', 2000)).toBeNull()
  })
})

describe('a file refused once read', () => {
  const problem = (content: string) =>
    importProblemOf(parseImportFileWithValidation(content).errors)

  it('is not JSON: it may be damaged, with the technical words in Details', () => {
    const p = problem('{"activities": [')
    expect(p.message).toBe(
      'Daylo could not read this file. It may be damaged, or it may not be a Daylo backup.'
    )
    expect(p.details.length).toBeGreaterThan(0)
  })

  it('is JSON that is not a backup', () => {
    expect(problem('{"name": "something else"}').message).toBe(
      `That is not a Daylo backup. ${LOOK}`
    )
    expect(problem('[1, 2, 3]').message).toBe(`That is not a Daylo backup. ${LOOK}`)
  })

  it('holds more than any backup Daylo makes', () => {
    const many = JSON.stringify({ activities: [], logs: new Array(100_001).fill({}) })
    expect(problem(many).message).toBe('This file holds more than any backup Daylo makes.')
  })

  it('has a record Daylo cannot read, with what is wrong in Details', () => {
    const p = problem(JSON.stringify({ activities: [{ id: 'a' }], logs: [] }))
    expect(p.message).toBe(
      'Daylo could not read this file. It may be damaged, or it may not be a Daylo backup.'
    )
    expect(p.details.join('\n')).toMatch(/index 0/)
  })

  it('never says Activity Tracker', () => {
    const all = [
      problem('nope'),
      problem('{}'),
      problem(JSON.stringify({ activities: [{}], logs: [] })),
      importProblemOf([]),
    ]
    for (const p of all)
      expect(`${p.message} ${p.details.join(' ')}`).not.toMatch(/Activity Tracker/)
  })
})
