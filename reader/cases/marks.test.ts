import { mkdtempSync, readFileSync, rmSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { digest, directory, files, seal, tuning } from '../../scripts/seal_marks.ts'
import { fresh, parse, prompts, record, type Row } from './format.ts'

import { readArrows } from '@duck/reader'
import { asDrawn, compareMarks, markedReaderResult } from './score.ts'

function verify(dir: string) {
  const stamp = JSON.parse(readFileSync(join(dir, files[2]), 'utf8'))
  expect(new Date(stamp.sealedAt).toISOString().slice(0, 10)).toBe(stamp.sealedAt)
  expect(digest(readFileSync(join(dir, files[1])))).toBe(stamp.sha256)
}
const first: Record<string, Partial<Row['mark']>> = JSON.parse(readFileSync(join(directory, 'first-answers.json'), 'utf8')).first
function compare(dir: string, small: boolean, before: typeof first = {}) {
  return compareMarks(readFileSync(join(dir, files[small ? 0 : 1]), 'utf8'), small, before).agreed
}
it('two players who both stay are one plan, also after the marking file dropped the word for it', () => {
  const { scene, spot, entryAt } = record(0)
  const stay = [1, 2].map((seat) => {
    const { x, y } = scene.players.find((p) => p.seat === seat)!
    return { seat, roundId: scene.id, path: [{ x, y }], stamp: null, leaveAt: 0, endLevel: 0 }
  }) as Row['answers']
  expect(readArrows(stay, spot, [], entryAt).groups).toHaveLength(2)
  expect(readArrows(asDrawn(stay), spot, [], entryAt).groups).toHaveLength(1)
})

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
it.each(files)("requires the published score file %s", (file) => {
  expect(readFileSync(join(directory, file)).length).toBeGreaterThan(0)
})
it('checks the fingerprint, and the page about our method tells both scores', () => {
  verify(directory)
  const method = readFileSync(join(directory, '../../docs/METHOD.md'), 'utf8')
  expect(method).toContain(tally(false))
  expect(method).toContain(`${compare(directory, true)} of them agree`)
  expect(method).toContain(`With the first answers, ${compare(directory, false, first)} of the 30 agree, and ${compare(directory, true, first)} of the 10`)
}, 120000)
function tally(small: boolean) {
  return `${compare(directory, small)} agree out of ${small ? 10 : 30}`
}

it('reports the sealed score, who marked the drawings, and the missed aim', () => {
  expect(markedReaderResult()).toBe('The reader agreed with 24 out of 30 made-up drawings marked by an AI agent on Dec 26, 2026. We aimed for 26 and missed it.')
})
