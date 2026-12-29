import { gzipSync, gunzipSync } from 'node:zlib'
import type { ClientMsg, Seat } from '@duck/contracts'
import { createElement } from 'react'
import { expect, it, vi } from 'vitest'
import chat from '../../../content/made-up/chat-cases.json'
import openings from '../../../content/made-up/openings.json'
import { cardFor, chatEnding } from '../coach/cards.ts'
import { GOALS } from '../ui/words.ts'
import { ourTurret } from '../us.ts'
import { practice } from './courtyard.ts'
import { inRouter, page } from './recorded.testing.ts'
import { RoundResult } from '../routes/Saved.tsx'
import { roundLink, openRound } from './roundLink.ts'
import { sealHash, secret } from './seal.ts'
import { shareable } from './share.ts'
import { hasOpenPractice, readLink, saveStep, storedStep } from './useSteps.ts'
import { apply, newRoom, recordOf, SEATS, viewFor, type Room } from './room.ts'

const copy = 'Copy a link to this round'
const origin = 'https://duck.example'
const prefix = origin + '/saved?round#1.'

function played(sceneId = 'pond-1', count = 5, words = ['Wait by the gate.', 'Wait for the drone.']) {
  let room = newRoom(practice(null, sceneId), { sceneId, revealAfter: 0 })
  function send(msg: ClientMsg, seat?: Seat) {
    const next = apply(room, seat ?? 'coach', msg, { now: 1000, salt: 'salt', hash: 'hash' })
    if ('refused' in next) throw Error(next.refused.why)
    room = next.room
  }
  for (const wording of words) {
    if (room.shown.length) send({ type: 'next', roundId: room.now.id })
    const roundId = room.now.id
    send({ type: 'seal', roundId, wording, goals: [GOALS[0]!.goal] })
    const { scene } = recordOf(room)
    const place = room.content.places[scene.id]![0]!
    for (const seat of SEATS.slice(0, count)) {
      send({ type: 'lock', roundId, draft: { path: place.routeFrom[seat], endLevel: place.level, leaveAt: seat, stamp: null } }, seat)
    }
    send({ type: 'reveal', roundId })
  }
  send({ type: 'finish', roundId: room.now.id, who: '', when: '', withWhat: room.habitId === ourTurret ? 'Move the turret.' : '', skipIf: '', leftOpen: true })
  return room
}

it('opens one try alone without filling an empty seat', async () => {
  const room = played('pond-1', 1, ['Stay there.'])
  const back = await openRound(await roundLink(room, origin))
  expect(back.shown).toEqual(room.shown)
  const html = inRouter(createElement(RoundResult, { room: back }))
  expect(html).toContain('Round 1')
  expect(html).toContain('/?practice#round=pond-1&amp;step=draw&amp;words=Stay+there.')
  expect(html).toContain('Seat 5: no answer.')
  // The reader of a link did not draw it, and nobody else sat in a seat.
  expect(html).toContain('Answers from one person')
  expect(html).not.toMatch(/Answered by you|Answers from seats/)
  expect(html).not.toContain('Your practice is still here.')
})

it('only offers a link for a finished made-up solo practice', () => {
  const room = played()
  expect(page(room)).toContain(copy)
  expect(page(room, null, true)).not.toContain(copy)
  for (const other of privateRooms(room)) expect(page(other)).not.toContain(copy)
})

function privateRooms(room: Room): Room[] {
  const { content, shown } = room
  return [
    { ...room, passing: true },
    { ...room, seats: room.seats.map(s => ({ ...s, code: 'seat' })) },
    { ...room, recordings: { 'round-1': { people: 5, recordedOn: '2030-01-02', sawRoundBefore: false } } },
    { ...room, content: { ...content, madeUp: false } },
    { ...room, content: { ...content, world: { ...content.world, madeUp: false } } },
    ...shown.map(bad => ({ ...room, shown: shown.map(s => s === bad ? { ...s, scene: { ...s.scene, madeUp: false } } : s) })),
  ]
}

it('offers no link for a season that the site got from its server', async () => {
  const room = played()
  vi.resetModules()
  vi.doMock('../source/index.ts', () => ({ selected: {} }))
  try { expect((await import('./share.ts')).shareable(room)).toBe(false) }
  finally { vi.doUnmock('../source/index.ts'); vi.resetModules() }
})

it('refuses private rooms even when called without the button', async () => {
  const room = played()
  for (const other of [...privateRooms(room), newRoom(room.content)]) await expect(roundLink(other, origin)).rejects.toThrow()
})

it.each(openings.pairs)('keeps both tries, the paths and card for $rounds', async ({ rounds }) => {
  const room = played(rounds[0])
  expect(room.shown.map(s => s.scene.id)).toEqual(rounds)
  for (const s of room.shown) {
    s.salt = secret()
    s.sealHash = await sealHash(room.id, s.id, s.wording, s.goals, s.salt)
    s.sealedAt = new Date().toISOString()
  }
  const link = await roundLink(room, origin)
  expect(link.startsWith(prefix)).toBe(true)
  expect(link.length).toBeLessThanOrEqual(8000)
  console.log(rounds[0], link.length)
  const back = await openRound(link)
  expect(back.shown).toEqual(room.shown)
  expect(viewFor('coach', back)).toEqual(viewFor('coach', room))
})

