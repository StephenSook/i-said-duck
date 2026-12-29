import { offers } from '@duck/contracts/words'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- render the buttons without a browser
import { Why } from '../draw/Why.tsx'
import { InLiveRoom } from './inLiveRoom.ts'
import samples from '../../../content/made-up/reason-words.json'
import { expect, it, vi } from 'vitest'
import { sample } from '../content.ts'
import { placesFor } from '../ground.ts'
import { dialRoom } from '../net/dial.ts'
import { connect } from './link.ts'
import { dialLive, nameLastRound } from './liveRoom.ts'
import { liveParts, reasonParts, words } from './words.ts'

vi.mock('../source/index.ts', () => ({ seasonId: 'another-season', selected: undefined }))

vi.mock('../net/dial.ts', () => ({ dialRoom: vi.fn(() => ({ send: vi.fn(), close: vi.fn() })) }))

it('a live seat on another season uses the room map and refuses an unknown map', () => {
  const id = 'r'.repeat(22)
  const link = connect({ roomId: id, seatCode: 'code', remember: false, dial: dialLive })
  expect(dialRoom).toHaveBeenCalledOnce()
  const heard = vi.mocked(dialRoom).mock.calls[0]![1]
  const scene = sample.scenes[0]!.scene
  const send = (map: string) => heard.message({ type: 'view', view: {
    phase: 'drawing', round: { scene: { ...scene, map } }, mine: null, myReason: null,
  } } as Parameters<typeof heard.message>[0])
  send(scene.map)
  expect(link.get().view?.phase).toBe('drawing')
  send('Unknown')
  expect(link.get()).toMatchObject({ at: 'refused', mismatch: 'sample', view: null })
  link.close()
})

it('a familiar scene id cannot borrow walks for another map or other starts', () => {
  const scene = structuredClone(sample.scenes[0]!.scene)
  expect(placesFor({ ...scene, map: 'Missing' })).toBeNull()
  scene.players[0]!.x++
  expect(placesFor(scene)![0]!.routeFrom[1][0]!.x).toBe(scene.players[0]!.x)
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
