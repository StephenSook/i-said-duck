import type { Round } from '@duck/contracts'
import { keep, kept } from './keep.ts'
import { REVEAL_AFTER } from './setup.ts'

// Epoch milliseconds for round timestamps, advancing only with elapsed page time.
export const pageTime = () => Math.floor(performance.timeOrigin + performance.now())

const slot = (room: string, round: Round) => 'duck-seen-wait-' + JSON.stringify([room, round.id, round.sealHash])

export function drawingBegan(room: string, round: Round) {
  keep(slot(room, round), pageTime() + REVEAL_AFTER)
}

// A reload can use this tab's deadline. Only a page without one needs to compare clocks.
export function opensAt(iso: string, seen: number, room?: string, round?: Round) {
  const local = room && round ? kept<number>(slot(room, round)) : null
  const until = local !== null && Number.isFinite(local) ? local : Date.parse(iso)
  return Math.min(until, seen + REVEAL_AFTER)
}
