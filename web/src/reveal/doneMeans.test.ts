import { expect, it } from 'vitest'
import { practice } from '../local/courtyard.ts'
import { apply, newRoom, recordOf, SEATS } from '../local/room.ts'
import { GOALS } from '../ui/words.ts'
import { doneMeans } from './say.ts'
import table from './doneMeans.cases.json' with { type: 'json' }

it('matches the card lines shared with both phones', () => {
  expect(table.madeUp && table.cases.length > 0).toBe(true)
  for (const row of table.cases) {
    const content = practice(null, row.scene)
    const room = newRoom(content, { sceneId: row.scene })
    const { scene } = recordOf(room)
    expect(scene.id).toBe(row.scene)
    room.phase = 'drawing'
    room.now.goals = row.goals.map(how => how === 'any' ? { ...GOALS[0]!.goal, who: 'any' } : GOALS.find(g => g.goal.how === how)!.goal)
    room.now.answers = row.moves.map((move, i) => {
      const seat = SEATS[i]!
      const start = scene.players.find(p => p.seat === seat)!
      const place = move === 'clear' ? 'The corner' : 'Back yard'
      const path = move === 'stay' ? [start] : content.places[scene.id]!.find(p => p.name === place)!.routeFrom[seat]
      return { seat, roundId: room.now.id, path, ...(move === 'stay' && { hold: true as const }), leaveAt: 0, endLevel: start.level,
        stamp: move === 'clear' ? { ability: 'Drone', at: 1 } : null }
    })
    const result = apply(room, 'coach', { type: 'reveal', roundId: room.now.id }, { now: 1 })
    if ('refused' in result) throw Error(result.refused.why)
    const world = row.map === 'empty' ? { ...content.world, places: [] } : { ...content.world, name: row.map ?? content.world.name }
    expect(doneMeans(result.room.shown[0]!, world), JSON.stringify(row)).toBe(row.line)
  }
})
