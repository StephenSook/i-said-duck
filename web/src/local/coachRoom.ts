import { keep, kept } from './keep.ts'
import { forgetCoach, recentCoach, requestLiveTicket, storeCoach } from './liveTicket.ts'
import { roomSeason } from './roomKind.ts'
import { openTicket } from './ticket.ts'

const back = 'duck-back-to-real'

export function roundChoice(room: string, sources: (boolean | null)[]) {
  if (!sources.length || kept('duck-lobby-joined') === room) return null
  if (sources.every(source => source === false)) return 'made-up'
  // The explicit request tells us the source even if a map name is shared.
  return kept(back) === room ? 'real' : null
}

/** Only a fresh start can fall back to practice. A retry or a switch keeps the current room. */
export async function openCoachRoom(signal: AbortSignal, { madeUp, stay }: { madeUp: boolean; stay: boolean }, onLimit: () => void) {
  const reply = await requestLiveTicket(signal, madeUp, onLimit)
  if (signal.aborted || (!reply && stay)) return null
  if (!reply) {
    const ticket = openTicket()
    const saved = keep(`duck-coach-${ticket.roomId}`, { ...ticket, season: roomSeason(ticket.roomId) })
    return { ticket, saved, live: false }
  }
  const previous = recentCoach()
  if (previous) forgetCoach(previous.roomId)
  keep(back, stay && madeUp ? reply.roomId : null)
  return { ticket: reply, saved: storeCoach(reply), live: true }
}
