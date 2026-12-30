// node --import tsx scripts/room_rounds.ts
import { writeFileSync } from 'node:fs'
import type { Goal, Habit, SceneRecord } from '@duck/contracts'
import { sample } from '../web/src/content.ts'
import { MAX_ROUNDS } from '../server/src/rules.ts'

// Example coaching choices for the checks only. A live coach supplies the goals.
// Each team has its own count, so a coach has something to choose by. The ranges come from the same method as the sample season's.
const drills = [
  { team: 'Finches', place: 'Low road', early: 34, range: [0.516, 0.73], hits: 13, alive: 'clear-with-ability' },
  { team: 'Wrens', place: 'Middle gap', early: 27, range: [0.387, 0.608], hits: 10, alive: 'go-around' },
  { team: 'Puffins', place: 'Back yard', early: 30, range: [0.442, 0.661], hits: 1, alive: 'clear-with-ability' },
  { team: 'Kites', place: 'Garden', early: 23, range: [0.317, 0.535], hits: 5, alive: 'clear-with-ability' },
] as const

export function best(h: Habit, state: Habit['state']): Goal['how'] {
  if (state === 'dead') return 'ignore'
  if (state === 'unclear') return 'go-around'
  return drills.find(d => h.team === 'The ' + d.team)!.alive
}

export function buildRooms() {
  let seed = 218
  const offset = () => {
    seed = (Math.imul(1_664_525, seed) + 1_013_904_223) >>> 0
    return Math.floor(seed / 2 ** 32 * 5) - 2
  }
  const habits: Habit[] = []
  const scenes: SceneRecord[] = []
  const base = sample.habits[0]!
  for (const { team, place, early, range, hits } of drills) {
    const { x, y } = sample.world.places.find(p => p.name === place)!.at
    const spot = Array.from({ length: 16 }, (_, i) => {
      const angle = i * Math.PI / 8
      return { x: +(x + 3 * Math.cos(angle)).toFixed(2), y: +(y + 3 * Math.sin(angle)).toFixed(2) }
    })
    const id = 'drill-' + team.toLowerCase()
    let remaining = hits
    let toMove = early - base.early.hits
    const boxes = base.boxes.map(b => {
      let hit = b.part === 'early' ? b.hit : remaining-- > 0
      if (b.part === 'early' && toMove && hit === toMove < 0) {
        hit = !hit
        toMove -= Math.sign(toMove)
      }
      return { ...b, hit, stood: hit ? { x: Math.round(x), y } : null, window: hit ? 'buy' as const : null }
    })
    const later = { ...base.later, hits }
    habits.push({ ...base, id, team: 'The ' + team, spot, boxes, later, range: [...range],
      early: { ...base.early, hits: early },
      cells: [{ x: Math.round(x), y, level: 0, count: early }],
      timing: { buy: early, s0to20: 0, s20to40: 0, after: 0 },
      state: hits / later.rounds >= 0.4 ? 'alive' : hits / later.rounds <= 0.1 ? 'dead' : 'unclear' })
    const starts = [[20, 48], [29, 48], [36, 47], [51, 19], [47, 11]] as const
    for (let i = 0; i < MAX_ROUNDS; i++) {
      const template = sample.scenes[0]!.scene
      const players = template.players.filter(p => p.seat).map((p, j) => ({
        ...p, x: starts[j]![0] + offset(), y: starts[j]![1] + offset(),
      }))
      const entryAt = 9 + offset()
      scenes.push({
        schema: 1, scene: { ...template, madeUp: true, id: id + '-' + (i + 1), players },
        habitId: id, spot, spotLevel: 0, similarId: id + '-' + ((i + 1) % MAX_ROUNDS + 1),
        entryAt, roundEndsAt: entryAt + 10 + i % 3, use: 'room',
        pickedBecause: 'Same spot with a new set of starts.', approvedBy: 'us', approvedAt: '2026-12-28',
      })
    }
  }
  return { madeUp: true, habits, scenes }
}

if (process.argv[1] === import.meta.filename)
  writeFileSync('content/made-up/room-rounds.json', JSON.stringify(buildRooms(), null, 2) + '\n')
