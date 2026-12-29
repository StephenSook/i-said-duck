import { practice } from '../local/courtyard.ts'
import { openingFor } from '../local/opening.ts'
import type { Room } from '../local/room.ts'
import type { Step } from '../local/useSteps.ts'
import { Practice } from './Solo.tsx'

export { practice }

export function OtherMaps() {
  return <Practice choose={practice} WayIn={WayIn} />
}

export function WayIn({ room, waiting, go }: {
  room: Room; waiting: boolean; go: (step: Step, how: 'replace') => void
}) {
  const choices = room.content.scenes.flatMap(({ habitId, scene }) => {
    const pair = openingFor(scene.id).pair
    return habitId === room.habitId && pair?.place && pair.rounds[0] === scene.id ? [pair] : []
  })
  if (choices.length < 2) return null
  const pick = (sceneId: string) => go({ room: { ...room, now: { ...room.now, sceneId } }, side: '' }, 'replace')
  return <label className="grid gap-1 text-base"><b>Way in</b>
    <select className="pick min-w-0" value={openingFor(room.now.sceneId).pair?.rounds[0]} disabled={waiting} onChange={e => pick(e.target.value)}>
      {choices.map(p => <option key={p.place} value={p.rounds[0]}>{p.place}</option>)}
    </select>
  </label>
}
