import { seasonId } from '../source/index.ts'
import { bundled } from '../source/pin.ts'

export const roomSeason = (id: string | null) => roomKind(id) === 'live' ? bundled : seasonId

export function roomKind(id: string | null) {
  if (id && /^[\w-]{22}$/.test(id)) return 'live'
  if (id && /^[\w-]{5}$/.test(id)) return 'practice'
  return null
}
