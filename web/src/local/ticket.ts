// What the coach's page gets when it opens a room: the same shape the live room hands out.
import type { RoomCreated } from '@duck/contracts'
import { roomKind } from './roomKind.ts'
import { secret } from './seal.ts'

/** No 0, 1, i, l or o, so a code can be read out loud across a table. */
export const LETTERS = '23456789abcdefghjkmnpqrstuvwxyz'
const code = (length: number) => Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => LETTERS[b % LETTERS.length]).join('')

export function openTicket(): RoomCreated {
  const codes = new Set<string>()
  while (codes.size < 6) codes.add(code(4))
  const [screenCode, ...seatCodes] = [...codes] as [string, ...string[]]
  return { roomId: code(5), coachToken: secret(), screenCode, seatCodes }
}

/** The code sits after the #, which a browser never sends to any server. It works once, and the page takes it out of the link after joining. */
export const inviteLink = (page: 'play' | 'screen', roomId: string, seatCode: string, origin = location.origin) => `${origin}/${page}#${roomId}.${seatCode}`

/** Reads a code from a link, or from what somebody typed: "ab2cd x7qk" and "AB2CD-X7QK" both work. */
export function readInvite(text: string, page?: 'play' | 'screen'): { roomId: string; seatCode: string } | null {
  const hash = text.indexOf('#')
  if (page && hash > 0 && text.slice(0, hash).trim()) {
    const path = text.slice(0, hash).trim().replace(/\?.*$/, '').replace(/\/$/, '')
    if (path !== page && !path.endsWith('/' + page)) return null
  }
  const end = text.slice(hash + 1).trim()
  const dotted = /^([\w-]+)\.([\w-]+)$/.exec(end)
  const live = /^([\w-]{22})(?:\s+|\s*-\s*)([\w-]{22})$/.exec(end)
  const practice = /^(\w+)[-\s]+(\w+)$/.exec(end)
  const [, roomId, seatCode] = dotted ?? live ?? practice ?? []
  if (!roomId || !seatCode) return null
  if (roomKind(roomId) === 'live' && /^[\w-]{22}$/.test(seatCode)) return { roomId, seatCode }
  if (roomKind(roomId) === 'practice' && /^\w{4}$/.test(seatCode)) {
    return { roomId: roomId.toLowerCase(), seatCode: seatCode.toLowerCase() }
  }
  return null
}
