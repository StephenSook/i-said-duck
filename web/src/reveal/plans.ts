import constants from '@duck/contracts/constants.json' with { type: 'json' }
import type { Point, Seat } from '@duck/contracts'
import type { LocalShown } from '../local/room.ts'
import { pathLength, pointAlong } from '@duck/reader'
import type { World } from '../map/route.ts'
import { stopsAt } from './replay.ts'
import { headAt } from './say.ts'

export type Plan = { place: string; label: World['places'][number] | undefined; seats: Seat[]; second: number; time: string; detail: string }
// A line that stops this close, in metres, is at the place. A little further away is only near it.
const [AT, NEAR] = [4, 9]
const OPEN_GROUND = 'Open ground'
const gap = (p: World['places'][number], end: Point) => Math.hypot(p.at.x - end.x, p.at.y - end.y)

/** The name of the place where one line stops, as it would be if it were the only one. */
export function nameAt(end: Point, places: World['places']): string {
  const { name, far } = places.reduce((best, p) => { const far = gap(p, end); return far < best.far ? { name: p.name, far } : best }, { name: '', far: Infinity })
  return far < AT ? name : far < NEAR ? `Near ${name}` : OPEN_GROUND
}
/** One name for a whole group. Players who would get different names alone are near the place that is closest to all of them, never at it. */
function nameOf(ends: Point[], places: World['places']): string {
  const names = new Set(ends.map((end) => nameAt(end, places)))
  if (names.size === 1) return [...names][0]!
  const { name, far } = places.reduce((best, p) => { const far = Math.max(...ends.map((end) => gap(p, end))); return far < best.far ? { name: p.name, far } : best }, { name: '', far: Infinity })
  return far < NEAR ? `Near ${name}` : OPEN_GROUND
}

function direction(from: Point, end: Point) {
  const angle = Math.atan2(from.y - end.y, from.x - end.x)
  return ['right', 'bottom right', 'below', 'bottom left', 'left', 'top left', 'above', 'top right'][(Math.round(angle * 4 / Math.PI) + 8) % 8]!
}

function approach(path: Point[]) {
  const length = pathLength(path)
  const { wayIn } = constants.samePlan
  return length > wayIn ? direction(pointAlong(path, 1 - wayIn / length), path.at(-1)!) : ''
}

/** The reader supplies the groups. Describe only differences at the same named place. */
export function plansOf(shown: Pick<LocalShown, 'answers' | 'reading' | 'notes' | 'coachReading'>, world: World): Plan[] {
  const rows = shown.reading.groups.map((seats) => {
    const group = shown.answers.filter((a) => seats.includes(a.seat))
    // The reader groups by when a path stops. A person reads when it gets there.
    const second = Math.max(...group.map(a => a.hold ? 0 : stopsAt(a)))
    const there = group.filter(a => !a.hold).map(a => Math.round(headAt(shown, a)))
    const [first, last] = [Math.min(...there), Math.max(...there)]
    const tools = group.flatMap(a => a.stamp && shown.reading.usedAbility.includes(a.seat) ? [a.stamp.ability] : [])
    const ends = group.map(a => a.path.at(-1)!)
    return {
      seats, second, group, tools, ends,
      place: group.every((a) => a.hold) ? 'Stays put' : nameOf(ends, world.places),
      time: !there.length ? '' : first === last ? `${last} s` : `${first} to ${last} s`,
    }
  })
  return rows.map(({ seats, place, time, second, tools, group, ends }) => {
    const peers = rows.filter(r => r.place === place && r.seats !== seats)
    const detail: string[] = []
    if (tools.length) detail.push([...new Set(tools)].join(', ') + ' at spot')
    else if (peers.some(r => r.tools.length)) detail.push(shown.coachReading ? 'No ability marked here' : 'No ability at spot')
    const level = group[0]!.endLevel
    const label = place === OPEN_GROUND ? { name: place, at: ends[0]!, level }
      : world.places.find(p => p.name === place || 'Near ' + p.name === place)
    if (peers.some(r => r.group[0]!.endLevel !== level)) detail.push(`Level ${level}`)
    if (!group[0]!.hold && peers.some(r => r.group[0]!.endLevel === level && !!r.tools.length === !!tools.length
      && Math.abs(r.second - second) <= constants.samePlan.seconds)) {
      const apart = peers.flatMap(r => r.ends).find(p =>
        ends.some(e => Math.hypot(e.x - p.x, e.y - p.y) > constants.samePlan.metres))
      if (apart) detail.push('Stops ' + direction(ends[0]!, apart))
      else {
        const ways = new Set(group.map(a => approach(a.path)).filter(Boolean))
        if (ways.size) detail.push('From ' + [...ways].join(' or '))
      }
    }
    return { seats, place, label, second, time, detail: detail.join(' · ') }
  })
}
