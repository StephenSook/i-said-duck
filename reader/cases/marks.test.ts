import { existsSync, mkdtempSync, readFileSync, rmSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { readArrows } from '@duck/reader'
import { digest, directory, files, seal, tuning } from '../../scripts/seal_marks.ts'
import { fresh, owner, parse, prompts, record, validateRow, type Row } from './format.ts'

function verify(dir: string) {
  const stamp = JSON.parse(readFileSync(join(dir, files[2]), 'utf8'))
  expect(new Date(stamp.sealedAt).toISOString().slice(0, 10)).toBe(stamp.sealedAt)
  expect(digest(readFileSync(join(dir, files[1])))).toBe(stamp.sha256)
}
const first: Record<string, Partial<Row['mark']>> = JSON.parse(readFileSync(join(directory, 'first-answers.json'), 'utf8')).first
function compare(dir: string, small: boolean, before: typeof first = {}) {
  const group = JSON.parse(readFileSync(join(dir, files[small ? 0 : 1]), 'utf8'))
  const ids = prompts.map((_, i) => i).filter((i) => tuning.has(i) === small)
  expect(group.madeUp).toBe(true)
  expect(group.version).toBe(1)
  expect(group.rows).toHaveLength(ids.length)
  return ids.filter((id, i) => {
    const row: Row = group.rows[i]
    validateRow(row, id, true)
    const { spot, entryAt } = record(id)
    const result = readArrows(row.answers, spot, [], entryAt)
    const m = { ...row.mark, ...before[id] }
    return (
      result.owner === owner(m.seats!) &&
      String(result.seats) === String(m.seats) &&
      String(result.usedAbility) === String(m.usedAbility) &&
      result.groups.length === m.plans &&
      result.sure === !m.unsure
    )
  }).length
}
it('checks fake marks, exclusive writes and a changed seal', () => {
  const fake = fresh()
  expect(new Set(prompts).size).toBe(40)
  expect(tuning.size).toBe(10)
  expect(() => parse(JSON.stringify(fake), true)).toThrow()
  for (const r of fake.rows) {
    const { scene } = record(r.id)
    const { x, y } = scene.players.find((p) => p.seat === 4)!
    r.answers = [{ seat: 4, roundId: scene.id, path: [{ x, y }], leaveAt: 0, endLevel: 0, stamp: null }]
    r.mark = { seats: [], usedAbility: [], plans: 1, unsure: false }
    r.done = r.review = true
  }
  const dir = mkdtempSync(join(tmpdir(), 'fake-marks-'))
  try {
    const raw = JSON.stringify(fake)
    seal(raw, dir)
    expect(() => seal(raw, dir)).toThrow(/overwrite/)
    verify(dir)
    expect(compare(dir, true)).toBe(10)
    appendFileSync(join(dir, files[1]), ' ')
    expect(() => verify(dir)).toThrow()
    fake.rows[0]!.mark.seats = [1]
    expect(() => parse(JSON.stringify(fake))).toThrow()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
if (!files.some((f) => existsSync(join(directory, f)))) {
  process.stderr.write('not marked yet\n')
  it.skip('not marked yet', () => {})
} else {
  it('checks the fingerprint, and the page about our method tells both scores', () => {
    verify(directory)
    const method = readFileSync(join(directory, '../../docs/METHOD.md'), 'utf8')
    expect(method).toContain(tally(false))
    expect(method).toContain(`${compare(directory, true)} of them agree`)
    expect(method).toContain(`With the first answers, ${compare(directory, false, first)} of the 30 agree, and ${compare(directory, true, first)} of the 10`)
  }, 120000)
}
function tally(small: boolean) {
  return `${compare(directory, small)} agree out of ${small ? 10 : 30}`
}
