import type { ClientMsg, View } from '@duck/contracts'
import { expect, it } from 'vitest'
import { connect, type Heard } from './link.ts'
import { parseServerMsg } from '@duck/contracts/parse'
import { readFileSync } from 'node:fs'

function drawing(locked = false) {
  const name = locked ? 'view-drawing-locked' : 'view-drawing'
  const file = new URL(`../../../contracts/fixtures/server/${name}.json`, import.meta.url)
  const page = parseServerMsg(JSON.parse(readFileSync(file, 'utf8')).msg)
  if (page.type !== 'view' || page.view.phase !== 'drawing') throw Error('Expected a drawing')
  return page.view
}

function line() {
  const sent: ClientMsg[] = []
  let events!: Heard
  const link = connect({
    roomId: 'made-up', token: 'made-up', remember: false,
    dial: (_, heard) => {
      events = heard
      return { close() {}, send(msg) { if (msg.type !== 'hello') sent.push(msg) } }
    },
  })
  const greet = (role: 3 | 4 | 'coach' = 3) => {
    events.open()
    events.message({ type: 'welcome', role, token: 'made-up' })
  }
  return { sent, events, link, greet }
}

it.each(['lost', 'saved', 'refused', 'answered', 'new round', 'moved on', 'newer lock', 'other seat'])('a sent lock on return: %s', scenario => {
  const { sent, events, link, greet } = line()
  const page = { type: 'view' as const, view: drawing() }
  const lock = { type: 'lock' as const, roundId: page.view.round.id, draft: {
    path: [{ x: 2, y: 6 }], leaveAt: 0, stamp: null, endLevel: 0, hold: true as const,
  } }
  const newer = { ...lock, draft: { path: [{ x: 2, y: 6 }, { x: 3, y: 6 }], leaveAt: 0, stamp: null, endLevel: 0 } }
  greet()
  events.message(page)
  link.send(lock)
  if (scenario === 'refused') events.message({ type: 'refused', field: 'draft', why: 'Too short.', fix: 'Draw again.' })
  if (scenario === 'answered') events.message(page)
  events.lost('left')
  if (scenario === 'newer lock') link.send(newer)
  greet(scenario === 'other seat' ? 4 : 3)
  expect(sent).toEqual([lock])
  const next = drawing(scenario === 'saved')
  if (scenario === 'new round') next.round.id = 'made-up-round-2'
  if (scenario === 'moved on') events.message({ type: 'view', view: { phase: 'waiting-for-coach' } })
  else events.message({ type: 'view', view: next })
  const expected = scenario === 'lost' ? [lock, lock] : scenario === 'newer lock' ? [lock, newer] : [lock]
  expect(sent).toEqual(expected)
  expect(link.get().waiting).toBe(expected.length === 2)
  if (scenario === 'newer lock') events.message(page)
  events.lost('left')
  greet()
  events.message(page)
  expect(sent).toEqual(expected)
})

it.each(['a'.repeat(139) + '-b', '...', '\u0301'])('keeps a sentence with no buttons on the coach page: %s', wording => {
  const { sent, events, link, greet } = line()
  greet('coach')
  events.message({ type: 'view', view: { phase: 'waiting-for-coach' } })
  const seal: ClientMsg = { type: 'seal', roundId: 'made-up', wording, goals: [{ who: 'one', how: 'clear-with-ability', grade: 'best' }] }
  link.send(seal)
  expect(sent).toEqual([])
  expect(link.get().fault).toBeTruthy()
  const fixed = { ...seal, wording: wording + ' Go!' }
  link.send(fixed)
  expect(sent).toEqual([fixed])
})

it('keeps a lock that misses a closing wire and sends it once after the next greeting view', () => {
  const sent: ClientMsg[] = []
  let wireClosing = false
  let events!: Heard
  const link = connect({
    roomId: 'ab2cd', token: 'test-key', remember: false,
    dial: (_id, heard) => {
      events = heard
      return { close() {}, send(msg) {
        if (wireClosing) return false
        sent.push(msg)
      } }
    },
  })
  const view: View = { phase: 'waiting-for-coach' }
  const welcome = () => events.message({ type: 'welcome', role: 1, token: 'test-key' })
  const show = () => events.message({ type: 'view', view })
  const lock: ClientMsg = { type: 'lock', roundId: 'made-up', draft: { path: [{ x: 1, y: 1 }], leaveAt: 0, stamp: null, endLevel: 0 } }
  events.open()
  welcome()
  show()
  wireClosing = true
  link.send(lock)
  expect(link.get()).toMatchObject({ held: true, waiting: false })
  events.lost('left')
  wireClosing = false
  events.open()
  welcome()
  expect(sent).not.toContainEqual(lock)
  wireClosing = true
  show()
  expect(link.get()).toMatchObject({ held: true, waiting: false })
  events.lost('left')
  wireClosing = false
  events.open()
  welcome()
  show()
  expect(link.get()).toMatchObject({ held: false, waiting: true })
  show()
  events.lost('left')
  events.open()
  welcome()
  show()
  expect(sent.filter(msg => msg.type === 'lock')).toEqual([lock])
})
