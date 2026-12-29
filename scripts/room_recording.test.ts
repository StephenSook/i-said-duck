import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Answer, ClientMsg, Goal, Role, SessionOpened } from '@duck/contracts'
import { readArrows } from '@duck/reader'
import { parseServerMsg } from '@duck/contracts/parse'
import { sealBytes } from '@duck/contracts/seal'
import { expect, it, vi } from 'vitest'
import { MADE_UP, forRooms, type Rounds } from '../server/src/rounds.ts'
import { apply, MAX_ROUNDS, newRoom, SEATS, type Tools } from '../server/src/rules.ts'
import { viewFor } from '../server/src/view.ts'
import { sceneFaults } from '../server/test/scene-faults.ts'
import { page } from '../web/src/local/recorded.testing.ts'
import { packRoom, unpackRoom } from '../web/src/local/pack.ts'
import { sample } from '../web/src/content.ts'
import { placesFor } from '../web/src/ground.ts'
import { recordedRoom } from '../web/src/local/replay.ts'
import * as solo from '../web/src/local/room.ts'
import { hitsWall } from '../web/src/map/route.ts'
import { FIRST_WORDS } from '../web/src/ui/Sentence.tsx'
import { best, buildRooms } from './room_rounds.ts'
import { append, convert } from './add_recording.ts'

const room = 'r'.repeat(22)
const consent = '2030-01-03'
const retry = 'Seat 2, clear the alarm box before we go in.'
const goals: Goal[] = [{ who: 'one', how: 'clear-with-ability', grade: 'best' }]

function play(rounds: Rounds, habitId: string, count: number, marked = goals): SessionOpened {
  let state = newRoom(room, SEATS.map(String))
  const tools: Tools = { rounds, now: Date.parse(consent), salt: () => 'example',
    seal: (...args) => createHash('sha256').update(sealBytes(...args)).digest('hex') }
  function send(role: Role, msg: ClientMsg) {
    const next = apply(state, role, msg, tools)
    if ('refused' in next) throw Error(next.refused.why)
    state = next.state
  }
  state.seats = state.seats.map(s => ({ ...s, joined: true }))
  send('coach', { type: 'pick', habitId })
  for (let i = 0; i < count; i++) {
    if (i) send('coach', { type: 'next', roundId: state.now.id })
    const roundId = state.now.id
    send('coach', { type: 'seal', roundId, wording: i ? retry : FIRST_WORDS, goals: marked })
    const drawing = viewFor(1, state, rounds)
    if (drawing.phase !== 'drawing') throw Error('No drawing')
    const walks = placesFor(drawing.round.scene)!
    expect(walks).toHaveLength(sample.world.places.length)
    for (const seat of SEATS) {
      const path = walks.find(p => p.name === 'Low road')!.routeFrom[seat]
      send(seat, { type: 'lock', roundId, draft: { path, stamp: null, endLevel: 0, leaveAt: 0 } })
      send(seat, { type: 'reason', roundId, reason: { word: 'clear', basis: 'chose-it' } })
    }
    send('coach', { type: 'reveal', roundId })
    parseServerMsg({ type: 'view', view: viewFor('coach', state, rounds) })
  }
  send('coach', { type: 'finish', roundId: state.now.id, who: '', withWhat: '', when: '', skipIf: '', leftOpen: true })
  const finished = viewFor('coach', state, rounds)
  if (finished.phase !== 'finished') throw Error('No card')
  const { x, y } = state.shown.at(-1)!.scene.players[0]!
  return { visitorToken: 'v'.repeat(22), mine: { path: [{ x, y }], hold: true, endLevel: 0, leaveAt: 0, stamp: null },
    session: { id: 's'.repeat(22), rounds: state.shown, card: finished.card, line: finished.line, savedAt: consent } }
}

it('plays five live seats twice, then replays both sets of arrows from their original starts', async () => {
  const reply = play(MADE_UP, MADE_UP.habits[0]!.id, 2)
  const options = { room, group: 'Group 1' }
  const saved = await convert(reply, consent, 5, options)
  const { index, rows, released } = append([], [], saved)
  const { withRecordings } = await import('../web/src/local/recordingMaps.ts')
  const content = withRecordings(released, index)
  const run = content.recorded[0]!
  const practice = solo.newRoom(content, { sceneId: run.sceneId })
  const roundId = practice.now.id
  const step = solo.apply(practice, 'coach', { type: 'seal', roundId, wording: run.wording, goals }, { now: 1 })
  if ('refused' in step) throw Error(step.refused.why)
  vi.doMock('../web/src/source/recorded-answers.json', () => ({ default: JSON.parse(JSON.stringify(rows)) }))
  try {
    const result = await recordedRoom(step.room, run)
    const tries = result.recordings![roundId]!.rounds!
    expect(tries).toHaveLength(2)
    const html = page(unpackRoom(packRoom(result), content))
    expect(html).toContain(retry)
    const comparison = html.split('aria-label="They tried again"')[1]!
    expect(comparison.match(/data-arrow=/g)).toHaveLength(2 * SEATS.length)
    for (const [i, { scene, answers, reasons, reading, wording }] of reply.session.rounds.entries()) {
      expect(tries[i]!.shown).toMatchObject({ scene, answers, reasons, reading, wording })
      expect(content.places[scene.id]).toHaveLength(sample.world.places.length)
    }
  } finally { vi.doUnmock('../web/src/source/recorded-answers.json') }
  reply.session.rounds[1]!.scene = reply.session.rounds[0]!.scene
  await expect(convert(reply, consent, 5, options)).rejects.toThrow()
})

