import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readArrows } from '@duck/reader'
import { digest, directory, files, tuning } from '../../scripts/seal_marks.ts'
import { owner, prompts, record, validateRow, type Row } from './format.ts'

/** The marking file keeps "Stay here" as the start point alone. The reader groups people who stay on purpose, so say it again. */
export const asDrawn = (answers: Row['answers']) => answers.map((a) => (a.path.length === 1 ? { ...a, hold: true as const } : a))

export function compareMarks(raw: string, small: boolean, before: Record<string, Partial<Row['mark']>> = {}) {
  const group = JSON.parse(raw)
  const ids = prompts.map((_, i) => i).filter((i) => tuning.has(i) === small)
  if (group.madeUp !== true || group.version !== 1 || group.rows.length !== ids.length) {
    throw new Error('Invalid marked drawing group')
  }
  const agreed = ids.filter((id, i) => {
    const row: Row = group.rows[i]
    validateRow(row, id, true)
    const { spot, entryAt } = record(id)
    const result = readArrows(asDrawn(row.answers), spot, [], entryAt)
    const m = { ...row.mark, ...before[id] }
    return (
      result.owner === owner(m.seats!) &&
      String(result.seats) === String(m.seats) &&
      String(result.usedAbility) === String(m.usedAbility) &&
      result.groups.length === m.plans &&
      result.sure === !m.unsure
    )
  }).length
  return { agreed, total: ids.length }
}

// The aim set for the sealed comparison in docs/METHOD.md.
const target = 26

export function markedReaderResult() {
  const raw = readFileSync(join(directory, files[1]))
  const stamp = JSON.parse(readFileSync(join(directory, files[2]), 'utf8'))
  if (digest(raw) !== stamp.sha256) throw new Error('Marked drawings do not match their seal')
  const { agreed, total } = compareMarks(raw.toString('utf8'), false)
  const outcome = agreed < target ? 'missed it' : 'met it'
  return `The reader agreed with ${agreed} out of ${total} made-up drawings marked by an AI agent on Dec 26, 2026. We aimed for ${target} and ${outcome}.`
}
