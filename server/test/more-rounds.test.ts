// Every made-up live room plays from the 24 rounds. All of them are made up (madeUp: true).
import type { ClientMsg, Role } from '@duck/contracts'
import { expect, it } from 'vitest'
import released from '../../web/src/source/released.json' with { type: 'json' }
import solo from '../../content/made-up/scenes.json' with { type: 'json' }
import file from '../../content/made-up/room-rounds.json' with { type: 'json' }
import old from '../rounds/made-up.json' with { type: 'json' }
import { MADE_UP, type Rounds } from '../src/rounds.ts'
import { apply, MAX_ROUNDS, newRoom, SEATS, type RoomState, type Tools } from '../src/rules.ts'
import { viewFor } from '../src/view.ts'
import { GOALS, WORDS, inside, sitDown, web, Phone, makeRoom } from './help.ts'

const tools = (start = 0, rounds: Rounds = MADE_UP): Tools => ({ now: Date.now(), salt: () => 'salt', seal: () => 'hash', rounds, draw: (n) => start % n })
function send(state: RoomState, role: Role, msg: ClientMsg, t: Tools): RoomState {
  const step = apply(state, role, msg, t)
  if ('refused' in step) throw new Error(step.refused.why)
  return step.state
}
/** One round, from the words to the reveal, with nobody answering. */
function playOne(state: RoomState, t: Tools, wording: string): RoomState {
  const sealed = send(state, 'coach', { type: 'seal', roundId: state.now.id, wording, goals: GOALS }, t)
  return send(sealed, 'coach', { type: 'reveal', roundId: state.now.id }, { ...t, now: t.now + 60_000 })
}
const opened = () => newRoom('room', ['a', 'b', 'c', 'd', 'e'])

it('rooms play the 24 rounds of room-rounds.json', () => {
  expect(MADE_UP.scenes).toHaveLength(24)
  expect(MADE_UP.scenes).toEqual(file.scenes)
  expect(MADE_UP.habits.map((h) => h.id).sort()).toEqual(file.habits.map((h) => h.id).sort())
  for (const habit of file.habits) expect(MADE_UP.habits).toContainEqual(habit)
  expect(file.madeUp).toBe(true)
})

it('the habit offered first still ends on skipping the check, as the one habit before it did', () => {
  expect(MADE_UP.habits[0]!.state).toBe('dead')
})

it('none of the 24 is one of the solo rounds, by id or by where the players stand', () => {
  const stand = (scene: { map: string; players: { x: number; y: number }[] }) => scene.map + JSON.stringify(scene.players.map((p) => [p.x, p.y]))
  const open = [...solo, ...released.scenes]
  for (const { scene, habitId } of file.scenes) {
    expect(open.map((o) => o.scene.id), scene.id).not.toContain(scene.id)
    expect(open.map((o) => stand(o.scene)), scene.id).not.toContain(stand(scene))
    expect(open.map((o) => o.habitId), scene.id).not.toContain(habitId)
  }
})

it('a room never repeats a round, wherever it starts, and each reword gets a round of the same habit', () => {
  for (const habit of MADE_UP.habits) for (let start = 0; start < 6; start++) {
    const t = tools(start)
    let state = send(opened(), 'coach', { type: 'pick', habitId: habit.id }, t)
    for (let n = 1; n <= MAX_ROUNDS; n++) {
      expect(state.now.record!.habitId).toBe(habit.id)
      state = playOne(state, t, `Words ${n}.`)
      if (n < MAX_ROUNDS) state = send(state, 'coach', { type: 'next', roundId: state.now.id }, t)
    }
    expect(new Set(state.shown.map((s) => s.scene.id)).size, `${habit.id} from ${start}`).toBe(MAX_ROUNDS)
  }
})

it('a room with only two similar rounds stops rather than show one again', () => {
  const two = MADE_UP.scenes.slice(0, 2).map((s, i, both) => ({ ...s, similarId: both[1 - i]!.scene.id }))
  const t = tools(0, { habits: MADE_UP.habits, scenes: two })
  let state = playOne(send(opened(), 'coach', { type: 'pick', habitId: two[0]!.habitId }, t), t, 'One.')
  state = playOne(send(state, 'coach', { type: 'next', roundId: 'round-1' }, t), t, 'Two.')
  expect(apply(state, 'coach', { type: 'next', roundId: 'round-2' }, t)).toMatchObject({ refused: { why: 'This room has no new round left.' } })
})

