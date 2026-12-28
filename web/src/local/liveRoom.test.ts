import { offers } from '@duck/contracts/words'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- render the buttons without a browser
import { Why } from '../draw/Why.tsx'
import { InLiveRoom } from './inLiveRoom.ts'
import samples from '../../../content/made-up/reason-words.json'
import { expect, it, vi } from 'vitest'
import { connect } from './link.ts'
import { dialLive, liveSeason, nameLastRound } from './liveRoom.ts'
import { liveParts, reasonParts, words } from './words.ts'

vi.mock('../source/index.ts', () => ({ seasonId: 'another-season', selected: undefined }))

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

it.each([true, false])('shows just one usable button for repeated words, live = %s', live => {
  const round = { wording: 'a'.repeat(139) + '-b Go-around, GO-AROUND!' }
  const form = createElement(Why, { round, busy: false, onSay() {} })
  const html = renderToStaticMarkup(createElement(InLiveRoom.Provider, { value: live }, form))
  expect(html.match(/class="word"/g)).toHaveLength(1)
  expect(html).toContain('>Go-around,</button>')
  expect(html).toMatch(/I took it this way<\/button>[^>]*>I thought the words meant this\./)
  expect(html).toMatch(/I chose this<\/button>[^>]*>I picked the move myself\./)
})

it.each(samples.cases)('offers only keys the room takes for $sentence', ({ sentence, keys, flexible, words: comparison }) => {
  expect(samples.madeUp).toBe(true)
  expect(words(sentence)).toEqual(comparison)
  for (const parts of [liveParts(sentence), reasonParts(sentence)]) {
    expect(parts.map(p => p.label).join('')).toBe(sentence)
    const offered = [...new Set(parts.map(p => p.key).filter(Boolean))]
    if (flexible) expect(offered.length).toBeGreaterThan(0)
    else expect(offered).toEqual(keys)
    for (const key of offered) {
      expect(offers(sentence, key)).toBe(true)
      expect(sentence.toLowerCase()).toContain(key)
    }
  }
})

it('names the last round only when this page saw it on the same connection', () => {
  const talk = (roomId: string) => {
    const got: (string | undefined)[] = []
    const heard = nameLastRound(roomId, {
      open() {}, lost() {}, mismatch() {},
      message: msg => { if (msg.type === 'view' && msg.view.phase === 'finished') got.push((msg.view as { roundId?: string }).roundId) },
    } as Parameters<typeof nameLastRound>[1])
    const view = (view: object) => heard.message({ type: 'view', view } as Parameters<typeof heard.message>[0])
    return { got, heard, view }
  }
  const whole = talk('whole')
  whole.heard.open()
  whole.view({ phase: 'revealed', now: { id: 'r1' } })
  whole.view({ phase: 'writing' })
  whole.view({ phase: 'revealed', now: { id: 'r2' } })
  whole.view({ phase: 'finished' })
  expect(whole.got).toEqual(['r2'])
  // A reload of the finished page.
  const again = talk('whole')
  again.heard.open()
  again.view({ phase: 'finished' })
  expect(again.got).toEqual(['r2'])
  // The line dropped after round one, and the room moved on.
  const gap = talk('gap')
  gap.heard.open()
  gap.view({ phase: 'revealed', now: { id: 'r1' } })
  gap.heard.open()
  gap.view({ phase: 'finished' })
  expect(gap.got).toEqual([undefined])
})
