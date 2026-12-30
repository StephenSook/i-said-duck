// The floors of a match room or a saved match session. Only those two pages load this file.
import type { PublicScene } from '@duck/contracts'
import type { Guest } from '../source/guest.ts'
import { keep, kept } from './keep.ts'
import { lend, lentTo } from './lent.ts'

const remembered = (name: string) => 'duck-floors-' + name
/** True when this room or session has a match round and its floors are not here. The last view of a room names no round, so there the page remembers. */
export const needsFloors = (kind: Guest, id: string, scenes: PublicScene[], finished = false) =>
  lentTo() !== kind + id && (scenes.some(s => !s.madeUp) || (finished && kept(remembered(kind + id)) === true))
// The page that asked last. Floors that come for a page that was left must not touch the ones of the page after it.
let holder = ''
let asked = 0
/** Gets them. If that fails, the page uses the season it holds, or says that it cannot open the round. */
export async function borrowFloors(kind: Guest, id: string) {
  const mine = ++asked
  holder = kind + id
  // Written first, so the cleanup in matchEnd.ts also finds a room whose floors never came.
  keep(remembered(kind + id), true)
  lend('', [])
  try {
    const floors = await (await import('../source/guest.ts')).guestFloors(kind, id)
    if (mine === asked) lend(kind + id, floors)
  } catch { /* no floors */ }
}
/** Call this when the page closes. It also stops a request that is still on its way. */
export function giveBackFloors(kind: Guest, id: string) {
  if (holder !== kind + id) return
  holder = ''
  asked++
  lend('', [])
}
