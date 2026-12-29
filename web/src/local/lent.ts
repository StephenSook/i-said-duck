import type { World } from '../map/route.ts'

/** The floors of the match room or the saved match session on this page. They come from that room itself. So they are right for a page that
 *  was only let in, and also for one that holds a newer season with other walls. This file is part of every page, so it stays small. */
let from = ''
let worlds: World[] = []
const listeners = new Set<() => void>()
export const lentWorlds = () => worlds
export const lentTo = () => from
export function lend(name: string, floors: World[]) {
  from = floors.length ? name : ''
  worlds = floors
  for (const tell of listeners) tell()
}
export const onLent = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell) } }
/** For the end of the page: somebody without the season can still be looking at a real match. */
export const showsMatch = () => worlds.some(w => !w.madeUp)