it('keeps a released copy out of the room set', async () => {
  const { checkReleases } = await import('./check_releases.ts')
  const copy = structuredClone(MADE_UP.scenes[0]!)
  copy.use = 'solo'
  expect(() => checkReleases([copy], MADE_UP.scenes)).toThrow('Take the whole habit ' + copy.habitId + ' out of the room rounds. Its answer is public now.')
  const renamed = { ...copy, habitId: 'another-habit' }
  expect(() => checkReleases([renamed], MADE_UP.scenes)).toThrow('Take ' + copy.scene.id + ' out of the room rounds. Its answers are public now.')
  const sibling = MADE_UP.scenes.filter(r => r.habitId === copy.habitId && r.scene.id !== copy.scene.id)
  expect(sibling.length).toBeGreaterThan(0)
  expect(() => checkReleases([copy], sibling)).toThrow('Take the whole habit')
  expect(() => checkReleases([], MADE_UP.scenes)).not.toThrow()
})

const file = JSON.parse(readFileSync('content/made-up/room-rounds.json', 'utf8'))
const set = forRooms(file)

it('the new room file gives every habit six distinct rounds', () => {
  expect(file).toEqual(buildRooms())
  expect(file.madeUp).toBe(true)
  expect(set).toEqual({ habits: file.habits, scenes: file.scenes })
  expect(set.habits.map(h => h.state).sort()).toEqual(['alive', 'alive', 'dead', 'unclear'])
  const layouts = new Set(sample.scenes.map(s => JSON.stringify(s.scene.players.map(p => [p.x, p.y]))))
  let avoid = 0
  for (const h of set.habits) {
    const records = set.scenes.filter(r => r.habitId === h.id)
    expect(records).toHaveLength(MAX_ROUNDS)
    expect(best(h, 'alive')).not.toEqual(best(h, 'dead'))
    if (best(h, h.state) !== 'clear-with-ability') avoid += records.length
    for (const { scene } of records) {
      expect(sample.scenes.some(s => s.scene.id === scene.id)).toBe(false)
      const layout = JSON.stringify(scene.players.map(p => [p.x, p.y]))
      expect(layouts.has(layout)).toBe(false)
      layouts.add(layout)
    }
  }
  expect(avoid * 3).toBeGreaterThanOrEqual(set.scenes.length)
})

it.each(set.habits)('plays $team without repeats and scores three different plans', h => {
  const how = best(h, h.state)
  const played = play(set, h.id, MAX_ROUNDS, [{ who: how === 'clear-with-ability' ? 'one' : 'any', how, grade: 'best' }])
  expect(new Set(played.session.rounds.map(r => r.scene.id)).size).toBe(MAX_ROUNDS)
  for (const { scene } of played.session.rounds) {
    const record = set.scenes.find(r => r.scene.id === scene.id)!
    expect(record.habitId).toBe(h.id)
    expect(sceneFaults(record, set, sample.world)).toEqual([])
    expect(record.spot.some((p, i, ring) => hitsWall(p, ring[(i + 1) % ring.length]!, sample.world.walls))).toBe(false)
    const walks = placesFor(scene)!
    for (const p of walks) for (const seat of SEATS) {
      const path = p.routeFrom[seat]
      expect(scene.players.find(p => p.seat === seat)).toMatchObject(path[0]!)
      expect(path.at(-1)).toEqual(p.at)
      expect(path.some((b, i) => i && hitsWall(path[i - 1]!, b, sample.world.walls))).toBe(false)
    }
    const choices: Goal[] = [...goals, { who: 'any', how: 'go-around', grade: 'best' }, { who: 'any', how: 'ignore', grade: 'best' }]
    const target = walks.find(p => p.at.x === record.spot[0]!.x - 3 && p.at.y === record.spot[0]!.y)!
    const clear = { seat: 4 as const, roundId: scene.id, path: target.routeFrom[4], leaveAt: 0, endLevel: 0, stamp: { ability: 'Drone', at: 1 } }
    const around = { ...clear, seat: 1 as const, path: walks.find(p => p.name === 'Low corner')!.routeFrom[1], stamp: null }
    const score = (arrow: Answer) => readArrows([arrow], record.spot, choices, record.entryAt).goalsMet
    expect(score(clear), scene.id).toEqual([true, false, false])
    expect(score({ ...clear, stamp: null })).toEqual([false, false, true])
    expect(score(around)).toEqual([false, true, true])
  }
})
