import { expect, it, vi } from 'vitest'
import { connect } from './link.ts'
import { dialLive, liveSeason } from './liveRoom.ts'
import { liveParts, reasonParts } from './words.ts'

vi.mock('../source/index.ts', () => ({ seasonId: 'another-season' }))

it('a page on another season never joins a live room, and offers the made-up season', async () => {
  const opened = vi.fn()
  vi.stubGlobal('WebSocket', opened)
  const link = connect({ roomId: 'room', seatCode: 'code', remember: false, dial: dialLive })
  await Promise.resolve()
  expect(liveSeason).toBe(false)
  expect(link.get()).toMatchObject({ at: 'refused', mismatch: 'sample' })
  expect(opened).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
})

// The same line as `words` in server/src/rules.ts. If that changes, this test and liveParts change with it.
const serverWords = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ' ').split(/\s+/).filter(Boolean)
it.each(['Go-around, now!', "Don't clear/peek it.", 'ここで待つ!', 'Wait (3s) then go.', '...'])('a live page offers the words the server takes: %s', (text) => {
  expect(liveParts(text).map(p => p.key).filter(Boolean)).toEqual(serverWords(text))
  expect(liveParts(text).map(p => p.label).join('')).toBe(text)
  expect(reasonParts(text).map(p => p.label).join('')).toBe(text)
})
