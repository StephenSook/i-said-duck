import { expect, it } from 'vitest'
import { LETTERS, inviteLink, openTicket, readInvite } from './ticket.ts'

it('codes have no letters that look alike, and never repeat inside a room', () => {
  expect(LETTERS).not.toMatch(/[01ilo]/)
  for (let i = 0; i < 200; i++) {
    const t = openTicket()
    expect(new Set([t.screenCode, ...t.seatCodes]).size).toBe(6)
    for (const c of [t.roomId, t.screenCode, ...t.seatCodes]) expect([...c].every((l) => LETTERS.includes(l))).toBe(true)
  }
})
it('reads a code from the link, or from what somebody typed', () => {
  const link = inviteLink('play', 'ab2cd', 'x7qk', 'https://example.test')
  expect(link).toBe('https://example.test/play#ab2cd.x7qk')
  for (const text of [link, '#ab2cd.x7qk', 'ab2cd.x7qk', 'AB2CD-X7QK', ' ab2cd x7qk ', 'ab2cd - x7qk']) expect(readInvite(text)).toEqual({ roomId: 'ab2cd', seatCode: 'x7qk' })
  for (const text of ['', '#', 'ab2cd', 'https://example.test/play']) expect(readInvite(text)).toBeNull()
})
it('a longer code from the live room reads the same way', () => {
  expect(readInvite('#Zk3-9aP_q.T0x-_8Yw')).toEqual({ roomId: 'Zk3-9aP_q', seatCode: 'T0x-_8Yw' })
})