it('the start round is drawn, so two rooms do not always get the same ones', () => {
  const firsts = [0, 1, 2, 3, 4, 5].map((start) => send(opened(), 'coach', { type: 'pick', habitId: MADE_UP.habits[0]!.id }, tools(start)).now.record!.scene.id)
  expect(new Set(firsts).size).toBe(6)
})

it('rooms opened on the real server do not all start on the same round', async () => {
  const firsts = new Set<string>()
  for (let i = 0; i < 12; i++) {
    const room = await makeRoom()
    const coach = await Phone.join(room.roomId, { token: room.coachToken })
    const { view } = await coach.ask({ type: 'pick', habitId: MADE_UP.habits[0]!.id })
    if (view.phase === 'writing') firsts.add(view.scene.id)
  }
  // All twelve alike by chance is one time in 6 to the 11th.
  expect(firsts.size).toBeGreaterThan(1)
})

it('a room that was open before the deploy goes on with the rounds it had', async () => {
  const t = await sitDown()
  const before = { habits: old.habits, scenes: old.scenes } as unknown as Rounds
  await inside(t, (room, ctx) => {
    const picked = send(room.saved.state, 'coach', { type: 'pick', habitId: before.habits[0]!.id }, tools(0, before))
    room.saved = { ...room.saved, state: playOne(picked, tools(0, before), WORDS) }
    ctx.storage.kv.put('room', room.saved)
  })
  const { refused, view } = await t.coach.ask({ type: 'next', roundId: 'round-1' })
  expect(refused).toBeNull()
  expect(view).toMatchObject({ phase: 'writing', scene: { id: old.scenes[1]!.scene.id } })
})

it('an old round is never offered to a new room', async () => {
  const state = opened()
  expect(apply(state, 'coach', { type: 'pick', habitId: old.habits[0]!.id }, tools())).toHaveProperty('refused')
})

it('the lobby shows all four habits with their early counts only', async () => {
  const view = viewFor('coach', opened(), MADE_UP)
  if (view.phase !== 'lobby') throw new Error(view.phase)
  expect(view.habits).toHaveLength(4)
  for (const habit of view.habits!) {
    expect(Object.keys(habit)).not.toContain('later')
    expect(Object.keys(habit)).not.toContain('state')
    expect(new Set(habit.boxes.map((b) => b.part))).toEqual(new Set(['early']))
  }
  expect(SEATS).toHaveLength(5)
  expect((await web('/api/health')).status).toBe(200)
})

it('no screen is sent anything hidden before the reveal, in any of the 24 rounds', () => {
  const hidden = /"later"|"state":"(alive|unclear|dead)"|"(entryAt|similarId|pickedBecause|approvedBy)"/
  let looked = 0
  for (const [i, record] of MADE_UP.scenes.entries()) {
    const habit = MADE_UP.habits.find((h) => h.id === record.habitId)!
    const t = tools(i % 6)
    let state = send(opened(), 'coach', { type: 'pick', habitId: habit.id }, t)
    expect(state.now.record!.scene.id).toBe(record.scene.id)
    const see = () => {
      for (const role of ['coach', 'screen', ...SEATS] as Role[]) {
        const text = JSON.stringify(viewFor(role, state, MADE_UP))
        const where = `${record.scene.id}, ${role}, ${state.phase}`
        expect(text, where).not.toMatch(hidden)
        if (role !== 'coach') expect(text, where).not.toMatch(/"goals"|"salt"|lockedCount/)
        for (const a of state.now.answers) if (a.seat !== role) expect(text, where).not.toContain(`"x":${a.path[1]!.x}`)
        looked++
      }
    }
    see()
    state = send(state, 'coach', { type: 'seal', roundId: state.now.id, wording: WORDS, goals: GOALS }, t)
    for (const seat of SEATS) {
      const me = record.scene.players.find((p) => p.seat === seat)!
      see()
      state = send(state, seat, { type: 'lock', roundId: state.now.id, draft: { path: [{ x: me.x, y: me.y }, { x: +(me.x + 2 + seat / 1000 + 0.0004).toFixed(4), y: me.y }], leaveAt: 1, stamp: null, endLevel: 0 } }, t)
    }
    see()
  }
  expect(looked).toBe(24 * 7 * 7)
})
