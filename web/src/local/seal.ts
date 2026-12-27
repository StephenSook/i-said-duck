// The coach's seal, made and checked in the browser from the same bytes as the live room.
import type { Goal, Shown } from '@duck/contracts'
import { sealBytes } from '@duck/contracts/seal'

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
export const secret = (bytes = 16) => hex(crypto.getRandomValues(new Uint8Array(bytes)))
export const sealHash = async (room: string, round: string, wording: string, goals: Goal[], salt: string) =>
  hex(new Uint8Array(await crypto.subtle.digest('SHA-256', sealBytes(room, round, wording, goals, salt) as BufferSource)))
export const sealHolds = async (room: string, s: Shown) => (await sealHash(room, s.id, s.wording, s.goals, s.salt)) === s.sealHash
