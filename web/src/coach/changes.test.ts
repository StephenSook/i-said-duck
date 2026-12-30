import type { Shown } from '@duck/contracts'
import constants from '@duck/contracts/constants.json'
import { isUsable, readArrows } from '@duck/reader'
import { expect, it } from 'vitest'
import { sample } from '../content.ts'
import { goalResult } from '../local/lines.ts'
import { practice } from '../table/practice.ts'
import { GOALS } from '../ui/words.ts'
import { smallestChange, otherSpot, jobsAt } from './changes.ts'

function read(s: Shown, answers = s.answers) {
  const reading = readArrows(answers, s.notes.spot, s.goals, s.entryAt, { spotLevel: s.notes.spotLevel })
  return { ...s, answers, reading }
}

function round(n: number, leave: number) {
  const data = new FormData()
  for (let seat = 1; seat <= 5; seat++) data.set('place' + seat, seat <= n ? 'The corner' : 'Stay here')
  const s = practice(data, sample)
  expect(s.scene.madeUp).toBe(true)
  s.goals = [GOALS[0]!.goal]
  for (const a of s.answers.slice(0, n)) {
    a.leaveAt = leave
    a.stamp = { ability: 'Drone', at: 1 }
  }
  return read(s)
}

it.each([[1, 5, -1], [2, 0, 1]] as const)('finds a minimal legal change with %i casts', (n, leave, direction) => {
  const s = round(n, leave)
  const original = structuredClone(s)
  expect(goalResult(s).status).toBe('missed')
  const start = performance.now()
  const change = smallestChange(s)!
  expect(performance.now() - start).toBeLessThan(50)
  expect(Math.sign(change.delta)).toBe(direction)
  const fixed = s.answers.map(a => a.seat === change.answer.seat ? change.answer : a)
  expect(goalResult(read(s, fixed)).status).toBe('met')
  expect(change.answer.leaveAt).toBeGreaterThanOrEqual(0)
  expect(isUsable(change.answer, { topSpeed: constants.topSpeed, roundEndsAt: s.roundEndsAt })).toBe('ok')
  expect(change.answer).toEqual({ ...s.answers[change.answer.seat - 1], leaveAt: leave + change.delta })
  for (let i = 1; i < Math.abs(change.delta); i++) for (const a of s.answers) {
    if (a.hold) continue
    for (const leaveAt of [a.leaveAt - i, a.leaveAt + i]) {
      if (leaveAt < 0) continue
      const smaller = read(s, s.answers.map(b => b === a ? { ...b, leaveAt } : b))
      expect(goalResult(smaller).status).not.toBe('met')
    }
  }
  expect(s).toEqual(original)
})

it('leaving earlier cannot settle a drone at the edge of its reach', () => {
  const s = round(3, 0)
  s.answers[0]!.stamp = { ability: 'Smoke', at: 1 }
  s.answers[2]!.stamp = { ability: 'Smoke', at: 1 }
  const drone = s.answers[1]!
  drone.stamp = { ability: 'Drone', at: 0.8 }
  drone.leaveAt = 4
  const late = read(s)
  expect(goalResult(late).status).toBe('missed')
  expect(smallestChange(late)).toBeNull()
  drone.leaveAt = 0
  expect(read(s).reading.sure).toBe(true)
  expect(jobsAt(s, s.notes.spot)).toEqual(['uncertain'])
})

it('keeps a done job, a coach decision and an impossible job quiet', () => {
  const done = round(1, 0)
  expect(goalResult(done).status).toBe('met')
  expect(smallestChange(done)).toBeNull()
  expect(smallestChange({ ...round(1, 5), coachReading: [] })).toBeNull()
  expect(smallestChange(round(3, 0))).toBeNull()
  expect(smallestChange(round(0, 0))).toBeNull()
  expect(smallestChange(read({ ...done, entryAt: 1 }))).toBeNull()
})

it('a longer pause in the drawing does not change the job the reader scores', () => {
  const s = round(1, 5)
  const a = s.answers[0]!
  const path = [a.path[0]!, ...a.path]
  const pause = (ms: number) => read(s, [{ ...a, path, strokeMs: path.map((_, i) => i ? ms + i * 100 : 0) }, ...s.answers.slice(1)])
  expect(goalResult(pause(0)).status).toBe('missed')
  expect(pause(3000).reading).toEqual(pause(0).reading)
})

it('counts distinct rounds at the next spot and checks each goal without moving an arrow', () => {
  const s = round(1, 0)
  s.goals = GOALS.map(g => g.goal)
  const before = structuredClone(s)
  const other = otherSpot(s)!
  expect(other.count).toEqual({ rounds: 70, hits: 9, series: 6, from: '2030-01-10', to: '2030-06-10' })
  expect(jobsAt(s, other.spot)).toEqual(['missed', 'met', 'met'])
  expect(s).toEqual(before)
  s.habit = { ...s.habit, boxes: s.habit.boxes.map(b => b.match === 'M1' ? b : { ...b, stood: null }) }
  expect(otherSpot(s)).toBeNull()
})
