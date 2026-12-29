import type { World } from '../map/route.ts'
import { checkFloors } from './fields.ts'
import { read } from './read.ts'
import { checkWorlds } from './season.ts'

export type Guest = 'room' | 'saved'
/** The floors of a match room or a saved match session, for a page that was let into it but does not hold the season. The server gives such a page
 *  the floors and nothing else. */
export async function guestFloors(kind: Guest, id: string): Promise<World[]> {
  const signal = AbortSignal.timeout(8000)
  const said = await fetch(`/solo/now?${kind}=${id}`, { signal, cache: 'no-store', referrerPolicy: 'no-referrer' })
  const { address } = await said.json() as { address: string | null }
  const folder = `${kind}-${id}`
  if (address !== `/solo/${folder}/`) return []
  const [world, maps] = await Promise.all(['world', 'maps'].map(name => read(new URL(address + name + '.json', location.origin), folder, signal)))
  const files = { world, maps }
  checkFloors(files)
  return checkWorlds([files.world, ...files.maps.maps])
}
