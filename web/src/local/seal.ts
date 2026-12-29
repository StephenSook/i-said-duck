import type { Shown } from '@duck/contracts'
import { sealHash } from './fingerprint.ts'
import { keep, kept } from './keep.ts'
import type { PackedRoom } from './snapshot.ts'
export { sealHash, secret } from './fingerprint.ts'

export const sealHolds = async (room: string, s: Shown) => (await sealHash(room, s.id, s.wording, s.goals, s.salt)) === s.sealHash

// 31^8 = 852,891,037,441 codes. The page still checks the full fingerprint.
export function sealCode(hash: string) {
  const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
  if (!/^[\da-f]{64}$/i.test(hash)) return ''
  let value = parseInt(hash.slice(0, 12), 16)
  let code = ''
  for (let i = 0; i < 8; i++) {
    code = alphabet[value % alphabet.length]! + code
    value = Math.floor(value / alphabet.length)
  }
  return code.slice(0, 4) + ' ' + code.slice(4)
}

type Seal = Pick<Shown, 'id' | 'sealHash'>
const slot = (room: string, round: string) => 'duck-seen-seal-' + JSON.stringify([room, round])

// Keep all the digits behind the code. A reconnect must not replace the first copy.
export function rememberSeal(room: string, round: Seal) {
  const key = slot(room, round.id)
  if (kept(key) === null && sealCode(round.sealHash)) keep(key, round.sealHash)
}

// Solo already saves the pad in this tab. Back can start a fresh attempt at the same round.
function practiceSeal(room: string, round: string) {
  const steps = kept<unknown>('duck-steps')
  if (!Array.isArray(steps)) return null
  for (const id of steps.reverse()) {
    if (typeof id !== 'string') continue
    const pad = kept<{ room: PackedRoom }>('duck-step-' + id)?.room
    if (pad?.id === room && pad.phase === 'drawing' && pad.now?.id === round) return pad.now.sealHash
  }
  return null
}

export function sealMessage(room: string, round: Seal, holds: boolean, { solo = false } = {}) {
  const first = kept<unknown>(slot(room, round.id)) ?? (solo ? practiceSeal(room, round.id) : null)
  const code = sealCode(round.sealHash)
  if (typeof first === 'string' && sealCode(first) !== code)
    return { warning: 'The code changed after you drew. Do not trust this card.' }
  if (!holds || !code || (first !== null && first !== round.sealHash))
    return { warning: 'The answers do not match the seal. Do not trust this card.' }
  return (first ? 'Same code as before anyone drew: ' : 'Code ') + code
}
