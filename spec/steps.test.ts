import type { ClientMsg } from '@duck/contracts'
import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import steps from './steps.json' with { type: 'json' }

const model = readFileSync('spec/Room.tla', 'utf8')
const { about: _, ...table } = steps
const real: Record<string, { message: ClientMsg['type']; from: 'coach' | 'seat' } | { message: null; by: string }> = {
  Seal: { message: 'seal', from: 'coach' }, Reveal: { message: 'reveal', from: 'coach' }, NextRound: { message: 'next', from: 'coach' },
  Finish: { message: 'finish', from: 'coach' }, Arrive: { message: 'lock', from: 'seat' }, Wait: { message: null, by: 'the clock, 30 seconds after the seal' },
}

it('every step of the model is tied to one real message, or says why not', () => {
  const inModel = [...model.matchAll(/last' = (?:Plain|Step)\("(\w+)"/g)].map((m) => m[1]!)
  expect(inModel.length).toBeGreaterThan(5)
  expect(new Set(Object.keys(table))).toEqual(new Set(inModel))
  expect(table).toEqual(real)
})
it('all four rules are in the model', () => {
  for (const rule of ['NoEarlyLeak', 'AnswerKeepsItsWording', 'OneAnswerPerSeat', 'RoomCanFinish']) expect(model).toMatch(new RegExp(`^${rule} ==`, 'm'))
})
it('each planted bug has a saved failure', () => {
  for (const name of ['early-send', 'late-answer', 'second-answer', 'no-timeout']) expect(existsSync(`spec/traces/${name}.json`), name).toBe(true)
})
