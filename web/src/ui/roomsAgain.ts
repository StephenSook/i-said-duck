import { clock } from './words.ts'

const DAY = 24 * 60 * 60 * 1000
/** New rooms are counted by the day, and the day ends at midnight UTC. */
export const dayEnds = (now = Date.now()) => (Math.floor(now / DAY) + 1) * DAY
/** When new rooms open again, on the reader's own clock. Empty once that time has passed. */
export function roomsAgain(opens: number, now = Date.now()) {
  if (now >= opens) return ''
  const at = new Date(opens)
  return clock(at.toISOString()) + (at.getDate() === new Date(now).getDate() ? '' : ' tomorrow')
}
