import type { Point, SceneRecord } from '@duck/contracts'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import type { Rounds } from '../src/rounds.ts'

const inside = (p: Point, wall: Point[]) => {
  const xs = wall.map((w) => w.x), ys = wall.map((w) => w.y) // every wall on this map is a rectangle
  return p.x > Math.min(...xs) && p.x < Math.max(...xs) && p.y > Math.min(...ys) && p.y < Math.max(...ys)
}
export function sceneFaults(s: SceneRecord, all: Rounds, world: { walls: Point[][] }): string[] {
  const faults: string[] = []
  const habit = all.habits.find((h) => h.id === s.habitId)
  if (!s.scene.madeUp) faults.push('not marked made up')
  if (!all.scenes.some((o) => o.scene.id === s.similarId && o.scene.id !== s.scene.id)) faults.push('no similar round')
  if (JSON.stringify(habit?.spot) !== JSON.stringify(s.spot) || habit?.spotLevel !== s.spotLevel) faults.push('the spot is not the habit spot')
  if (habit) for (const part of ['early', 'later'] as const) {
    const boxes = habit.boxes.filter((b) => b.part === part)
    if (boxes.length !== habit[part].rounds || boxes.filter((b) => b.hit).length !== habit[part].hits) faults.push(`${part} count does not match its boxes`)
  }
  if (!(s.roundEndsAt > s.entryAt)) faults.push('the round does not end after the entry')
  if (s.scene.players.filter((p) => p.seat).map((p) => p.seat).join() !== '1,2,3,4,5') faults.push('needs five seats')
  for (const p of s.scene.players) if (world.walls.some((w) => inside(p, w))) faults.push(`a player stands in a wall at ${p.x},${p.y}`)
  const centre = { x: s.spot.reduce((n, p) => n + p.x, 0) / s.spot.length, y: s.spot.reduce((n, p) => n + p.y, 0) / s.spot.length }
  if (!s.scene.players.some((p) => p.seat && Math.hypot(p.x - centre.x, p.y - centre.y) < s.entryAt * constants.runSpeed)) faults.push('nobody can reach the spot in time')
  return faults
}
