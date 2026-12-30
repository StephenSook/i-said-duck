import cases from '../../../reader/cases/shared/round.json'
import { isUsable } from '@duck/reader'
import { finish } from '../table/model.ts'
import { seconds } from '../table/TableView.tsx'
import type { ClientMsg, Draft, Goal, Role, Seat, Shown, View } from '@duck/contracts'
import { parseServerMsg } from '@duck/contracts/parse'
import { describe, expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { SEATS, apply, compared, guessAbout, newRoom, viewFor, type Room } from './room.ts'

const goals: Goal[] = [{ who: 'one', how: 'clear-with-ability', grade: 'best' }]
const step = (room: Room, role: Role, msg: ClientMsg, now = 0) => {
  const next = apply(room, role, msg, { now, hash: 'hash', salt: 'salt' })
  if ('refused' in next) throw new Error(next.refused.why)
  return next.room
}
const refusal = (room: Room, role: Role, msg: ClientMsg, now = 0) => {
  const next = apply(room, role, msg, { now })
  return 'refused' in next ? next.refused.field : null
}
const seal = (room: Room, wording = 'Somebody clear it.') => step(room, 'coach', { type: 'seal', roundId: room.now.id, wording, goals })
const sceneNow = (room: Room) => room.content.scenes.find((s) => s.scene.id === room.now.sceneId)!.scene
const draftFor = (room: Room, seat: Seat): Draft => {
  const me = sceneNow(room).players.find((p) => p.seat === seat)!
  return { path: [{ x: me.x, y: me.y }, { x: me.x + 3, y: me.y }], leaveAt: seat, stamp: null, endLevel: 0 }
}
const lock = (room: Room, seat: Seat) => step(room, seat, { type: 'lock', roundId: room.now.id, draft: draftFor(room, seat) })
const allLocked = (room: Room) => SEATS.reduce(lock, room)
const reveal = (room: Room) => step(room, 'coach', { type: 'reveal', roundId: room.now.id })
const next = (room: Room) => step(room, 'coach', { type: 'next', roundId: room.now.id })
type Of<P extends View['phase']> = Extract<View, { phase: P }>

it('needs a word somebody can send back, and refuses one that is too long even beside a short one', () => {
  const empty = newRoom(madeUp)
  const linked = 'a'.repeat(139) + '-b'
  const check = (wording: string) => refusal(empty, 'coach', { type: 'seal', roundId: empty.now.id, wording, goals })
  expect.soft(check('\u0301')).toBe('wording')
  expect(check(linked)).toBe('wording')
  expect(check(linked + ' Go!')).toBe('wording')
  const room = lock(seal(empty, 'Go!'), 1)
  const reason = (word: string) => refusal(room, 1, { type: 'reason', roundId: room.now.id, reason: { word, basis: 'chose-it' } })
  expect(reason('go')).toBeNull()
  expect(reason(linked)).toBe('word')
  expect(reason('')).toBe('word')
})

it('before the reveal, no screen gets another arrow, and only the coach gets goals and the count', () => {
  const room = lock(lock(seal(newRoom(madeUp)), 1), 2)
  const text = (role: Role) => JSON.stringify(viewFor(role, room))
  expect(text(1)).toContain('"leaveAt":1')
  expect(text(1)).not.toContain('"leaveAt":2')
  for (const role of [1, 3, 'screen'] as Role[]) {
    expect(text(role)).not.toContain('clear-with-ability')
    expect(text(role)).not.toContain('lockedCount')
    expect(text(role)).not.toContain('"later"')
  }
  expect(text('coach')).not.toContain('"leaveAt"')
  expect(text('coach')).not.toContain('"later":{')
  expect(viewFor('coach', room)).toMatchObject({ phase: 'coach-waiting', lockedCount: 2 })
})

it('no arrow is taken before the seal, and a second lock changes nothing', () => {
  const start = newRoom(madeUp)
  expect(refusal(start, 1, { type: 'lock', roundId: start.now.id, draft: draftFor(start, 1) })).toBe('phase')
  const once = lock(seal(start), 1)
  const twice = step(once, 1, { type: 'lock', roundId: once.now.id, draft: { ...draftFor(once, 1), leaveAt: 7 } })
  expect(twice.now.answers[0]!.leaveAt).toBe(1)
})

it('late_arrow_is_refused', () => {
  const first = allLocked(seal(newRoom(madeUp)))
  const old = first.now.id
  const second = seal(next(reveal(first)))
  expect(refusal(second, 1, { type: 'lock', roundId: old, draft: draftFor(second, 1) })).toBe('roundId')
  expect(viewFor('coach', second)).toMatchObject({ lockedCount: 0 })
})

it('player_cannot_act_as_coach', () => {
  const room = allLocked(seal(newRoom(madeUp)))
  const id = room.now.id
  for (const msg of [{ type: 'reveal', roundId: id }, { type: 'next', roundId: id }, { type: 'pick', habitId: 'x' }, { type: 'seal', roundId: id, wording: 'x', goals }] as ClientMsg[]) {
    expect(refusal(room, 3, msg)).toBe('role')
  }
  expect(refusal(room, 'coach', { type: 'lock', roundId: id, draft: draftFor(room, 1) })).toBe('role')
})

it('the reveal waits for five arrows or 30 seconds, and an empty seat says no answer', () => {
  const room = lock(seal(newRoom(madeUp)), 1)
  expect(refusal(room, 'coach', { type: 'reveal', roundId: room.now.id }, 29_000)).toBe('time')
  const view = viewFor(2, step(room, 'coach', { type: 'reveal', roundId: room.now.id }, 30_000)) as Extract<View, { phase: 'revealed' }>
  expect(view.now.seats.map((s) => s.state)).toEqual(['answered', 'no-answer', 'no-answer', 'no-answer', 'no-answer'])
  expect(view.now.goals).toEqual(goals)
})

it('a path that does not start at the player, or is not a real drawing, is refused', () => {
  const room = seal(newRoom(madeUp))
  const send = (draft: Draft) => refusal(room, 1, { type: 'lock', roundId: room.now.id, draft })
  expect(send({ ...draftFor(room, 1), path: [] })).toBe('path')
  expect(send({ ...draftFor(room, 1), path: [{ x: 40, y: 20 }, { x: 45, y: 20 }] })).toBe('path')
})

it('empty_is_refused, in the exact words the page shows', () => {
  const room = seal(newRoom(madeUp))
  const why = (draft: Partial<Draft>) => {
    const out = apply(room, 1, { type: 'lock', roundId: room.now.id, draft: { ...draftFor(room, 1), ...draft } }, { now: 0 })
    return 'refused' in out ? `${out.refused.why} ${out.refused.fix}` : 'taken'
  }
  const [dot] = draftFor(room, 1).path as [{ x: number; y: number }]
  const loops = Array.from({ length: 120 }, (_, i) => ({ x: dot.x + Math.sin(i / 3), y: dot.y + 1 - Math.cos(i / 3) }))
  expect(why({ path: [] })).toBe('There is no path yet. Drag from your dot to where you would go.')
  expect(why({ path: [dot] })).toBe('That path is too short to read. Drag a little further.')
  expect(why({ path: loops })).toBe('That path loops too much to read. Draw one line to where you would go.')
  expect(why({ path: [dot, { x: dot.x + 60, y: dot.y }], leaveAt: 12 })).toBe('That takes more than the usual top speed. Leave earlier or go somewhere closer.')
  expect(why({ path: [dot], leaveAt: 0, hold: true })).toBe('taken')
  expect(room.now.answers).toEqual([])
})

describe('which round is compared with which', () => {
  /** Plays one round per sentence and returns what the reveal of each showed. */
  const play = (...sentences: string[]) => {
    const seen: Of<'revealed'>[] = []
    let room = newRoom(madeUp)
    sentences.forEach((wording, i) => {
      if (i) room = next(room)
      room = reveal(allLocked(seal(room, wording)))
      seen.push(viewFor('coach', room) as Of<'revealed'>)
    })
    const n = (s: Shown | null) => (s ? Number(s.id.slice(6)) : null)
    return seen.map((v) => [v.now.kind, n(v.before), n(v.control)])
  }
  const [A, B] = ['Somebody clear it.', 'Seat 2 clears it, then we go.']
  it('A A B A C', () => expect(play(A, A, B, A, 'Go around.').at(-1)).toEqual(['new-words', 4, null]))
  it('A A B B', () => expect(play(A, A, B, B)).toEqual([['first', null, null], ['same-words', 1, null], ['new-words', 1, 2], ['same-words', 3, null]]))
  it('A B A', () => expect(play(A, B, A)).toEqual([['first', null, null], ['new-words', 1, null], ['new-words', 2, null]]))
  it('A A A B', () => expect(play(A, A, A, B)).toEqual([['first', null, null], ['same-words', 1, null], ['same-words', 1, null], ['new-words', 1, 3]]))
  it('small changes in spacing, capitals and full stops are still the same words', () => {
    expect(play(A, ' somebody  clear it ')[1]![0]).toBe('same-words')
  })
  it('the round after is a different round', () => {
    const room = reveal(allLocked(seal(next(reveal(allLocked(seal(newRoom(madeUp))))), B)))
    const { now, before } = viewFor('coach', room) as Of<'revealed'>
    expect(now.scene.id).not.toBe(before!.scene.id)
  })
})

describe('the optional guess', () => {
  const ready = () => {
    const room = allLocked(seal(newRoom(madeUp)))
    return step(room, 1, { type: 'reason', roundId: room.now.id, reason: { word: 'clear', basis: 'chose-it' } })
  }
  const guess = (room: Room) => step(room, 1, { type: 'guess', roundId: room.now.id, aboutSeat: guessAbout(1), draft: { ...draftFor(room, guessAbout(1)), leaveAt: 9.25 } })
  it('opens after the lock and the word, and can be skipped', () => {
    const room = ready()
    expect(viewFor(1, room)).toMatchObject({ phase: 'guessing', aboutSeat: 2, myGuess: null })
    expect(viewFor(2, room).phase).toBe('drawing')
    expect(viewFor(1, step(room, 1, { type: 'skip-guess', roundId: room.now.id }))).toMatchObject({ phase: 'drawing', mine: { seat: 1 } })
    expect(viewFor(1, guess(room))).toMatchObject({ phase: 'guessing', myGuess: { leaveAt: 9.25 } })
  })
  it('guess_never_changes_reading, and nobody else ever sees it', () => {
    const plain = ready()
    const guessed = guess(plain)
    for (const role of ['coach', 'screen', 2, 3, 4, 5] as Role[]) expect(viewFor(role, guessed)).toEqual(viewFor(role, plain))
    expect(reveal(guessed).shown).toEqual(reveal(plain).shown)
    expect(JSON.stringify(reveal(guessed).shown)).not.toContain('9.25')
    expect(JSON.stringify(reveal(guessed).now)).not.toContain('9.25')
  })
  it('is refused before the lock, for the wrong seat, or from the wrong dot', () => {
    const early = seal(newRoom(madeUp))
    const about = (room: Room, aboutSeat: Seat, from: Seat) => ({ type: 'guess', roundId: room.now.id, aboutSeat, draft: draftFor(room, from) }) as ClientMsg
    expect(refusal(early, 1, about(early, 2, 2))).toBe('role')
    expect(refusal(ready(), 1, about(ready(), 3, 3))).toBe('aboutSeat')
    expect(refusal(ready(), 1, about(ready(), 2, 1))).toBe('path')
  })
})

describe('the lobby', () => {
  const codes = ['a1', 'b2', 'c3', 'd4', 'e5']
  it('only the coach gets the codes and the habits, and a used code goes away', () => {
    const room = newRoom(madeUp, { codes })
    const joined = { ...room, seats: room.seats.map((s) => (s.seat === 2 ? { ...s, joined: true } : s)) }
    const coach = viewFor('coach', joined) as Of<'lobby'>
    expect(coach.seats.map((s) => s.code)).toEqual(['a1', null, 'c3', 'd4', 'e5'])
    expect(coach.habits!.length).toBeGreaterThan(1)
    expect(JSON.stringify(coach)).not.toMatch(/"later"|"state"/)
    for (const role of [1, 'screen'] as Role[]) {
      expect(viewFor(role, joined)).toEqual({ phase: 'lobby', habits: null, seats: SEATS.map((seat) => ({ seat, joined: seat === 2, code: null })) })
    }
  })
  it('the coach picks a habit first, then writes', () => {
    const room = newRoom(madeUp, { codes })
    expect(refusal(room, 'coach', { type: 'seal', roundId: 'round-1', wording: 'x', goals })).toBe('phase')
    expect(viewFor('coach', step(room, 'coach', { type: 'pick', habitId: madeUp.habits[1]!.id }))).toMatchObject({ phase: 'writing', habit: { id: madeUp.habits[1]!.id } })
  })
})

it('every view is one the contract allows, with no extra field', () => {
  const lobby = newRoom(madeUp, { codes: ['a', 'b', 'c', 'd', 'e'] })
  const writing = step(lobby, 'coach', { type: 'pick', habitId: madeUp.habits[0]!.id })
  const drawing = seal(writing)
  const why = step(allLocked(drawing), 1, { type: 'reason', roundId: 'round-1', reason: { word: 'clear', basis: 'chose-it' } })
  const shown = reveal(why)
  const again = reveal(allLocked(seal(next(shown), 'Seat 2 clears it.')))
  const done = step(again, 'coach', { type: 'finish', roundId: 'round-2', who: 'Seat 2', withWhat: 'a drone', when: 'first', skipIf: 'it is gone', leftOpen: true })
  let seen = 0
  for (const room of [lobby, writing, drawing, why, shown, again, done]) for (const role of ['coach', 'screen', ...SEATS] as Role[]) {
    const msg = JSON.parse(JSON.stringify({ type: 'view', view: viewFor(role, room) }))
    expect(parseServerMsg(msg)).toEqual(msg)
    seen++
  }
  expect(seen).toBe(49)
})

it('a room stops after six rounds', () => {
  let room = reveal(allLocked(seal(newRoom(madeUp))))
  for (let i = 1; i < 6; i++) room = reveal(allLocked(seal(next(room), `Try number ${i}`)))
  expect(refusal(room, 'coach', { type: 'next', roundId: room.now.id })).toBe('phase')
})

it('a reason must be a word from the sentence, and is hidden until the reveal', () => {
  const room = lock(seal(newRoom(madeUp)), 1)
  const say = (word: string) => ({ type: 'reason', roundId: room.now.id, reason: { word, basis: 'chose-it' } }) as ClientMsg
  expect(refusal(room, 1, say('banana'))).toBe('word')
  expect(JSON.stringify(viewFor(2, step(room, 1, say('clear'))))).not.toContain('chose-it')
})

it('the final line needs a goal that was met, or a tick to leave it open', () => {
  const shown = step(allLocked(seal(newRoom(madeUp))), 'coach', { type: 'reveal', roundId: 'round-1' })
  const done = { type: 'finish', roundId: 'round-1', who: 'Seat 2', withWhat: 'a drone', when: 'before we go in', skipIf: 'you see it is gone', leftOpen: false } as const
  expect(refusal(shown, 'coach', done)).toBe('leftOpen')
  expect(viewFor('coach', step(shown, 'coach', { ...done, leftOpen: true }))).toMatchObject({ phase: 'finished' })
})

it('uses the shared drawing and time boundaries', () => {
  const limits = { topSpeed: 6.75, roundEndsAt: 18 }
  const draft = (path: Draft['path']): Draft => ({ path, leaveAt: 0, stamp: null, endLevel: 0 })
  for (const [x, y, u, v, ok] of cases.moves as [number, number, number, number, boolean][]) {
    expect(isUsable(draft([{ x, y }, { x: u, y: v }]), limits)).toBe(ok ? 'ok' : 'too-short')
  }
  for (const [n, , expected] of cases.points as [number, number, string][]) {
    const path = Array.from({ length: n }, (_, i) => ({ x: 6 + i % 2, y: 6 }))
    expect(isUsable(draft(path), limits)).toBe(expected)
  }
  for (const [time, expected] of cases.seconds as [number, string][]) expect(seconds(time)).toBe(expected)
  const horizontal = draft(cases.secondsWalk.map(p => ({ x: p[0]!, y: p[1]! })))
  expect(seconds(finish({ ...horizontal, seat: 1, roundId: 'round-1' }))).toBe(cases.seconds[0]![1])
  const room = seal(newRoom(madeUp))
  const path = cases.wall.path.map(p => ({ x: p[0]!, y: p[1]! }))
  expect(refusal(room, 1, { type: 'lock', roundId: room.now.id, draft: draft(path) })).toBe(cases.wall.refusal)
  expect(room.now.answers).toHaveLength(cases.wall.count)
  const a = cases.ability
  const route = madeUp.places[cases.scene]!.find(p => p.name === a.place)!.routeFrom[1]
  const locked = step(room, 1, { type: 'lock', roundId: room.now.id, draft: { ...draft(route), stamp: { ability: a.ability, at: a.at } } })
  const reading = step(locked, 'coach', { type: 'reveal', roundId: room.now.id }, 31000).shown[0]!.reading
  expect(reading.arrivals[0]!.cleared).toBe(a.cleared)
  expect(reading.goalsMet).toEqual(a.goalsMet)
})

it('agrees on sentence length, comparisons, the last round and leaving a job open', () => {
  for (const [wording, size, ok] of cases.sentences as [string, number, boolean][]) {
    expect(wording.length).toBe(size)
    expect(refusal(newRoom(madeUp), 'coach', { type: 'seal', roundId: 'round-1', wording, goals })).toBe(ok ? null : 'wording')
  }
  for (const series of cases.series) {
    let room = newRoom(madeUp, { revealAfter: 0 })
    for (let i = 0; i < cases.rounds.max; i++) {
      room = seal(i ? next(room) : room, series.words[i] ?? 'Go')
      const me = sceneNow(room).players.find(p => p.seat === 1)!
      const draft: Draft = { path: [{ x: me.x, y: me.y }], leaveAt: 0, stamp: null, endLevel: me.level, hold: true }
      room = reveal(step(room, 1, { type: 'lock', roundId: room.now.id, draft }))
      if (series.words[i]) {
        const { now, before } = compared(room.shown)
        expect(now.kind).toBe(series.kinds[i])
        expect(before?.id).toBe(series.before[i] ? `round-${series.before[i]}` : undefined)
      }
    }
    const roundId = room.now.id
    expect(refusal(room, 'coach', { type: 'next', roundId })).toBe(cases.rounds.refusal)
    const [who, withWhat, when, skipIf] = cases.finish.fields as [string, string, string, string]
    const card = { type: 'finish', roundId, who, withWhat, when, skipIf, leftOpen: false } as const
    expect(refusal(room, 'coach', card)).toBe(cases.finish.refusal)
    expect(step(room, 'coach', { ...card, leftOpen: true }).card?.leftOpen).toBe(cases.finish.allowOpen)
  }
})

for (const raw of [true, false]) it(`an uncertain goal (${raw}) needs a seat or a deliberate open line`, () => {
  const sealed = seal(newRoom(madeUp))
  const path = madeUp.places[sealed.now.sceneId]!.find(p => p.name === 'The corner')!.routeFrom[4]
  const draft = { path, leaveAt: 0, endLevel: 0, stamp: raw ? { ability: 'Drone', at: 1 } : null }
  const locked = step(sealed, 4, { type: 'lock', roundId: sealed.now.id, draft })
  const room = step(locked, 'coach', { type: 'reveal', roundId: locked.now.id }, locked.revealAfter)
  const shown = room.shown[0]!
  expect(shown.reading.goalsMet).toEqual([raw])
  shown.reading = { ...shown.reading, sure: false }
  const finish = { type: 'finish', roundId: shown.id, who: 'Seat 4', withWhat: 'a drone', when: 'first', skipIf: 'it is gone', leftOpen: false } as const
  if (!raw) {
    expect(refusal(room, 'coach', finish)).toBe('leftOpen')
    expect(step(room, 'coach', { ...finish, leftOpen: true }).card?.leftOpen).toBe(true)
    return
  }
  expect(refusal(room, 'coach', { ...finish, who: 'After 4 seconds' })).toBe('who')
  const done = step(room, 'coach', finish)
  for (const role of ['coach', 'screen', ...SEATS] as const) {
    const view = viewFor(role, done) as Of<'finished'>
    expect(view.line).toContain('The coach chose Seat 4. The drawing did not settle it.')
    if (typeof role === 'number') expect(view.mine!.includes('This is your job.')).toBe(role === 4)
  }
  const open = step(room, 'coach', { ...finish, leftOpen: true })
  expect(open.card?.leftOpen).toBe(true)
  expect(viewFor(4, open)).toMatchObject({ line: expect.stringContaining('The drawing did not settle it.') })
})
