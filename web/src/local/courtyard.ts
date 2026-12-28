// Extra practice floors stay out of the first page and the room lobby.
import maps from '../../../content/made-up/maps.json'
import season from '../../../content/made-up/season/habits.json'
import scenes from '../../../content/made-up/season/scenes.json'
import places from '../../../content/made-up/season/places.json'
import roof from '../../../content/made-up/season/rooftops.json'
import { selected } from '../source/index.ts'
import { exampleFor, madeUp, type Content } from '../content.ts'
import { ourTurret } from '../us.ts'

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
const all = selected ? examples : [...examples, courtyard]

export function practice(habitId?: string | null, sceneId?: string) {
  return exampleFor(all, habitId, sceneId)
}
