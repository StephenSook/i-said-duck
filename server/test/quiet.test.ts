// Two rooms that differ only in what must stay secret. Whatever anybody outside can ask, both must answer in the same words.
// So a refusal cannot give anything away, however it puts it. `server/plants/list.ts` has the leaks that got past the tests before this file.
import { env } from 'cloudflare:workers'
import type { ClientMsg, Reason, RoomCreated, Seat, SessionCreated } from '@duck/contracts'
import { expect, it } from 'vitest'
import { GOALS, Phone, SEATS, type Table, WORDS, arrow, lock, makeRoom, sitDown, startRound, web } from './help.ts'

const round = { roundId: 'round-1' }
const bad: ClientMsg[] = [
  { type: 'hello', token: 'x'.repeat(22) }, { type: 'hello', seatCode: 'x'.repeat(22) },
  { type: 'pick', habitId: 'nothing' }, { type: 'seal', ...round, wording: WORDS, goals: GOALS }, { type: 'reveal', ...round }, { type: 'next', ...round },
  { type: 'coach-reading', ...round, coachReading: [1] }, { type: 'finish', ...round, who: 'a', withWhat: 'b', when: 'c', skipIf: 'd', leftOpen: false },
  { type: 'reason', ...round, reason: { word: 'nowhere', basis: 'chose-it' } }, { type: 'reason', roundId: 'round-9', reason: { word: 'clear', basis: 'chose-it' } },
  { type: 'lock', ...round, draft: arrow(5, { path: [] }) }, { type: 'lock', roundId: 'round-9', draft: arrow(5) },
  { type: 'guess', ...round, aboutSeat: 1, draft: arrow(1) }, { type: 'skip-guess', roundId: 'round-9' }, { type: 'skip-guess', ...round },
]
const post = (path: string, key: string, body: unknown) => web(path, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify(body) })
/** The status and the words, without the keys that differ because each room has its own. */
const said = async (reply: Response, own: string[]) => own.reduce((text, key) => text.replaceAll(key, 'KEY'), `${reply.status} ${await reply.text()}`)

/** Seat 4 has locked in both rooms and seat 5 in neither. How many others have, what they drew and why is the secret. */
async function drawing(others: Seat[], reason: Reason): Promise<Table> {
  const t = await sitDown()
  await startRound(t)
  for (const seat of [...others, 4] as Seat[]) await lock(t, seat, { leaveAt: others.length })
  for (const seat of others) await t.players[seat - 1]!.ask({ type: 'reason', ...round, reason })
  // Two of the three others guess about a teammate, or the only one skips.
  for (const seat of others.slice(0, 2)) await t.players[seat - 1]!.ask(others.length > 1 ? { type: 'guess', ...round, aboutSeat: seat % 5 + 1 as Seat, draft: arrow(seat % 5 + 1 as Seat) } : { type: 'skip-guess', ...round })
  return t
}

async function everyRefusal(t: Table): Promise<string[]> {
  const heard: string[] = []
  const stranger = await Phone.open(t.room.roomId)
  for (const [name, phone] of [['stranger', stranger], ['screen', t.screen], ['seat 4', t.players[3]!], ['seat 5', t.players[4]!]] as const) {
    // One burst. A question at a time would meet the room's limit on messages.
    await phone.sync()
    for (const msg of bad) phone.send(msg)
    const got = (await phone.sync()).filter((m) => m.type === 'refused' || name === 'stranger')
    expect(got.length).toBeGreaterThanOrEqual(bad.length - (name === 'seat 4' ? 2 : 1)) // a second hello with a wrong key is one of them, and seat 4 has locked, so it may skip its guess
    heard.push(...got.map((m) => `${name}: ${JSON.stringify(m)}`))
  }
  const { roomId, coachToken, screenCode } = t.room
  for (const path of [`/api/rooms/${roomId}`, `/api/rooms/${roomId}/socket`, '/api/health', `/api/sessions/${roomId}`]) heard.push(`${path.replace(roomId, 'KEY')}: ${await said(await web(path), [roomId])}`)
  // Before the reveal not even the coach may see an arrow.
  for (const key of [coachToken, screenCode, t.players[4]!.token]) heard.push(`save: ${await said(await post('/api/sessions', key, { roomId }), [roomId])}`)
  return heard
}

