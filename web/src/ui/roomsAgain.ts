import { clock } from './words.ts'

const DAY = 24 * 60 * 60 * 1000
/** New rooms are counted by the day, and the day ends at midnight UTC. This says when that is on the reader's own clock. */
export function roomsAgain(now = Date.now()) {
  const opens = new Date((Math.floor(now / DAY) + 1) * DAY)
  return clock(opens.toISOString()) + (opens.getDate() === new Date(now).getDate() ? '' : ' tomorrow')
}
