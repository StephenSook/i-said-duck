import { expect, it, vi } from 'vitest'
import { madeUp } from '../content.ts'
import { newRoom } from './room.ts'
import { saveStep } from './useSteps.ts'
import { GOALS } from '../ui/words.ts'
import { rememberSeal, sealCode, sealHash, sealMessage } from './seal.ts'

it('prints two groups of four clear characters, including leading places', () => {
  expect(sealCode('0'.repeat(64))).toBe('2222 2222')
  for (let i = 0; i < 256; i++) {
    const hash = i.toString(16).padStart(2, '0').repeat(32)
    expect(sealCode(hash)).toMatch(/^[2-9A-HJKM-NP-Z]{4} [2-9A-HJKM-NP-Z]{4}$/)
  }
})

it('uses only the saved drawing step for a solo comparison', () => {
  const data = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  })
  try {
    const room = newRoom(madeUp)
    room.now.sealHash = 'a'.repeat(64)
    const code = sealCode(room.now.sealHash)
    expect(saveStep('reveal', { room: { ...room, phase: 'revealed' }, side: '' })).toBe(true)
    expect(sealMessage(room.id, room.now, true, { solo: true })).toBe('Code ' + code)
    expect(saveStep('pad', { room: { ...room, phase: 'drawing' }, side: '' })).toBe(true)
    expect(sealMessage(room.id, room.now, true, { solo: true })).toBe('Same code as before anyone drew: ' + code)
  } finally { vi.unstubAllGlobals() }
})

it('changes the displayed code when only the salt changes', async () => {
  const code = async (salt: string) => sealCode(await sealHash('made-up', 'round-1', 'Wait here.', [GOALS[0]!.goal], salt))
  const first = await code('ab'.repeat(16))
  expect(await code('ab'.repeat(16))).toBe(first)
  expect(await code('cd'.repeat(16))).not.toBe(first)
})

it('keeps the first fingerprint through reconnects and checks more than the short code', () => {
  const room = 'made-up'
  const round = { id: 'round-1', sealHash: 'a'.repeat(64) }
  const changed = { ...round, sealHash: 'b'.repeat(64) }
  const code = sealCode(round.sealHash)
  expect(sealMessage(room, round, true)).toBe('Code ' + code)
  rememberSeal(room, round)
  rememberSeal(room, changed)
  expect(sealMessage(room, round, true)).toBe('Same code as before anyone drew: ' + code)
  expect(sealMessage(room, { ...round, id: 'round-2' }, true)).toBe('Code ' + code)
  expect(sealMessage('other', round, true)).toBe('Code ' + code)
  for (const holds of [true, false]) {
    expect(sealMessage(room, changed, holds)).toEqual({ warning: 'The code changed after you drew. Do not trust this card.' })
  }
  const failed = { warning: 'The answers do not match the seal. Do not trust this card.' }
  expect(sealMessage(room, round, false)).toEqual(failed)
  const other = { ...round, sealHash: 'a'.repeat(63) + 'b' }
  expect(sealCode(other.sealHash)).toBe(code)
  expect(sealMessage(room, other, true)).toEqual(failed)
})