it('in the lobby only the coach gets the unused seat codes and the habits', async () => {
  const room = await makeRoom()
  const open = async (key: { seatCode: string } | { token: string }) => (await Phone.join(room.roomId, key)).heard
  const [coach, screen, player] = [await open({ token: room.coachToken }), await open({ seatCode: room.screenCode }), await open({ seatCode: room.seatCodes[0]! })]
  for (const code of room.seatCodes.slice(1)) {
    expect(coach.join()).toContain(code)
    for (const heard of [screen, player]) expect(heard.join()).not.toContain(code)
  }
  for (const heard of [screen, player]) expect(JSON.parse(heard.at(-1)!).view).toMatchObject({ phase: 'lobby', habits: null })
})

it('no refusal depends on what the others did', async () => {
  const ask = async (others: Seat[], reason: Reason) => everyRefusal(await drawing(others, reason))
  const [one, two] = await Promise.all([ask([1], { word: 'low', basis: 'chose-it', feel: 'sure' }), ask([1, 2, 3], { word: 'clear', basis: 'took-it-this-way', feel: 'guessing' })])
  expect(two).toEqual(one)
})

async function savedRoom() {
  const t = await sitDown()
  await startRound(t)
  for (const seat of SEATS) await lock(t, seat)
  await t.coach.ask({ type: 'reveal', ...round })
  await t.coach.ask({ type: 'finish', ...round, who: 'Seat 1', withWhat: 'a drone', when: 'now', skipIf: 'it is gone', leftOpen: true })
  return { t, made: await (await post('/api/sessions', t.room.coachToken, { roomId: t.room.roomId })).json() as SessionCreated }
}

it('no refusal about a saved session depends on what is hidden in it', async () => {
  const ask = async ({ made }: Awaited<ReturnType<typeof savedRoom>>) => {
    const at = `/api/sessions/${made.id}`
    const drafts = [arrow(1, { path: [] }), arrow(1, { path: arrow(1).path.slice(0, 1) }), arrow(1, { leaveAt: 18.9 }), arrow(1, { path: [{ x: 1, y: 1 }, { x: 4, y: 1 }] })]
    const replies = [await web(at, { method: 'DELETE' }), await web(at, { method: 'DELETE', headers: { authorization: `Bearer ${'x'.repeat(22)}` } }), await web(at, { method: 'PUT' })]
    for (const draft of drafts) replies.push(await post(`${at}/lock`, 'x'.repeat(22), { draft }))
    expect(replies.map((r) => r.status)).toEqual([403, 403, 405, 422, 422, 422, 422])
    return Promise.all(replies.map((r) => said(r, [made.id])))
  }
  const [one, two] = [await savedRoom(), await savedRoom()]
  await env.DB.prepare("UPDATE session_rounds SET shown = json_set(shown, '$.entryAt', 3, '$.answers', json('[]'), '$.salt', 'other') WHERE session = ?").bind(two.made.id).run()
  expect(await ask(two)).toEqual(await ask(one))
})

it('opening a room gives its keys and nothing about its rounds', async () => {
  const room = await makeRoom()
  expect(Object.keys(room).sort()).toEqual(['coachToken', 'roomId', 'screenCode', 'seatCodes'] satisfies (keyof RoomCreated)[])
  for (const key of [room.roomId, room.coachToken, room.screenCode, ...room.seatCodes]) expect(key).toMatch(/^[\w-]{22}$/)
})

it('nobody was sent the secret of the seal before the reveal, and every seal has its own', async () => {
  const salts: string[] = []
  for (let i = 0; i < 2; i++) {
    const t = await sitDown()
    await startRound(t)
    for (const seat of SEATS) await lock(t, seat)
    const before = [t.coach, t.screen, ...t.players].flatMap((p) => p.heard).join() + JSON.stringify(t.room)
    const { view } = await t.coach.ask({ type: 'reveal', ...round })
    if (view.phase !== 'revealed') throw new Error('not revealed')
    expect(view.now.salt).toMatch(/^[\w-]{22}$/)
    expect(before).not.toContain(view.now.salt)
    salts.push(view.now.salt)
  }
  expect(salts[0]).not.toBe(salts[1])
})
