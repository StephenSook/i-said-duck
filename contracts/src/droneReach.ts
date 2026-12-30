import constants from '../constants.json' with { type: 'json' }
import type { Answer, Goal, Notes, Point } from './types.ts'

const { abilityReach, runSpeed, spotSlack } = constants
const gap = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)

// Match core/geometry/src/shape.rs, including repeated points and the closing edge.
function pointAlong(path: Point[], left: number): Point {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!
    const b = path[i]!
    const step = gap(a, b)
    if (left <= step && step > 0) return { x: a.x + (b.x - a.x) * left / step, y: a.y + (b.y - a.y) * left / step }
    left -= step
  }
  return path[path.length - 1]!
}

function inSpot(p: Point, spot: Point[], grow: number) {
  let inside = false
  let edge = Infinity
  for (let i = 0; i < spot.length; i++) {
    const a = spot[i]!
    const b = spot[(i + 1) % spot.length]!
    const dx = b.x - a.x
    const dy = b.y - a.y
    if ((a.y > p.y) !== (b.y > p.y) && p.x < dx * (p.y - a.y) / dy + a.x) inside = !inside
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
    edge = Math.min(edge, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy))
  }
  if (edge < 1e-9) return grow >= 0
  return inside ? edge >= -grow : edge <= grow
}

export const clearsGoal = (goal: Goal, count: number) => goal.who === 'one' ? count === 1 : count > 0

export function steadyClears(answers: Answer[], goals: Goal[], { spot, spotLevel }: Pick<Notes, 'spot' | 'spotLevel'>, entryAt: number) {
  const marks = goals.filter(g => g.how === 'clear-with-ability')
  if (!marks.length) return true
  const casts: Point[] = []
  for (const { stamp, path, leaveAt, endLevel } of answers) {
    if (stamp?.ability.toLowerCase() !== 'drone' || endLevel !== spotLevel) continue
    const length = path.reduce((sum, p, i) => i ? sum + gap(path[i - 1]!, p) : 0, 0)
    const walked = Math.min(1, Math.max(0, stamp.at)) * length
    if (leaveAt + walked / runSpeed <= entryAt) casts.push(pointAlong(path, walked))
  }
  const count = (grow: number) => casts.filter(p => inSpot(p, spot, abilityReach + grow + 1e-9)).length
  const plain = count(0)
  return [spotSlack, -spotSlack].every(grow => {
    const other = count(grow)
    return marks.every(g => clearsGoal(g, plain) === clearsGoal(g, other))
  })
}
