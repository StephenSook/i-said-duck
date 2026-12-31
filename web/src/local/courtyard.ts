// Extra practice floors stay out of the first page and the room lobby.
import choices from '../../../content/made-up/season/choices.json'
import maps from '../../../content/made-up/maps.json'
import season from '../../../content/made-up/season/practice.json'
import scenes from '../../../content/made-up/season/scenes.json'
import places from '../../../content/made-up/season/places.json'
import roof from '../../../content/made-up/season/rooftops.json'
import { selected } from '../source/index.ts'
import { exampleFor, madeUp, type Content } from '../content.ts'
import { ourTurret } from '../us.ts'
import { oldSetup } from './opening.ts'

const floor = maps.maps.find(w => w.name === scenes[0]!.scene.map)!
const courtyard = {
  madeUp: season.madeUp, world: { ...floor, places: places['court-1'].map(({ name, at, level }) => ({ name, at, level })) },
  habits: season.habits.filter(h => h.id === ourTurret), scenes, places, recorded: [],
} as unknown as Content

const rooftops = {
  ...roof, world: maps.maps.find(w => w.name === roof.scenes[0]!.scene.map)!,
  habits: season.habits.filter(h => h.id === roof.scenes[0]!.habitId), recorded: [],
} as unknown as Content

export const examples = selected?.examples ?? [madeUp, rooftops]
export const practiceMaps = selected ? examples : [...examples, courtyard]

// Two teams can share one map. Visit each playable habit once before starting over.
const secondId = selected ? selected.data.secondHabit : choices.secondHabit
export function anotherHabit(current: string, maps = examples, named = maps === examples ? secondId : undefined) {
  const playable = maps.flatMap(c => c.habits.filter(h => c.scenes.some(s => s.habitId === h.id)))
  const first = playable.find(h => h.id === maps[0]?.scenes[0]?.habitId)
  if (!first) return
  const rest = playable.filter(h => h.id !== first.id)
  const second = rest.find(h => h.id === named) ?? rest.find(oldSetup) ?? rest.find(h => h.state === 'dead' && first.state !== 'dead') ?? rest.find(h => h.state !== first.state)
  const order = second ? [first, second, ...rest.filter(h => h !== second)] : [first, ...rest]
  const next = order[(order.findIndex(h => h.id === current) + 1) % order.length]!
  return next.id !== current ? next.id : undefined
}

export function practice(habitId?: string | null, sceneId?: string) {
  return exampleFor(practiceMaps, habitId, sceneId)
}
