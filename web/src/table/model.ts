import type { Answer, Shown } from '@duck/contracts'
import constants from '@duck/contracts/constants.json'
import { clearedSeats, goalResult } from '@duck/contracts/lines'
import { pathLength, pointAlong, timing } from '@duck/reader'

export function position(answer: Answer, second: number) {
  const length = pathLength(answer.path)
  const distance = (second - answer.leaveAt) * constants.runSpeed
  return { ...pointAlong(answer.path, length ? distance / length : 0), second }
}

export const finish = (a: Answer) => a.leaveAt + pathLength(a.path) / constants.runSpeed

// A smoke can hide a gap in the reader's time. Keep the walks and time them without stamps.
export function openSeconds({ reading, answers, notes, entryAt }: Pick<Shown, 'reading'> & Partial<Shown>) {
  if (reading.uncoveredFor || !answers || !notes || entryAt === undefined || !clearedSeats({ reading }).length || clearedSeats({ reading, answers }).length) {
    return reading.uncoveredFor
  }
  return timing(answers.map(a => ({ ...a, stamp: null })), notes.spot, entryAt, notes.spotLevel).uncoveredFor
}

function windowFor(shown: Shown) {
  const start = shown.entryAt
  const covered = start + openSeconds(shown)
  const limit = start + constants.openWindow
  return { start, covered, limit }
}

export function coverageAt(shown: Shown, at: number) {
  const { start, covered, limit } = windowFor(shown)
  if (at < start) return 'Before they go in'
  if (at >= limit) return 'After the check'
  return at < covered ? 'Open' : 'Covered'
}

export function timeline(shown: Shown) {
  const { start, covered, limit } = windowFor(shown)
  const end = Math.max(limit, ...shown.answers.map(finish))
  const tracks = shown.answers.filter(a => a.path.length).map(answer => {
    let second = answer.leaveAt
    const moving = answer.path.map((point, i, path) => {
      if (i) second += pathLength([path[i - 1]!, point]) / constants.runSpeed
      return { ...point, second }
    })
    const first = position(answer, 0)
    const last = position(answer, end)
    return { answer, first, moving: second === answer.leaveAt ? [first, last] : moving }
  })
  return { start, covered, limit, end, tracks }
}

/** When the verdict is uncertain, the table says the same thing. It gives no time and draws no wall. */
export const isClose = (s: Shown) => s.answers.length > 0 && goalResult(s).status === 'uncertain'
