import type { ClientMsg, Role, Seat } from '@duck/contracts'
import habits from '../../../content/made-up/habits.json' with { type: 'json' }
import places from '../../../content/made-up/places.json' with { type: 'json' }
import scenes from '../../../content/made-up/scenes.json' with { type: 'json' }
import world from '../../../content/made-up/world.json' with { type: 'json' }
import type { Content } from '../content.ts'
import { apply, newRoom, SEATS } from '../local/room.ts'
import { GOALS } from '../ui/words.ts'

// Keep the story on its made-up map even when the rest of the site loads another season.
const sample = { madeUp: true, world, habits: habits.habits, scenes, places, recorded: [] } as unknown as Content
const goal = GOALS.find(item => item.goal.how === 'clear-with-ability')!.goal
export { world }

function example() {
  let room = newRoom(sample, { id: 'story', sceneId: 'pond-1' })
  function send(role: Role, message: ClientMsg) {
    const step = apply(room, role, message, { now: 0 })
    if ('refused' in step) throw Error(step.refused.why)
    room = step.room
  }
  function play(wording: string, routes: Record<Seat, string>, drone?: Seat) {
    const { id: roundId, sceneId } = room.now
    send('coach', { type: 'seal', roundId, wording, goals: [goal] })
    for (const seat of SEATS) {
      const place = sample.places[sceneId]!.find(p => p.name === routes[seat])!
      const stamp = seat === drone ? { ability: 'Drone', at: 1 } : null
      send(seat, { type: 'lock', roundId, draft: { path: place.routeFrom[seat], endLevel: place.level, leaveAt: 0, stamp } })
    }
    send('coach', { type: 'reveal', roundId })
    return room.shown.at(-1)!
  }
  const before = play('Somebody clear the alarm box before we go in.',
    { 1: 'Back yard', 2: 'Far shed', 3: 'Low road', 4: 'Garden', 5: 'Middle gap' })
  send('coach', { type: 'next', roundId: room.now.id })
  const after = play('Seat 2, clear the alarm box with a drone before we go in. 1 and 4, go to Long gate. 3 and 5, go to Home wall.',
    { 1: 'Long gate', 2: 'The corner', 3: 'Home wall', 4: 'Long gate', 5: 'Home wall' }, 2)
  return { before, after }
}

export const { before, after } = example()
