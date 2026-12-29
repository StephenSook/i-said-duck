import type { SceneRecord, Shown } from '@duck/contracts'
import { sample, type PracticeRecord } from '../content.ts'
import { keep, kept } from './keep.ts'
import { spotName } from './lines.ts'
import { newRoom } from './room.ts'

// A separate made-up setup for Low road. The habit and spot come only from the opened session.
function lowRoad({ habit, notes, scene }: Shown): SceneRecord | undefined {
  if (scene.side !== 'attack' ||
      habit.ability !== 'Alarm box' || habit.side !== 'defence' || notes.spotLevel !== 0 ||
      spotName(notes.spot, sample.world.places) !== 'Low road') return
  const starts = [{ x: 23, y: 48 }, { x: 31, y: 47 }, { x: 38, y: 45 }, { x: 52, y: 18 }, { x: 47, y: 9 }]
  const players = scene.players.flatMap(p => p.seat ? [{ ...p, ...starts[p.seat - 1]! }] : [])
  return {
    schema: 1, habitId: habit.id, spot: notes.spot, spotLevel: notes.spotLevel, entryAt: 9, roundEndsAt: 18,
    scene: { ...scene, id: 'low-road-practice', madeUp: true, players },
    use: 'solo', pickedBecause: 'Practise the same spot from new starting places.',
    approvedBy: 'us', approvedAt: '', similarId: scene.id,
  }
}

function retries(id: string) {
  const used = kept<unknown>('duck-retries-' + id)
  return Array.isArray(used) ? used.filter((scene): scene is string => typeof scene === 'string') : []
}

export function completedRetry(id: string, scene: string) {
  keep('duck-retries-' + id, [...retries(id), scene])
}

export function unusedRound(rounds: Shown[], sessionId?: string) {
  const last = rounds.at(-1)!
  if (!last.scene.madeUp || last.scene.map !== sample.world.name) return
  const used = sessionId ? retries(sessionId) : []
  const unused = (id: string) => !used.includes(id) && !rounds.some(s => s.scene.id === id)
  const available = sample.scenes.filter(r => r.habitId === last.habit.id && r.scene.map === last.scene.map && r.use === 'solo')
  const similar = available.find(r => r.scene.id === last.scene.id)?.similarId
  if (available.length) return available.find(r => r.scene.id === similar && unused(r.scene.id)) ?? available.find(r => unused(r.scene.id))
  const practice = lowRoad(last)
  return practice && unused(practice.scene.id) ? practice : undefined
}

export function retryRoom(last: Shown, other: PracticeRecord) {
  return newRoom({ ...sample, scenes: [other], habits: [last.habit], recorded: [] }, { revealAfter: 0 })
}
