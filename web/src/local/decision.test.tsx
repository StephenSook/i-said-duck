import { inRouter, page } from './recorded.testing.ts'
import type { ClientMsg, View } from '@duck/contracts'
import { expect, it, vi } from 'vitest'
import recording from '../../../content/made-up/recorded-session.json'
import { sample, type RecordedSession } from '../content.ts'
import { oldNotes } from '../habits/say.ts'
import { soloFiles } from '../habits/testing.ts'
import * as source from '../source/index.ts'
import { seasonOf } from '../source/season.ts'
import { CoachScreen } from '../routes/Coach.tsx'
import { Start } from '../routes/Start.tsx'
import { oldPaths } from '../routes/After.tsx'
import { FirstWords, LastLine } from '../ui/CoachForms.tsx'
import { dates, GOALS, share } from '../ui/words.ts'
import { anotherHabit, practice } from './courtyard.ts'
import { InLiveRoom } from './inLiveRoom.ts'
import { oldSetup } from './opening.ts'
import { packRoom, unpackRoom } from './pack.ts'
import { recordedRoom } from './replay.ts'
import { apply, newRoom, recordOf, viewFor, type Room } from './room.ts'
import { writingView } from './setup.ts'

const props = { slot: 'decision', busy: false, fault: null }
function send(room: Room, msg: ClientMsg) {
  const next = apply(room, msg.type === 'lock' ? 1 : 'coach', msg, { now: room.now.revealFrom })
  if ('refused' in next) throw Error(next.refused.why)
  return next.room
}
const seal = (room: Room, wording = 'Check it.') =>
  send(room, { type: 'seal', roundId: room.now.id, wording, goals: [GOALS[0]!.goal] })
const reveal = (room: Room) => send(room, { type: 'reveal', roundId: room.now.id })
const nextId = anotherHabit(sample.scenes[0]!.habitId)!
const open = () => newRoom(practice(nextId), { habitId: nextId })

it('shows the uploaded plan in the sentence and checks its answer', () => {
  const doc = soloFiles(false)
  doc.scenes[0]!.goal = 'ignore'
  const season = seasonOf(doc)
  const selected = vi.spyOn(source, 'selected', 'get').mockReturnValue(season)
  try {
    const view = writingView(newRoom(season.content))
    const start = inRouter(<Start {...props} content={season.content} view={view}
      passing={false} onPass={vi.fn()} onHabit={vi.fn()} onGo={vi.fn()} waiting={false} />)
    expect(start).toContain('Leave the alarm box alone.')
    const form = inRouter(<FirstWords {...props} filled sceneId={view.scene.id} example="Clear it." onGo={vi.fn()} />)
    expect(form).toMatch(/checked=""\/>Nobody spends anything on it/)
    expect(form.match(/checked=""/g)).toHaveLength(1)
  } finally { selected.mockRestore() }
})

it('shows the old setup before editing, keeping the later count for the reveal', () => {
  const start = (room: Room) => inRouter(<Start {...props} content={room.content} view={writingView(room)}
    passing={false} onPass={vi.fn()} onHabit={vi.fn()} onGo={vi.fn()} waiting={false} />)
  const room = open()
  const habit = room.content.habits.find(h => h.id === nextId)!
  expect(habit.state).toBe('dead')
  expect(start(newRoom(sample))).not.toContain('may be out of date')
  const html = start(room)
  expect(html.includes('may be out of date')).toBe(true)
  expect(html).toContain(habit.team)
  expect(html).toContain(share(habit.early))
  expect(html).not.toContain(share(habit.later))
})

it('puts a listed old note ahead of an unlisted drop in a loaded season', () => {
  const season = seasonOf(soloFiles(true))
  const { content, data } = season
  expect(data.madeUp).toBe(true)
  const old = content.habits.find(h => h.state === 'dead')!
  const start = content.scenes[0]!.habitId
  data.oldNotes.push({ keptBy: content.habits.find(h => h.id === start)!.team, habitId: old.id })
  const other = { ...old, id: 'unlisted' }
  const maps = [{ ...content, habits: [other, ...content.habits],
    scenes: [...content.scenes, { ...content.scenes[0]!, habitId: other.id }] }]
  const selected = vi.spyOn(source, 'selected', 'get').mockReturnValue(season)
  try {
    expect(oldNotes(data).find(n => n.habit.id === old.id)?.habit.state).toBe('dead')
    expect(oldSetup(other)).toBe(false)
    expect(anotherHabit(start, maps)).toBe(old.id)
  } finally { selected.mockRestore() }
})

