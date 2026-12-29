import type { Card, Role, Seat } from '@duck/contracts'
import { endLine } from '@duck/contracts/lines'
import { describe, expect, it } from 'vitest'
import { MADE_UP } from '../src/rounds.ts'
import type { viewFor } from '../src/view.ts'
import { GOALS, Phone, SEATS, type Table, WORDS, arrow, inside, lock, mark, sitDown, startRound, web } from './help.ts'

/** Everything this screen was sent that it should not have before the reveal. */
function leaks(role: Role | null, text: string): string[] {
  const found: string[] = []
  for (const seat of SEATS) if (seat !== role && text.includes(String(mark(seat)))) found.push(`arrow of seat ${seat}`)
  if (role !== 'coach' && /clear-with-ability|"goals"|"salt"/.test(text)) found.push('goals')
  if (role !== 'coach' && /lockedCount|reasonCount/.test(text)) found.push('how many are locked')
  if (/"later"|"state":"(alive|unclear|dead)"/.test(text)) found.push('later count')
  if (/2 of 21|Skip this check|checks it with/.test(text)) found.push('the last line')
  if (/coachReading|read it this way/.test(text)) found.push('a correction')
  if (role !== 1 && /9\.2537|aboutSeat|myGuess|mateGuess/.test(text)) found.push('a guess about a teammate')
  if (/"feel/.test(text)) found.push('who was sure')
  if (/"(entryAt|similarId|pickedBecause|approvedBy)"/.test(text)) found.push('the saved scene')
  if (role !== 'coach' && /took-it-this-way/.test(text) && role !== 1) found.push('a reason')
  return found
}

/** Plays up to the last moment before the reveal, asking for everything on the way, from every role. */
async function attack(t: Table): Promise<string[]> {
  await startRound(t)
  const stranger = await Phone.open(t.room.roomId)
  for (const seat of [1, 2, 3, 4] as Seat[]) await lock(t, seat)
  await t.players[0]!.ask({ type: 'reason', roundId: 'round-1', reason: { word: 'clear', basis: 'took-it-this-way', feel: 'guessing' } })
  await t.players[0]!.ask({ type: 'guess', roundId: 'round-1', aboutSeat: 2, draft: arrow(2, { path: [arrow(2).path[0]!, { x: 9.2537, y: 9 }] }) })
  const again: Phone[] = []
  for (const phone of [t.coach, t.screen, ...t.players]) {
    const fresh = await Phone.join(t.room.roomId, { token: phone.token })
    if (fresh.role !== 'coach') await fresh.ask({ type: 'reveal', roundId: 'round-1' })
    again.push(fresh)
  }
  stranger.raw('{"type":"reveal","roundId":"round-1"}')
  for (const phone of [t.coach, t.screen, ...t.players, ...again, stranger]) await phone.sync()
  const found = [t.coach, t.screen, ...t.players, ...again, stranger].flatMap((p) => leaks(p.role, p.heard.join('\n')).map((l) => `${p.role ?? 'stranger'} got ${l}`))
  for (const path of [`/api/rooms/${t.room.roomId}`, `/api/rooms/${t.room.roomId}/socket`, '/api/rooms', '/api/health', '/api/scenes', '/api/habits', `/api/sessions/${t.room.roomId}`]) {
    found.push(...leaks(null, await (await web(path)).text()).map((l) => `${path} gave ${l}`))
  }
  return [...new Set(found)]
}
type ViewFor = typeof viewFor
const plant = (t: Table, change: (real: ViewFor) => ViewFor) => inside(t, (room) => { room.view = change(room.view as ViewFor) })

describe('no_early_answers', () => {
  it('catches a planted leak first', async () => {
    const t = await sitDown()
    await plant(t, (real) => (role, state, rounds) => {
      const view = real(role, state, rounds)
      return view.phase === 'drawing' && role === 'screen' ? { ...view, mine: state.now.answers[0] ?? null } : view
    })
    expect(await attack(t)).toContain('screen got arrow of seat 1')
  })
  it('catches the saved scene if a view forgets to trim it', async () => {
    const t = await sitDown()
    await plant(t, (real) => (role, state, rounds) => {
      const view = real(role, state, rounds)
      return view.phase === 'writing' ? { ...view, scene: state.now.record as never } : view
    })
    // The phone in help.ts reads strictly too, so this only counts what was sent.
    await t.coach.ask({ type: 'pick', habitId: MADE_UP.habits[0]!.id }).catch(() => {})
    expect(leaks('coach', t.coach.heard.join())).toEqual(['the saved scene'])
  })
  it('catches the skip line if a view sends it too soon', async () => {
    const t = await sitDown()
    const { later } = MADE_UP.habits[0]!
    const line = endLine({ leftOpen: true } as Card, { state: 'dead', later })
    await plant(t, (real) => (role, state, rounds) => {
      const view = real(role, state, rounds)
      return view.phase === 'drawing' ? { ...view, round: { ...view.round, notes: { ...view.round.notes, text: line } } } : view
    })
    expect(await attack(t)).toContain('screen got the last line')
  })
  it('catches a count of who was sure if the coach gets it too soon', async () => {
    const t = await sitDown()
    await plant(t, (real) => (role, state, rounds) => {
      const view = real(role, state, rounds)
      return view.phase === 'coach-waiting' ? { ...view, feelCount: { sure: 0, guessing: 1 } } as never : view
    })
    t.coach.send({ type: 'pick', habitId: MADE_UP.habits[0]!.id })
    t.coach.send({ type: 'seal', roundId: 'round-1', wording: WORDS, goals: GOALS })
    // The phone in help.ts refuses the field, so this only looks at what was sent.
    await expect.poll(() => leaks('coach', t.coach.heard.join())).toEqual(['who was sure'])
  })
  it('catches a guess about a teammate if the coach is told that one was made', async () => {
    const t = await sitDown()
    await plant(t, (real) => (role, state, rounds) => {
      const view = real(role, state, rounds)
      return view.phase === 'coach-waiting' ? { ...view, round: { ...view.round, notes: { ...view.round.notes, text: state.now.mateGuesses?.length ? 'mateGuess' : '' } } } : view
    })
    expect(await attack(t)).toContain('coach got a guess about a teammate')
  })
  it('finds nothing in the real room', async () => expect(await attack(await sitDown())).toEqual([]))
})

it('players and the big screen are not even told that somebody locked', async () => {
  const t = await sitDown()
  await startRound(t)
  const quiet = [t.screen, ...t.players.slice(1)]
  for (const p of quiet) await p.sync()
  await lock(t, 1)
  await t.players[0]!.ask({ type: 'reason', roundId: 'round-1', reason: { word: 'clear', basis: 'chose-it' } })
  await t.players[0]!.ask({ type: 'guess', roundId: 'round-1', aboutSeat: 2, draft: arrow(2) })
  for (const p of quiet) expect(await p.sync()).toEqual([])
})

it('what others drew never changes the size of what I am sent', async () => {
  const sizes = async (long: boolean) => {
    const t = await sitDown()
    await startRound(t)
    const start = MADE_UP.scenes[0]!.scene.players[0]!
    const path = Array.from({ length: long ? 400 : 2 }, (_, i) => ({ x: start.x + i * (long ? 0.01 : 2), y: start.y }))
    await t.players[0]!.ask({ type: 'lock', roundId: 'round-1', draft: { path, leaveAt: 1, stamp: null, endLevel: 0 } })
    const fresh = await Promise.all([t.coach, t.screen, t.players[1]!].map((p) => Phone.join(t.room.roomId, { token: p.token })))
    for (const p of fresh) await p.sync()
    return fresh.map((p) => p.heard.at(-2)!.length) // the last view, before the marker
  }
  expect(await sizes(true)).toEqual(await sizes(false))
})
