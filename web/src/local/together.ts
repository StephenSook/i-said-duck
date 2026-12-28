import type { Seat, View } from '@duck/contracts'
import { parseClientMsg } from '@duck/contracts/parse'
import { madeUp } from '../content.ts'
import { seasonId } from '../source/index.ts'
import { forgetMatching, keep, kept } from './keep.ts'
import { packRoom, unpackRoom, type PackedRoom } from './pack.ts'
import { apply, newRoom, SEATS, type Room } from './room.ts'
import type { Side } from './useSteps.ts'

const slot = 'duck-together'
export type Turn = { seat: Seat; withCoach: boolean; demo: boolean; side: Side }
export const firstTurn: Turn = { seat: 1, withCoach: false, demo: false, side: '' }
type Saved = { season: string; room: PackedRoom; turn: Turn; pastGuess: Seat[] }

/** Wait for the host to accept the arrow. A refused lock never opens the round. */
export function demoReveal(demo: boolean, view: View) {
  return demo && view.phase === 'coach-waiting' && view.lockedCount === SEATS.length ? view.round.id : null
}

export function saveTogether(room: Room, turn: Turn) {
  // Keep the step after a guess, never the guess itself.
  const pastGuess = room.now.guesses.map(g => g.seat)
  const saved = keep(slot, { season: seasonId, room: packRoom(room), turn, pastGuess })
  if (!saved) keep(slot, null) // A full tab must not reopen an older turn.
  return saved
}

function restore({ season, room: packed, turn, pastGuess }: Saved) {
  if (season !== seasonId) throw Error('Different season')
  const room = unpackRoom(packed, madeUp)
  const { phase, now } = room
  const { seat, demo, withCoach, side } = turn
  const answered = now.answers.map(a => a.seat)
  const said = now.reasons.map(r => r.seat)
  if (!/^together-[a-f0-9-]+$/.test(room.id) || phase === 'lobby' || room.revealAfter !== 0 ||
    !['first', 'same-words', 'new-words'].includes(now.kind) ||
    typeof now.wording !== 'string' || typeof now.salt !== 'string' ||
    (phase === 'writing' && (answered.length || now.wording || now.goals.length)) ||
    (phase === 'drawing' && (!now.wording.trim() || !now.goals.length))) throw Error('Invalid round')

  if (!SEATS.includes(seat) || typeof demo !== 'boolean' || typeof withCoach !== 'boolean' ||
    (withCoach && (demo || phase !== 'drawing' || !answered.length)) ||
    !['', 'compare', 'last'].includes(side) || (side && phase !== 'revealed') ||
    (side === 'compare' && room.shown.length < 2) ||
    (phase === 'drawing' && !demo && answered.some(s => s !== seat && !said.includes(s))) ||
    !Array.isArray(pastGuess) || pastGuess.some(s => !said.includes(s)) ||
    new Set(said).size !== said.length || new Set(pastGuess).size !== pastGuess.length) throw Error('Invalid turn')

  // The coach view checked by unpackRoom only has counts. Check the locks as the room would.
  const empty: Room = { ...room, phase: 'drawing', now: { ...now, answers: [] } }
  for (const { seat, roundId, ...draft } of now.answers) {
    if ('refused' in apply(empty, seat, { type: 'lock', roundId, draft }, { now: now.sealedAt })) throw Error('Invalid arrow')
  }
  for (const { seat, reason } of now.reasons) {
    const msg = parseClientMsg({ type: 'reason', roundId: now.id, reason })
    if ('refused' in apply({ ...room, phase: 'drawing' }, seat, msg, { now: now.sealedAt })) throw Error('Invalid reason')
  }
  now.guesses = pastGuess.map(seat => ({ seat, draft: null }))
  return room
}

export function readTogether(reload: boolean) {
  const old = reload ? kept<Saved | false>(slot, false) : null
  if (old) {
    try { return { room: restore(old), turn: old.turn, resumed: true, notice: '' } }
    catch { /* Start again without opening any of the old screens. */ }
  }
  const room = newRoom(madeUp, { id: 'together-' + crypto.randomUUID(), revealAfter: 0 })
  const notice = old === null ? '' : 'We started a new round because we could not open the saved one.'
  return { room, turn: firstTurn, resumed: false, notice }
}

export function prepareTogether({ room, turn, resumed }: ReturnType<typeof readTogether>) {
  // The forms keep their own drafts. A reload must never put a drawing back on a shared pad.
  forgetMatching(resumed ? /^duck-(draft|seen)-together-/ : /^duck-(draft|seen|words|line)-together-/)
  if (room.shown.length) keep(`duck-seen-${room.id}-coach-${seasonId}`, room.shown)
  return saveTogether(room, turn)
}