it('compares only moving paths with the old spot and dates both counts', () => {
  const room = seal(open())
  const { scene } = recordOf(room)
  const walk = (name: string) => {
    const place = room.content.places[scene.id]!.find(p => p.name === name)!
    return reveal(send(room, { type: 'lock', roundId: room.now.id,
      draft: { path: place.routeFrom[1], endLevel: place.level, leaveAt: 0, stamp: null } }))
  }
  const shown = walk('Top stairs')
  const { habit, reading } = shown.shown[0]!
  expect(reading.arrivals[0]?.at).toBeNull()
  const html = page(shown)
  for (const c of [habit.early, habit.later]) expect(html.includes(share(c) + ', ' + dates(c))).toBe(true)
  expect(html).toContain('The only path went around that spot.')
  const crossing = walk('Far shed')
  expect(crossing.shown[0]!.reading.arrivals[0]!.at).toBeGreaterThan(0)
  expect(page(crossing)).toContain('The only path went into that spot.')
  expect(page(reveal(room))).not.toContain('went around')
  const player = scene.players.find(p => p.seat === 1)!
  const held = send(room, { type: 'lock', roundId: room.now.id, draft: {
    path: [{ x: player.x, y: player.y }], endLevel: player.level, leaveAt: 0, stamp: null, hold: true,
  } })
  expect(page(reveal(held))).toContain('Everyone who answered stayed put.')
})

it('counts the paths around an old spot, and says nothing when a path is too close to call', () => {
  const path = (seat: 1 | 2 | 3, at: number | null, hold?: true) => ({ answer: { seat, hold }, arrival: { seat, at, cleared: false } })
  const say = (list: ReturnType<typeof path>[], sure = true) => oldPaths({
    answers: list.map(p => p.answer), reading: { arrivals: list.map(p => p.arrival), sure },
  } as unknown as Parameters<typeof oldPaths>[0])
  expect(say([path(1, null), path(2, 4), path(3, null)])).toBe('2 of 3 paths went around that spot.')
  expect(say([path(1, 3), path(2, 4)])).toBe('0 of 2 paths went around that spot.')
  expect(say([path(1, null), path(2, null), path(3, null, true)])).toBe('2 of 2 paths went around that spot.')
  expect(say([path(1, null), path(2, 4)], false)).toBe('')
})

it('uses the recorded goal through finish and reload even if the visitor chose a clear', async () => {
  const session = recording as unknown as RecordedSession
  const first = session.rounds[0]!
  const { recordedOn, sawRoundBefore, wording, kind } = first
  const run = { ...session, recordedOn, sawRoundBefore, wording, kind, id: 'test', sceneId: sample.scenes[first.scene]!.scene.id }
  const room = seal(newRoom({ ...sample, recorded: [run] }), first.wording)
  const result = unpackRoom(packRoom(await recordedRoom(room, run)), room.content)
  const view = viewFor('coach', result)
  if (view.phase !== 'revealed') throw Error('Missing reveal')
  expect(view.now.goals).toEqual(first.goals)
  expect(room.now.goals).not.toEqual(first.goals)
  const goal = GOALS.find(g => g.goal.how === first.goals[0]!.how)!.say
  expect(page(result).split('They tried again')[0]).toContain(goal)
  const form = inRouter(<LastLine {...props} world={sample.world} shown={view.now} recorded onGo={vi.fn()} onBack={vi.fn()} />)
  expect(form).toContain(goal)
  expect(form).toContain('Nobody uses an ability here')
  const done = send(result, { type: 'finish', roundId: result.now.id, leftOpen: false, who: 'Everyone',
    withWhat: 'no ability here', when: 'when we go in', skipIf: 'they move it' })
  const card = page(unpackRoom(packRoom(done), room.content))
  expect(card).toContain(goal)
  expect(card).toContain('Nobody uses an ability here when we go in unless they move it.')
})

it.each(GOALS)('lets the live coach show an empty round and leave it open for $say', ({ goal }) => {
  const coach = (view: View, initialSide: '' | 'last' | 'compare' = '') => inRouter(<InLiveRoom value={true}>
    <CoachScreen {...props} view={view} initialSide={initialSide} send={vi.fn()} ticket={null} onNew={vi.fn()} />
  </InLiveRoom>)
  const start = (room: Room) => send(room, { type: 'seal', roundId: room.now.id, wording: 'Check it.', goals: [goal] })
  const first = start(newRoom(sample))
  const waiting = viewFor('coach', first)
  if (waiting.phase !== 'coach-waiting') throw Error('Missing clock')
  const early = coach({ ...waiting, revealFrom: new Date(Date.now() + first.revealAfter).toISOString() })
  expect(early).toMatch(/<button[^>]*disabled[^>]*>Show it in/)
  expect.soft(coach(waiting).match(/<button[^>]*>Show it with 0 of 5/)?.[0]).toMatch(/^<button(?![^>]*disabled)/)
  const one = reveal(first)
  const two = reveal(start(send(one, { type: 'next', roundId: one.now.id })))
  const view = viewFor('coach', two)
  for (const html of [coach(view), coach(view, 'compare'), coach(view, 'last')]) {
    expect.soft(html.includes('Nobody answered')).toBe(true)
    expect.soft(html.match(/data-arrow=|Too close to call|Which seat\?|This is your job|The words left this open/)?.[0]).toBeUndefined()
  }
  const done = send(two, { type: 'finish', roundId: two.now.id, leftOpen: true, who: '', withWhat: '', when: '', skipIf: '' })
  const card = page(done)
  expect(card).toContain('Nobody answered')
  expect(card).toContain('Still open: nobody has this job.')
  expect(card.match(/No arrow from you/g)).toHaveLength(waiting.round.scene.players.filter(p => p.seat).length)
})
