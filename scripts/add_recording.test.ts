import { expect, it } from 'vitest'
import { madeUp } from '../web/src/content.ts'
import { apply, newRoom, SEATS, type Room } from '../web/src/local/room.ts'
import { sealHash } from '../web/src/local/seal.ts'
import { countLine, recordedRoom } from '../web/src/local/recorded.ts'
import { FIRST_WORDS } from '../web/src/ui/Sentence.tsx'
import { GOALS } from '../web/src/ui/words.ts'
import { convert } from './add_recording.ts'

const id = 's'.repeat(22)
const key = 'k'.repeat(22)
const consent = '2030-01-03'
const salt = 'salt-for-test'
const goals = [GOALS[0]!.goal]
async function sample(wording = FIRST_WORDS) {
  let room: Room = newRoom(madeUp, { id })
  const roundId = room.now.id
  const hash = await sealHash(id, roundId, wording, goals, salt)
  const send = (...[role, msg]: [Parameters<typeof apply>[1], Parameters<typeof apply>[2]]) => {
    const next = apply(room, role, msg, { now: Date.parse('2030-01-02'), salt, hash })
    if ('refused' in next) throw Error(next.refused.why)
    room = next.room
  }
  send('coach', { type: 'seal', roundId, wording, goals })
  for (const seat of SEATS) {
    const { x, y } = madeUp.scenes[0]!.scene.players.find(p => p.seat === seat)!
    send(seat, { type: 'lock', roundId, draft: { path: [{ x, y }], hold: true, endLevel: 0, leaveAt: 0, stamp: null } })
  }
  send('coach', { type: 'reveal', roundId })
  const now = room.shown[0]!
  send('coach', { type: 'finish', roundId, leftOpen: true, who: '', withWhat: '', when: '', skipIf: '' })
  return { visitorToken: key, mine: { path: [{ x: 1, y: 2 }], endLevel: 0, leaveAt: 0, stamp: null, hold: true },
    session: { id, rounds: [now], savedAt: consent, card: room.card, line: 'Private https://example.invalid' } }
}

it('keeps only the known words, five anonymous answers and public context', async () => {
  const reply = await sample()
  const result = await convert(reply, consent, 5)
  expect(result).toMatchObject({ madeUp: true, consent, recordedOn: '2030-01-02', people: 5, wording: FIRST_WORDS })
  expect(result.answers).toHaveLength(5)
  const json = JSON.stringify(result)
  for (const value of [id, key, salt, 'Private', 'https:', 'round-1', 'pond-1']) expect(json).not.toContain(value)
  expect(json).not.toMatch(/"\w*(id|key|name|token|link)":/i)
  reply.session.id = 't'.repeat(22)
  await expect(convert(reply, consent, 5)).rejects.toThrow(/seal/i)
  expect(await convert(reply, consent, 5, id)).toEqual(result)
})

it('refuses missing consent, impossible dates, unknown words, a bad seal or a missing seat', async () => {
  const reply = await sample()
  for (const people of [1, 4, NaN]) await expect(convert(reply, consent, people)).rejects.toThrow(/five different people/)
  for (const date of ['', '2030-02-29', '01/02/2030']) await expect(convert(reply, date, 5)).rejects.toThrow(/consent/i)
  await expect(convert(await sample('Go to https://example.invalid'), consent, 5)).rejects.toThrow(/words/i)
  for (const change of [
    (r: typeof reply.session.rounds[number]) => { r.sealHash = '0'.repeat(64) },
    (r: typeof reply.session.rounds[number]) => { r.answers.pop() },
    (r: typeof reply.session.rounds[number]) => { r.answers[1]!.seat = 1 },
    (r: typeof reply.session.rounds[number]) => { r.seats[1]!.state = 'no-answer' },
    (r: typeof reply.session.rounds[number]) => { r.answers[0]!.stamp = { ability: 'Private', at: 0 } },
  ]) {
    const copy = structuredClone(reply)
    change(copy.session.rounds[0]!)
    await expect(convert(copy, consent, 5)).rejects.toThrow()
  }
})

it('replays the exported five and makes the same card even when the visitor draws elsewhere', async () => {
  const reply = await sample()
  const { scene, ...data } = await convert(reply, consent, 5)
  const sceneId = madeUp.scenes[scene]!.scene.id
  const run = { ...data, sceneId, id: 'test', answers: data.answers.map(a => ({ ...a, roundId: 'test' })) }
  const room = newRoom({ ...madeUp, recorded: [run] }, { sceneId })
  const roundId = room.now.id
  const step = apply(room, 'coach', { type: 'seal', roundId, wording: run.wording, goals }, { now: 0 })
  if ('refused' in step) throw Error(step.refused.why)
  const result = await recordedRoom(step.room, run)
  const shown = result.shown[0]!
  expect(shown.reading).toEqual(reply.session.rounds[0]!.reading)
  expect(countLine(shown, run.answers[0]!)).toMatch(/^Five /)
  const mine = { path: madeUp.places[sceneId]![0]!.routeFrom[1], endLevel: 0, leaveAt: 0, stamp: null }
  expect(countLine(shown, mine)).toMatch(/^None /)
  const card = apply(result, 'coach', { type: 'finish', roundId, leftOpen: true, who: '', withWhat: '', when: '', skipIf: '' }, { now: 1 })
  expect(card).toMatchObject({ room: { card: reply.session.card } })
})
