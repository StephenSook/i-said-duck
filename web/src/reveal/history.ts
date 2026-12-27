import type { Shown } from '@duck/contracts'
import { kept } from '../local/keep.ts'
import type { PackedRoom } from '../local/pack.ts'
import { seasonId } from '../source/index.ts'

// A comparison can skip attempts. Use the current practice step or coach history only
// when the lock matches this exact round. Missing history is not a first visit.
export function seenEarlier(shown: Shown, compared: Shown[], roomId?: string): boolean | undefined {
  if (shown.kind === 'first') return false
  const earlier = (rounds: Pick<Shown, 'id' | 'scene' | 'sealHash'>[]) => {
    const i = rounds.findIndex(s => s?.id === shown.id && s.sealHash === shown.sealHash)
    if (i < 0) return undefined
    return rounds.slice(0, i).some(s => s?.scene?.id === shown.scene.id)
  }
  if (earlier(compared)) return true
  const step = typeof history !== 'undefined' && history.state?.usr?.step
  if (step) {
    const room = kept<{ room: PackedRoom }>(`duck-step-${step}`)?.room
    if (Array.isArray(room?.shown) && (!roomId || room.id === roomId)) return earlier(room.shown)
  }
  if (roomId) {
    const rounds = kept<Shown[]>(`duck-seen-${roomId}-coach-${seasonId}`)
    if (Array.isArray(rounds)) return earlier(rounds)
  }
  return undefined
}
