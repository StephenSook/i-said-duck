import type { Draft, Seat } from '@duck/contracts'
import { readArrows } from '@duck/reader'
import { expect, it } from 'vitest'
import sample from '../../../content/made-up/phone-change.json'
import { madeUp } from '../content.ts'
import { before } from '../story/example.ts'
import { GOALS } from '../ui/words.ts'
import { closeCall } from './closeCall.ts'
import { jobChange } from './say.ts'

// JSON imports widen the literal true to boolean. A draft can only carry hold when it is true.
const moves: Record<string, Draft> = Object.fromEntries(Object.entries(sample.moves).map(([key, move]) => {
  if ('hold' in move && move.hold !== true) throw Error(key)
  return [key, move as Draft]
}))
const record = madeUp.scenes.find(r => r.scene.id === sample.scene)!
function round(name: string) {
  const row = sample.rounds[name as keyof typeof sample.rounds]
  const goals = [GOALS.find(g => g.goal.how === ('goal' in row ? row.goal : 'clear-with-ability'))!.goal]
  const answers = row.moves.flatMap((move, i) => move === 'empty' ? [] : [{
    seat: (i + 1) as Seat, roundId: before.id, ...moves[move]!,
  }])
  const { spot, entryAt, spotLevel } = record
  const reading = readArrows(answers, spot, goals, entryAt, { spotLevel })
  return { ...before, wording: 'Check it.', reading, answers, entryAt, goals, notes: { ...before.notes, spot, spotLevel } }
}

it.each(sample.changes)('phone comparison from $before to $after', row => {
  expect(sample.madeUp).toBe(true)
  expect(jobChange(round(row.before), round(row.after), row.control ? round(row.control) : null)).toBe(row.line)
})

it('names the same close calls as both phones', () => {
  for (const [name, row] of Object.entries(sample.rounds)) {
    if (!('close' in row)) continue
    const shown = round(name)
    expect.soft(shown.reading.sure, name).toBe(false)
    expect.soft(closeCall(shown), name).toBe(row.close)
  }
})
