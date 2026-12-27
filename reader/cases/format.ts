import type { Answer, Seat, Draft } from '@duck/contracts'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { isUsable } from '@duck/reader'
import scenes from '../../content/made-up/scenes.json' with { type: 'json' }
import world from '../../content/made-up/world.json' with { type: 'json' }
import type { SceneRecord } from '@duck/contracts'
import { hitsWall, inWorld } from '../../web/src/map/route.ts'

export const prompts = [
  'Send one player to the ring before the bell.',
  'Bring two players to the ring together.',
  'Walk away from the ring.',
  'Keep one player still.',
  'Run through the ring and keep going.',
  'Stop a step short of the ring.',
  'Send a drone from just outside the ring.',
  'Take a longer route and try to beat the bell.',
  'Give two players the same route home.',
  'Reach the middle a second after the bell.',
  'Stop on the left edge of the ring.',
  'Flash as soon as you leave home.',
  'Take two different paths to the same spot.',
  'Stop just inside the ring.',
  'Go around the ring to the far side.',
  'Try to touch the ring as the bell rings.',
  'Send two players in, one after the bell.',
  'Put smoke in the middle of the ring.',
  'Follow the top edge without turning in.',
  'Give three players different destinations.',
  'Reach the near edge a second before the bell.',
  'Use a drone halfway to the ring.',
  'Wait until the bell, then run to the ring.',
  'Send two players to opposite edges.',
  'Clip a corner of the ring on the way past.',
  'Use a flash in the ring after the bell.',
  'Meet at the ring, several seconds apart.',
  'Have one player wait at home and one run in.',
  'Use smoke while crossing the ring.',
  'Turn back just before the ring.',
  'Send two drones from near the ring.',
  'Leave together and head in opposite directions.',
  'Stop at the bottom edge as the bell rings.',
  'Run in, turn around and come back out.',
  'Meet in the ring. Only one uses a flash.',
  'Use a drone a few steps short of the ring.',
  'Split four players into two pairs going different ways.',
  'Send three players in before the bell.',
  'Use smoke far away, then run through the ring.',
  'Give all five players a different destination.',
]
export const record = (i: number) => scenes[i % 2] as SceneRecord
export const abilities = ['Drone', 'Flash', 'Smoke']
export const seats: Seat[] = [1, 2, 3, 4, 5]
export type Mark = { seats: Seat[] | null; usedAbility: Seat[] | null; plans: number | null; unsure: boolean }
export type Row = {
  id: number
  answers: Answer[]
  mark: Mark
  done: boolean
  seat: Seat
  draft: Draft | null
  review: boolean
}
export type Session = { version: 1; madeUp: true; index: number; rows: Row[] }
export const blank = (): Mark => ({ seats: null, usedAbility: null, plans: null, unsure: false })
export function fresh(): Session {
  return {
    version: 1,
    madeUp: true,
    index: 0,
    rows: prompts.map((_, id) => ({
      id,
      answers: [],
      mark: blank(),
      done: false,
      seat: 4,
      draft: null,
      review: false,
    })),
  }
}
export const complete = (m: Mark) => m.seats !== null && m.usedAbility !== null && m.plans !== null
export const owner = (s: Seat[]) => (!s.length ? 'nobody' : s.length === 1 ? 'one' : 'many')
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid or incomplete marking file')
}
function fields(value: object, names: string) {
  check(value && !Array.isArray(value) && Object.keys(value).sort().join(' ') === names)
}
export function validateDraft(d: Draft, id: number, seat: Seat, pending = false) {
  const { scene, entryAt } = record(id)
  const start = scene.players.find((p) => p.seat === seat)!
  const limits = { topSpeed: constants.topSpeed, roundEndsAt: entryAt + constants.openWindow }
  check(Number.isInteger(d.leaveAt) && d.leaveAt >= 0 && d.leaveAt <= limits.roundEndsAt && d.endLevel === 0)
  if (d.hold !== undefined) check(d.hold === true && d.path.length === 1 && d.leaveAt === 0 && !d.strokeMs)
  if (d.stamp !== null) {
    fields(d.stamp, 'ability at')
    check(
      abilities.includes(d.stamp.ability) &&
        Number.isFinite(d.stamp.at) &&
        d.stamp.at >= 0 &&
        d.stamp.at <= 1,
    )
  }
  check(Array.isArray(d.path) && d.path.length <= constants.maxPoints)
  d.path.forEach((p, i) => {
    fields(p, 'x y')
    check(Number.isFinite(p.x) && Number.isFinite(p.y) && inWorld(p, world))
    check(i ? !hitsWall(d.path[i - 1]!, p, world.walls) : p.x === start.x && p.y === start.y)
  })
  if (d.strokeMs !== undefined) {
    const times = d.strokeMs
    check(
      Array.isArray(times) &&
        times.length === d.path.length &&
        times.every((n, i) => Number.isFinite(n) && (i ? n >= times[i - 1]! : n === 0)),
    )
  }
  // A single start point is reserved for the explicit Stay put action.
  if (!pending)
    check(
      d.path.length === 1 ? (d.stamp === null || d.stamp.at === 0) && d.leaveAt === 0 && !d.strokeMs : isUsable(d, limits) === 'ok',
    )
}
export function validateRow(r: Row, id: number, required: boolean) {
  fields(r, 'answers done draft id mark review seat')
  check(r.id === id && seats.includes(r.seat) && typeof r.review === 'boolean' && typeof r.done === 'boolean')
  check(Array.isArray(r.answers) && r.answers.length <= 5)
  let last = 0
  for (const a of r.answers) {
    // Older pad saves include the hold flag. Locked marks use just the start point.
    if (a.hold === true) {
      check(a.path.length === 1)
      delete a.hold
    }
    fields(a, 'endLevel leaveAt path roundId seat stamp' + (a.strokeMs ? ' strokeMs' : ''))
    check(seats.includes(a.seat) && a.seat > last && a.roundId === record(id).scene.id)
    last = a.seat
    validateDraft(a, id, a.seat)
  }
  if (r.draft !== null) {
    fields(r.draft, 'endLevel' + (r.draft.hold ? ' hold' : '') + ' leaveAt path stamp' + (r.draft.strokeMs ? ' strokeMs' : ''))
    check(!r.review)
    validateDraft(r.draft, id, r.seat, true)
  }
  const m = r.mark
  fields(m, 'plans seats unsure usedAbility')
  check(typeof m.unsure === 'boolean' && (!r.review || r.answers.length > 0))
  for (const list of [m.seats, m.usedAbility]) {
    check(
      list === null ||
        (Array.isArray(list) &&
          list.every((s, i) => r.answers.some((a) => a.seat === s) && (!i || s > list[i - 1]!))),
    )
  }
  check(m.plans === null || (Number.isInteger(m.plans) && m.plans >= 1 && m.plans <= r.answers.length))
  check((!required || r.done) && (!r.done || (r.review && complete(m))))
}
export function parse(raw: string, required = false): Session {
  const data: Session = JSON.parse(raw)
  fields(data, 'index madeUp rows version')
  check(data.version === 1 && data.madeUp === true && Array.isArray(data.rows) && data.rows.length === 40)
  check(Number.isInteger(data.index) && data.index >= 0 && data.index < 40)
  data.rows.forEach((r, i) => validateRow(r, i, required))
  return data
}
