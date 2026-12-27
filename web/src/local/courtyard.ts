// Only the one-device practice loads this pair. The lobby and opponent picker stay on Pondside.
import maps from '../../../content/made-up/maps.json'
import season from '../../../content/made-up/season/habits.json'
import scenes from '../../../content/made-up/season/scenes.json'
import places from '../../../content/made-up/season/places.json'
import { madeUp, type Content } from '../content.ts'
import { ourTurret } from '../us.ts'

const floor = maps.maps.find(w => w.name === scenes[0]!.scene.map)!
const courtyard = {
  madeUp: season.madeUp, world: { ...floor, places: places['court-1'].map(({ name, at, level }) => ({ name, at, level })) },
  habits: season.habits.filter(h => h.id === ourTurret), scenes, places, recorded: [],
} as unknown as Content

export function practice(habitId?: string | null, sceneId?: string) {
  return (sceneId ? scenes.some(r => r.scene.id === sceneId) : habitId === ourTurret) ? courtyard : madeUp
}
