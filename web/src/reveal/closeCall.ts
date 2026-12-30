import type { Shown } from '@duck/contracts'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { inSpot, metresToSpot, pointAlong } from '@duck/reader'
import { about } from '../ui/words.ts'
import { hundredths, runTime } from './replay.ts'

// The reader returns a flag, not a cause. Check the same two spot sizes before naming an arrow.
export function closeCall({ answers, notes, reading, entryAt, goals, scene }: Shown) {
  const { spot, spotLevel } = notes
  const paths = answers.filter(a => a.endLevel === spotLevel)
  const { spotSlack, runSpeed, abilityReach } = constants
  const around = goals.some(g => g.how === 'go-around') && !paths.some(a => a.stamp)
  const general = 'A small wobble could change which arrows reach the spot.'
  for (const grow of [spotSlack, -spotSlack]) {
    const visits = paths.flatMap(a => {
      const metres = metresToSpot(a.path, spot, grow)
      return metres === null ? [] : [{ seat: a.seat, at: a.leaveAt + metres / runSpeed }]
    })
    const timely = visits.filter(v => v.at <= entryAt + 1e-9).map(v => v.seat)
    const timing = Math.min(2, timely.length) !== Math.min(2, reading.seats.length)
    const walked = reading.arrivals.filter(a => a.at !== null).map(a => a.seat)
    if (!timing && !(around && !!visits.length !== !!walked.length)) continue
    const changed = paths.filter(a => timing ? timely.includes(a.seat) !== reading.seats.includes(a.seat)
      : visits.some(v => v.seat === a.seat) !== walked.includes(a.seat))
    if (changed.length !== 1) return timing ? 'A small wobble could change who reaches the spot in time.' : general
    const { path, seat, hold } = changed[0]!
    const at = reading.arrivals.find(a => a.seat === seat)?.at
    if (timing && at != null && Math.abs(at - entryAt) <= spotSlack / runSpeed) {
      return `Seat ${seat} reaches the spot at ${hundredths(at)} s, close to when the first attacker goes in at ${about(scene)}${hundredths(entryAt)} s.`
    }
    const end = path.at(-1)!
    const near = inSpot(end, spot, spotSlack) && !inSpot(end, spot, -spotSlack)
    if (hold) return `Seat ${seat} stands near the edge of the spot.`
    return `Seat ${seat}'s arrow ${near ? 'ends' : 'passes'} near the edge of the spot.`
  }
  const casts = paths.filter(a => {
    if (!a.stamp) return false
    const at = pointAlong(a.path, a.stamp.at)
    const reaches = (grow: number) => inSpot(at, spot, abilityReach + grow + 1e-9)
    if (reaches(spotSlack) === reaches(-spotSlack)) return false
    const inTime = a.leaveAt + a.stamp.at * runTime(a) <= entryAt
    return goals.some(g => g.how === 'ignore' || (g.how === 'clear-with-ability' ? inTime : reading.arrivals.every(a => a.at === null)))
  })
  if (casts.length === 1) return `Seat ${casts[0]!.seat}'s ability is near the limit of its reach.`
  if (casts.length) return 'A small wobble could change whether an ability reaches the spot.'
  return general
}
