import type { Answer, Shown } from '@duck/contracts'
import constants from '@duck/contracts/constants.json'
import { clearedSeats, goalResult } from '@duck/contracts/lines'
import { pointAlong, timing } from '@duck/reader'
import { pointSeconds, shareAt, shares, stopsAt } from '../reveal/replay.ts'

export const finish: (answer: Answer) => number = stopsAt

export function position(answer: Answer, second: number, reached: number | null) {
  return { ...pointAlong(answer.path, shareAt(answer, reached, second)), second }
}

// A smoke can hide a gap in the reader's time. Keep the walks and time them without stamps.
export function openSeconds({ reading, answers, notes, entryAt }: Pick<Shown, 'reading'> & Partial<Shown>) {
  if (reading.uncoveredFor || !answers || !notes || entryAt === undefined || !clearedSeats({ reading }).length || clearedSeats({ reading, answers }).length) {
    return reading.uncoveredFor
  }
  return timing(answers.map(a => ({ ...a, stamp: null })), notes.spot, entryAt, notes.spotLevel).uncoveredFor
}

function windowFor(shown: Shown) {
  const start = shown.entryAt
  const open = openSeconds(shown)
  const covered = start + open
  const limit = start + constants.openWindow
  return { start, open, covered, limit }
}

export function coverageAt(shown: Shown, at: number) {
  if (!shown.answers.length) return 'Nobody answered.'
  const { start, covered, limit } = windowFor(shown)
  if (at < start) return 'Before they go in'
  if (at >= limit) return 'After the check'
  return at < covered ? 'Open' : 'Covered'
}

export function timeline(shown: Shown) {
  const { start, open, covered, limit } = windowFor(shown)
  const end = Math.max(limit, ...shown.answers.map(finish))
  const timed = shown.answers.length > 0 && !shown.coachReading && goalResult(shown).status !== 'uncertain'
  const tracks = shown.answers.filter(a => a.path.length).map(answer => {
    const reached = shown.reading.arrivals.find(a => a.seat === answer.seat)?.at ?? null
    const first = position(answer, 0, reached)
    if (finish(answer) === answer.leaveAt) return { answer, reached, first, moving: [first, { ...first, second: end }] }
    const seconds = pointSeconds(answer, reached)
    const moving = answer.path.map((point, i) => ({ ...point, second: seconds[i]! }))
    // One point per sample, plus at most one change of speed at the spot.
    if (reached !== null) {
      // Several points can share the arrival's second, so the place on the path decides.
      const share = shareAt(answer, reached, reached)
      const parts = shares(answer)
      const i = parts.findIndex(part => part >= share - 1e-9)
      if (i > 0 && (parts[i]! > share + 1e-9 || seconds[i] !== reached)) moving.splice(i, 0, position(answer, reached, reached))
    }
    return { answer, reached, first, moving }
  })
  return { start, open: timed ? open : null, covered, limit, end, tracks }
}
