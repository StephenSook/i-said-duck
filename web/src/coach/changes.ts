import type { Answer, Point, Shown } from '@duck/contracts'
import constants from '@duck/contracts/constants.json'
import { inSpot, isUsable, readArrows } from '@duck/reader'
import { distance, middle } from '../habits/cluster.ts'
import { countOf } from '../habits/count.ts'
import { ANSWER_MATCHES, ANSWER_ROUNDS, METRES } from '../habits/rule.ts'
import { clearedSeats, goalResult } from '../local/lines.ts'
import type { LocalShown } from '../local/room.ts'
import { runTime } from '../reveal/replay.ts'

function score(s: Shown, answers: Answer[], spot: Point[], goals = s.goals) {
  const reading = readArrows(answers, spot, goals, s.entryAt, { spotLevel: s.notes.spotLevel })
  return goalResult({ answers, goals, reading, notes: { spot, spotLevel: s.notes.spotLevel }, entryAt: s.entryAt }).status
}

export function smallestChange(s: LocalShown) {
  if (s.coachReading || goalResult(s).status !== 'missed') return null
  // Only a clear has a deadline. Going around and saving the ability depend on the path alone.
  if (!s.goals.some(g => g.how === 'clear-with-ability')) return null
  // Changing one departure can remove at most one extra clear.
  if (clearedSeats(s).length > 2) return null
  const runs = s.answers.flatMap(a => !a.hold && a.stamp && s.reading.usedAbility.includes(a.seat)
    ? [{ a, cast: runTime(a) * a.stamp.at }] : [])
  const limits = { topSpeed: constants.topSpeed, roundEndsAt: s.roundEndsAt }
  // Waiting longer at the start is leaving later. A hold already lasts the whole round.
  for (let seconds = 1; seconds <= s.roundEndsAt && runs.length; seconds++) {
    for (const { a, cast } of runs) {
      const delta = a.leaveAt + cast <= s.entryAt ? seconds : -seconds
      const leaveAt = a.leaveAt + delta
      if (leaveAt < 0 || leaveAt > s.roundEndsAt) continue
      // Skip times on the same side of the deadline. The reader still decides every candidate.
      if ((leaveAt + cast <= s.entryAt) === (a.leaveAt + cast <= s.entryAt)) continue
      const answer = { ...a, leaveAt }
      if (isUsable(answer, limits) !== 'ok') continue
      const answers = s.answers.map(old => old === a ? answer : old)
      if (score(s, answers, s.notes.spot) === 'met') return { answer, delta }
    }
  }
  return null
}

// The revealed habit already scopes every round to one team, map, side and device.
export function otherSpot({ answers, goals, habit, notes }: Shown) {
  if (answers.length !== 5 || !goals.length) return null
  const away = habit.boxes.filter(b => !b.hit && b.stood && !inSpot(b.stood, notes.spot))
  let best: { at: Point; hits: number } | undefined
  for (const { stood } of away) {
    const near = away.filter(b => distance(b.stood!, stood!) <= METRES)
    if (near.length < ANSWER_ROUNDS || near.length <= (best?.hits ?? 0)) continue
    if (new Set(near.map(b => b.match)).size < ANSWER_MATCHES) continue
    best = { at: stood!, hits: near.length }
  }
  if (!best) return null
  const count = countOf(habit.boxes)
  if (!count.from || !count.to) return null
  return { count: { ...count, hits: best.hits }, spot: movedTo(notes.spot, best.at), at: best.at }
}

/** The same shape with its middle somewhere else. */
export function movedTo(spot: Point[], at: Point) {
  const centre = middle(spot)
  return spot.map(p => ({ x: p.x - centre.x + at.x, y: p.y - centre.y + at.y }))
}

export function jobsAt(s: Shown, spot: Point[]) {
  return s.goals.map(goal => score(s, s.answers, spot, [goal]))
}
