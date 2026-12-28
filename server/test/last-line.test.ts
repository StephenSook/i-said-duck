// The last line of a live room and of a saved session, for each thing a habit can turn out to be.
import { env } from 'cloudflare:workers'
import type { Habit, SessionCreated, SessionOpened } from '@duck/contracts'
import { expect, it } from 'vitest'
import { MADE_UP } from '../src/rounds.ts'
import { Phone, SEATS, arrow, inside, lock, sitDown, web } from './help.ts'

const PLAN = 'Seat 1 checks it with a drone, before we go. Skip it if you see it is gone.'
const SKIP = 'We rarely saw it set from this spot: 2 of 21 rounds, May 10, 2030 to Jun 10, 2030. Skip this check unless you see it.'
const LATER = /"later"|"state":"(alive|unclear|dead)"|2 of 21|Skip this check|checks it with/

/** Plays one round with this habit and finishes it with one seat on the job. */
async function play(state: Habit['state']) {
  const t = await sitDown()
  await t.coach.ask({ type: 'pick', habitId: MADE_UP.habits[0]!.id })
  await inside(t, (room, ctx) => {
    room.saved = { ...room.saved, state: { ...room.saved.state, habit: { ...room.saved.state.habit!, state } } }
    ctx.storage.kv.put('room', room.saved)
  })
  await t.coach.ask({ type: 'seal', roundId: 'round-1', wording: 'Leave the low road alone.', goals: [{ who: 'any', how: 'ignore', grade: 'best' }] })
  for (const seat of SEATS) await lock(t, seat)
  const all = [t.coach, t.screen, ...t.players]
  for (const phone of all) await phone.sync()
  const early = all.flatMap((phone) => phone.heard)
  await t.coach.ask({ type: 'reveal', roundId: 'round-1' })
  const done = await t.coach.ask({ type: 'finish', roundId: 'round-1', who: 'Seat 1', withWhat: 'a drone', when: 'before we go', skipIf: 'you see it is gone', leftOpen: false })
  expect(done.refused).toBeNull()
  return { t, all, early }
}

it.each([['alive', PLAN], ['unclear', PLAN], ['dead', SKIP]] as const)('%s: every screen and the saved session end with the right line', async (state, line) => {
  const { t, all, early } = await play(state)
  expect(early.filter((text) => LATER.test(text))).toEqual([])
  const back = await Phone.join(t.room.roomId, { token: t.players[1]!.token })
  for (const phone of [...all, back]) expect(await phone.now()).toMatchObject({ phase: 'finished', line })

  const headers = { authorization: `Bearer ${t.room.coachToken}` }
  const made = await (await web('/api/sessions', { method: 'POST', headers, body: JSON.stringify({ roomId: t.room.roomId }) })).json() as SessionCreated
  expect(await env.DB.prepare('SELECT line FROM sessions WHERE id = ?').bind(made.id).first()).toEqual({ line })
  // A session saved before the skip line reached the room still holds the plan.
  await env.DB.prepare('UPDATE sessions SET line = ? WHERE id = ?').bind(PLAN, made.id).run()
  expect(await (await web(`/api/sessions/${made.id}`)).text()).not.toMatch(LATER)
  const opened = await (await web(`/api/sessions/${made.id}/lock`, { method: 'POST', body: JSON.stringify({ draft: arrow(3) }) })).json() as SessionOpened
  expect(opened.session.line).toBe(line)
})
