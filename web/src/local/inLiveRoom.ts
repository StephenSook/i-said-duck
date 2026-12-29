import type { PublicScene, Shown, View } from '@duck/contracts'
import { createContext, useContext, useEffect, useState } from 'react'
import { madeUp, sample } from '../content.ts'
import { fitsMap } from '../ground.ts'
import type { World } from '../map/route.ts'
import type { Guest } from '../source/guest.ts'
import { selected } from '../source/index.ts'
import { keep, kept } from './keep.ts'
import { lend, lentTo, lentWorlds } from './lent.ts'

export const InLiveRoom = createContext(false)

// A lobby has only names. Keep the floors themselves out of the lobby.
const packedMap = (name: string) => name === sample.world.name || name === 'rooftops' || name === 'courtyard'

/** Where a lobby's counts come from, by the floors this page has. Null when it has none, or two that disagree. */
export function lobbySource(map: string): boolean | null {
  const worlds = selected?.data.worlds
  const flags = new Set([...(worlds && Object.hasOwn(worlds, map) ? [worlds[map]!.madeUp] : []), ...(packedMap(map) ? [true] : [])])
  return flags.size === 1 ? [...flags][0]! : null
}

const remembered = (name: string) => 'duck-floors-' + name
/** True when this room or session has a match round and its floors are not here. The last view of a room names no round, so there the page remembers. */
export const needsFloors = (kind: Guest, id: string, scenes: PublicScene[], finished = false) =>
  lentTo() !== kind + id && (scenes.some(s => !s.madeUp) || (finished && kept(remembered(kind + id)) === true))
/** Gets them. If that fails, the page uses the season it holds, or says that it cannot open the round. */
export async function borrowFloors(kind: Guest, id: string, active: () => boolean) {
  keep(remembered(kind + id), true)
  lend('', [])
  try {
    const floors = await (await import('../source/guest.ts')).guestFloors(kind, id)
    if (!floors.length) return 'closed'
    if (active()) lend(kind + id, floors)
  } catch { /* no floors */ }
}
export function giveBackFloors(kind: Guest, id: string) { if (lentTo() === kind + id) lend('', []) }

export function roomFloor(scene: PublicScene, season = selected, extra?: World[]): World | 'loading' | null {
  if (fitsMap(scene, sample.world)) return sample.world
  const own = lentWorlds().find(w => fitsMap(scene, w))
  if (own) return own
  const worlds = season?.data.worlds
  const world = worlds && Object.hasOwn(worlds, scene.map) && worlds[scene.map]
  if (world && fitsMap(scene, world)) return world
  if (!scene.madeUp || !packedMap(scene.map)) return null
  return extra ? extra.find(w => fitsMap(scene, w)) ?? null : 'loading'
}

export function useFloors(scenes: PublicScene[]) {
  const [extra, setExtra] = useState<World[]>()
  const floors = scenes.map(scene => roomFloor(scene, selected, extra))
  const loading = floors.includes('loading')
  useEffect(() => {
    if (loading) void import('../../../content/made-up/maps.json').then(m => setExtra(m.default.maps), () => setExtra([]))
  }, [loading])
  if (floors.includes(null)) return null
  return loading ? 'loading' : floors as World[]
}

export function viewScenes(view: View, last?: Shown) {
  const scenes = view.phase === 'revealed' ? [view.now.scene, view.before?.scene, view.control?.scene]
    : view.phase === 'writing' ? [view.scene, view.before?.scene]
    : 'round' in view ? [view.round.scene] : view.phase === 'finished' ? [last?.scene] : []
  return scenes.filter((s): s is PublicScene => !!s)
}

export function useRoomContent(view: View, seen: Shown[]) {
  const live = useContext(InLiveRoom)
  const floors = useFloors(live ? viewScenes(view, seen.at(-1)) : [])
  if (!floors || floors === 'loading') return floors
  const [world = madeUp.world, before = world, control = world] = floors
  return { world, before, control }
}