const linkFor = (data: string) => prefix + gzipSync(data).toString('base64url')
it('counts an old link and leaves no choice in the next link', async () => {
  const read = (link: string) => gunzipSync(Buffer.from(link.slice(prefix.length), 'base64url')).toString()
  const old = JSON.parse(read(await roundLink(played(), origin)))
  for (const s of old.shown) s.reasons = [{ seat: 1, reason: { word: 'wait', basis: 'chose-it', feel: 'guessing' } }]
  const room = played()
  room.shown[0]!.reasons = old.shown[0].reasons
  expect(read(await roundLink(room, origin))).not.toContain('"feel":')
  let replacement = ''
  const back = await openRound(linkFor(JSON.stringify(old)), url => { replacement = url })
  expect(replacement.startsWith(prefix)).toBe(true)
  expect(read(replacement)).not.toContain('"feel":')
  expect((await openRound(replacement)).shown).toEqual(back.shown)
  expect(back.shown.map(s => s.feelCount?.guessing)).toEqual([1, 1])
  expect(read(await roundLink(back, origin))).not.toContain('"feel":')
  expect(inRouter(createElement(RoundResult, { room: back }))).toContain('1 of 5 was guessing. 4 did not say.')
})

it('rejects cut, broken, unknown, newer and oversized links and limits growth before parsing', async () => {
  const link = await roundLink(played(), origin)
  const json = gunzipSync(Buffer.from(link.slice(prefix.length), 'base64url')).toString()
  expect(json).not.toMatch(/"code"|"guesses"|"recordings"/)
  for (const bad of [prefix, link.slice(0, -1), link + '!', link.replace('#1.', '#2.'), link.replace('#1.', '#x.'),
    prefix + 'abc', linkFor('{'), linkFor('null'), linkFor('{}'), prefix + 'a'.repeat(8000)]) {
    await expect(openRound(bad)).rejects.toThrow()
  }
  const padded = linkFor(json.padEnd(256 * 1024))
  expect(padded.length).toBeLessThan(8000)
  await expect(openRound(padded)).rejects.toThrow(/large/i)
  const room = played()
  await expect(roundLink(room, 'https://' + 'a'.repeat(8000) + '.example')).rejects.toThrow(/8,000/)
})

it('checks every shown round and rejects unknown fields and unfinished cards', async () => {
  const link = await roundLink(played(), origin)
  const json = gunzipSync(Buffer.from(link.slice(prefix.length), 'base64url')).toString()
  const sample = JSON.parse(json)
  for (const patch of [{ extra: true }, { version: 900 }, { madeUp: false }, { habitId: 'missing' },
    { card: null }, { card: { ...sample.card, when: 7 } }, { shown: [] }]) {
    await expect(openRound(linkFor(JSON.stringify({ ...sample, ...patch })))).rejects.toThrow()
  }
  for (const index of [0, 1]) {
    const s = sample.shown[index]
    for (const patch of [{ wording: 42 }, { scene: { ...s.scene, id: 'missing' } }, { scene: { ...s.scene, madeUp: false } },
      { habit: {} }, { reading: null }, { reasons: [{ seat: 1, reason: { word: 'missing', basis: 'chose-it' } }] },
      { answers: [{ ...s.answers[0], path: [] }] }, { answers: [s.answers[0], s.answers[0]] }, { coachReading: [6] }]) {
      const data = JSON.parse(json)
      Object.assign(data.shown[index], patch)
      await expect(openRound(linkFor(JSON.stringify(data)))).rejects.toThrow()
    }
  }
})

it('keeps a separate draft and shows only the shared answers, escaped words and a fresh try', async () => {
  const data = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, text: string) => data.set(key, text),
    removeItem: (key: string) => data.delete(key),
  })
  try {
    const sent = played('pond-1', 1, ['Go <b>now</b>.', 'Wait at the gate.'])
    const link = await roundLink(sent, origin)
    expect(hasOpenPractice()).toBe(false)
    const room = newRoom(sent.content)
    expect(saveStep('draft', { room, side: '' })).toBe(true)
    expect(hasOpenPractice()).toBe(true)
    data.set('duck-source', 'other-season')
    const before = new Map(data)
    vi.resetModules()
    vi.stubGlobal('window', { location: new URL(link) })
    await import('../source/index.ts')
    const back = await openRound(link)
    const html = inRouter(createElement(RoundResult, { room: back }))
    expect(html).toContain('Your practice is still here.')
    expect(html).toContain('Go &lt;b&gt;now&lt;/b&gt;.')
    expect(html).toContain('Seat 2: no answer.')
    expect(html).toContain('Before')
    expect(html).toContain('After')
    expect(html).toContain('The card')
    expect(html).toContain('Try it yourself')
    expect(html).toContain('target="_blank"')
    expect(html).not.toMatch(/<button|<textarea|<input|<select|<b>now/)
    expect(data).toEqual(before)
    expect(storedStep('draft')?.room.id).toBe(room.id)
    expect(inRouter(createElement(RoundResult, { room: null }))).toContain('This round link does not work.')
  } finally { vi.unstubAllGlobals() }
})

it('copies the same short ending as both phones, without a result or room in the link', () => {
  expect(chat.madeUp && chat.cases.length >= 3).toBe(true)
  for (const row of chat.cases) {
    const room = { ...played(row.scene, 1, [row.words]), passing: !row.solo }
    const shown = room.shown[0]!
    const card = cardFor(shown, 'Wait.', shareable(room) ? shown.wording : undefined)
    const ending = chatEnding(card, chat.origin)
    expect(ending).toBe(['', ...row.ending].join('\n'))
    if (row.solo) {
      const url = new URL(ending.split('Try it yourself: ')[1]!)
      expect(readLink(url.hash)).toMatchObject({ round: row.scene, words: row.words, step: 'draw' })
    }
    const empty = cardFor({ ...shown, habit: { ...shown.habit, boxes: [] } }, 'Wait.')
    expect(chatEnding(empty, chat.origin)).toBe('')
  }
})
