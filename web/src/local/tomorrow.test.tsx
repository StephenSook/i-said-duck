import type { ClientMsg, Habit, SceneRecord, Seat, SessionOpened, Shown } from '@duck/contracts'
import table from '../../../apps/android/room/src/test/resources/last-line.json'
import { finalLine, lastLine, playerLine } from './lines.ts'
import { readFileSync } from 'node:fs'
import { useState } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- Render without a browser
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { madeUp } from '../content.ts'
import { CoachScreen } from '../routes/Coach.tsx'
import { packRoom, unpackRoom } from './pack.ts'
import { BigScreen } from '../routes/Screen.tsx'
import { PlayScreen } from '../routes/Play.tsx'
import { Reveal } from '../reveal/Reveal.tsx'
import { seasonId } from '../source/index.ts'
import { keep } from './keep.ts'
import { Results, Retry, Saved } from '../routes/Saved.tsx'
import { saveDetails, SaveSession } from '../ui/SaveSession.tsx'
import { LastLine } from '../ui/CoachForms.tsx'
import { GOALS } from '../ui/words.ts'
import { apply, readRound, newRoom, recordOf, SEATS, viewFor, type Room } from './room.ts'
import { connect, type Heard } from './link.ts'
import { remove, save, watchCleanup } from './session.ts'
import { endVisit, forgetSentence, keepingSentences, keepSentences, rememberSentence, sentences } from './library.ts'
import { completedRetry, retryRoom, unusedRound } from './retry.ts'
import { placesFor } from '../ground.ts'

vi.mock('../ui/motion.ts', () => ({ useStill: () => true, useClock: () => [3] }))
vi.mock('../ui/Shell.tsx', () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }))

const roomId = 'a'.repeat(22)
const sessionId = 'b'.repeat(22)
const key = 'c'.repeat(22)
const finish = {
  type: 'finish', roundId: 'round-1', who: 'Seat 1', withWhat: 'a drone',
  when: 'before we go in', skipIf: 'their alarm box is gone', leftOpen: false,
} as const
const step = (room: Room, msg: ClientMsg) => {
  const result = apply(room, msg.type === 'lock' ? 1 : 'coach', msg, { now: 1, hash: 'sample' })
  if ('refused' in result) throw Error(result.refused.why)
  return result.room
}
function played() {
  const room = newRoom(madeUp, { id: roomId, revealAfter: 0 })
  const roundId = room.now.id
  const sealed = step(room, { type: 'seal', roundId, wording: 'Check the corner.', goals: [GOALS[0]!.goal] })
  const path = madeUp.places[room.now.sceneId]!.find(p => p.name === 'The corner')!.routeFrom[1]
  const locked = step(sealed, { type: 'lock', roundId, draft: { path, leaveAt: 0, stamp: { ability: 'Drone', at: 1 }, endLevel: 0 } })
  return step(locked, { type: 'reveal', roundId })
}

function savedExample(): SessionOpened {
  const room = step(played(), finish)
  const shown = room.shown[0]!
  const { path, stamp, leaveAt, endLevel } = shown.answers[0]!
  const view = viewFor('coach', room)
  if (view.phase !== 'finished') throw Error('Missing card')
  return { visitorToken: key, mine: { path, stamp, leaveAt, endLevel },
    session: { id: sessionId, rounds: [shown], line: view.line, card: view.card, savedAt: shown.sealedAt } }
}

it('shows a poster while opening a saved link and a way home for a missing link', () => {
  storage()
  const page = (hash: string) => render(<MemoryRouter initialEntries={['/saved' + hash]}><Saved /></MemoryRouter>)
  const opening = page('#' + sessionId)
  const missing = page('')
  for (const html of [opening, missing]) {
    expect(html).toContain('poster-card')
    expect(html).toContain('quiet-art')
    expect(html).toContain('big-title')
  }
  expect(opening.match(/Opening/g)).toHaveLength(1)
  expect(missing).toContain('href="/"')
})

it('credits the reviewer of the retry and leaves unreviewed practice alone', () => {
  const { session } = savedExample()
  const other = unusedRound(session.rounds)!
  const page = (approvedAt: string) => render(<MemoryRouter>
    <Retry session={session} other={{ ...other, approvedBy: 'agent', approvedAt }} progress={null} back={vi.fn()} />
  </MemoryRouter>)
  const approved = page(other.approvedAt)
  expect(approved).toContain('An AI agent judged these rounds alike enough to compare. No person has checked them.')
  expect(approved).toContain('poster-card')
  expect(approved).toContain('big-title')
  expect(approved).toContain('coach-beside')
  expect(page('')).not.toMatch(/approved this pair|AI agent|No person has checked them/)
})

it('compares a retry with the last of two saved rounds', () => {
  const { session } = savedExample()
  const last = session.rounds[0]!
  session.rounds.unshift({ ...last, id: 'earlier', wording: 'Watch the gate.' })
  const other = unusedRound(session.rounds)!
  const room = retryRoom(last, other)
  const roundId = room.now.id
  const sealed = step(room, { type: 'seal', roundId, wording: 'Go to the shed.', goals: last.goals })
  const path = placesFor(other.scene)!.find(p => p.name === 'Far shed')!.routeFrom[1]
  const locked = step(sealed, { type: 'lock', roundId, draft: { path, stamp: null, leaveAt: 0, endLevel: 0 } })
  const progress = step(locked, { type: 'reveal', roundId })
  const html = render(<MemoryRouter><Retry session={session} other={other} progress={progress} back={vi.fn()} /></MemoryRouter>)
  const [, saved, retry] = html.split('<section')
  expect(retry).toContain('Go to the shed.')
  expect(saved).toContain(last.wording)
  expect(saved).not.toContain('Watch the gate.')
})

it('offers a retry only with an unused round of this habit', () => {
  const reply = savedExample()
  const page = () => render(<MemoryRouter><Results reply={reply} fault={null} /></MemoryRouter>)
  expect(page()).toContain('Try a similar round')
  const first = reply.session.rounds[0]!
  const second = madeUp.scenes.find(r => r.scene.id !== first.scene.id && r.habitId === first.habit.id)!
  reply.session.rounds.push({ ...first, id: 'round-2', scene: second.scene })
  expect(page()).toContain('No other round for this habit.')
  expect(page()).not.toContain('Try a similar round')
})

afterEach(() => vi.unstubAllGlobals())

it('remembers a completed retry on this saved page only', () => {
  storage()
  const reply = savedExample()
  const page = () => render(<MemoryRouter><Results reply={reply} fault={null} /></MemoryRouter>)
  const scene = unusedRound(reply.session.rounds)!.scene.id
  expect(page()).toContain('Try a similar round')
  completedRetry(sessionId, scene)
  expect(page().includes('No other round for this habit.')).toBe(true)
  reply.session.id = 'd'.repeat(22)
  expect(page()).toContain('Try a similar round')
})

it('has a separate made-up practice for the bundled room after it opens', () => {
  const example: { madeUp: boolean; scenes: SceneRecord[]; habits: Habit[] } = JSON.parse(readFileSync(
    new URL('../../../server/rounds/made-up.json', import.meta.url), 'utf8'))
  const reply = savedExample()
  const old = reply.session.rounds[0]!
  const habit = example.habits[0]!
  expect(example.madeUp && table.madeUp).toBe(true)
  expect(habit).toMatchObject(table.now.habit)
  reply.session.card = table.card
  reply.session.rounds = example.scenes.map(({ scene, habitId, spot }, i) => ({
    ...old, id: 'round-' + (i + 1), habit, scene, notes: { ...old.notes, habitId, spot },
    answers: [], seats: old.seats.map(s => ({ ...s, state: 'no-answer' })),
  }))
  expect(reply.session.rounds.length).toBeGreaterThan(0)
  const html = render(<MemoryRouter><Results reply={reply} fault={null} /></MemoryRouter>)
  expect(html.includes('Try a similar round')).toBe(true)
  expect(html).toContain(table.live[0]!.line)
  const practice = unusedRound(reply.session.rounds)!
  const last = reply.session.rounds.at(-1)!
  expect(practice.habitId).toBe(last.habit.id)
  expect(practice.scene.madeUp).toBe(true)
  expect(unusedRound([...reply.session.rounds, { ...last, scene: practice.scene }])).toBeUndefined()
  const room = retryRoom(last, practice)
  const roundId = room.now.id
  const sealed = step(room, { type: 'seal', roundId, wording: last.wording, goals: last.goals })
  expect(sealed.now.answers).toHaveLength(0)
  const path = placesFor(practice.scene)!.find(p => p.name === 'Low road')!.routeFrom[1]
  const locked = step(sealed, { type: 'lock', roundId, draft: { path, stamp: null, leaveAt: 0, endLevel: 0 } })
  const next = step(locked, { type: 'reveal', roundId }).shown[0]!
  expect(next.answers).toHaveLength(1)
  expect(next.seats.filter(s => s.state === 'no-answer')).toHaveLength(4)
  expect(next.notes.spot).toEqual(last.notes.spot)
})

function coachShows(shown: Shown, role: 'coach' | 'screen' | 1) {
  let wire!: Heard
  const send = vi.fn()
  const link = connect({ roomId, token: key, remember: false, dial: (_, events) => {
    wire = events
    return { close() {}, send }
  } })
  wire.open()
  wire.message({ type: 'welcome', role, token: key })
  wire.message({ type: 'view', view: { phase: 'revealed', now: shown, before: null, control: null } })
  return { link, send }
}

function storage() {
  for (const name of ['sessionStorage', 'localStorage']) {
    const data: Record<string, string> = {}
    vi.stubGlobal(name, Object.defineProperties(data, {
      getItem: { value: (key: string) => data[key] ?? null },
      setItem: { value: vi.fn((key: string, value: string) => { data[key] = value }) },
      removeItem: { value: vi.fn((key: string) => { delete data[key] }) },
    }))
  }
  return () => JSON.stringify([sessionStorage, localStorage])
}

it('keeps unreadable rows through another save, opt-in and a single deletion', () => {
  storage()
  const shown = played().shown[0]!
  const damaged = [null, { id: shown.sealHash, wording: 'Still here.', madeUp: true }]
  sessionStorage.setItem('duck-sentences', JSON.stringify(damaged))
  expect(rememberSentence(roomId, shown)).toBe(true)
  expect(sentences()).toHaveLength(1)
  expect(JSON.parse(sessionStorage.getItem('duck-sentences')!)).toEqual(expect.arrayContaining(damaged))
  expect(keepSentences(true)).toBe(true)
  expect(rememberSentence(roomId, shown)).toBe(true)
  expect(forgetSentence(shown.sealHash)).toBe(true)
  expect(JSON.parse(localStorage.getItem('duck-sentences')!).rows).toEqual(damaged)
})

it('keeps Delete for this room on a fresh render after storage rejected the key', () => {
  storage()
  vi.stubGlobal('location', { origin: 'https://example.test' })
  vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw Error('full') })
  const id = 'd'.repeat(22)
  expect(saveDetails(id, { id: sessionId, deleteKey: key })).toBe(false)
  expect(render(<SaveSession roomId={roomId} boxed />)).toBe('')
  const page = render(<SaveSession roomId={id} boxed />)
  expect(page).toContain('Delete this session')
  expect(page).toContain('Keep this page open')
  expect(page).not.toContain(key)
})

it('distinguishes missing and broken delete details and makes no promise of five answers', () => {
  storage()
  vi.stubGlobal('location', { origin: 'https://example.test' })
  const page = () => render(<SaveSession roomId={roomId} />)
  expect(page()).toBe('')
  localStorage.setItem('duck-saved-' + roomId, JSON.stringify({ id: sessionId, deleteKey: key }))
  expect(page()).toContain('Delete this session')
  expect.soft(page()).toContain('then see the saved answers')
  for (const bad of ['{', JSON.stringify({ id: sessionId })]) {
    localStorage.setItem('duck-saved-' + roomId, bad)
    expect.soft(page()).toContain('could not read the saved details')
    expect(page()).not.toContain('Delete this session')
  }
})

it('names only the early patches in the round notes, including misses', () => {
  const room = played()
  const habit = structuredClone(room.shown[0]!.habit)
  for (const box of habit.boxes) box.patch = box.part === 'later' ? '9.9' : box.hit ? '0.2' : '0.1'
  const view = viewFor(1, { ...room, phase: 'drawing', content: { ...room.content, habits: [habit] } })
  if (view.phase !== 'drawing') throw Error('Missing round')
  expect(view.round.notes.text).toContain('2 patches, 0.1 to 0.2')
  expect(view.round.notes.text).not.toContain('9.9')
})

it('brings a correction from another coach tab into this tab\'s list', () => {
  storage()
  let heard!: Heard
  connect({ roomId, token: key, remember: false, dial: (_, events) => {
    heard = events
    return { send: () => {}, close: () => {} }
  } })
  heard.open()
  heard.message({ type: 'welcome', role: 'coach', token: key })
  const room = played()
  const see = (now: Room) => {
    const view = viewFor('coach', now)
    if (view.phase !== 'revealed') throw Error('Expected a reveal')
    heard.message({ type: 'view', view })
    return sentences()!.map(row => row.result)
  }
  const [before] = see(room)
  const roundId = room.now.id
  const corrected = readRound(room, roundId, [])
  expect(see(corrected)).not.toEqual([before])
  expect(see(readRound(corrected, roundId, null))).toEqual([before])
  forgetSentence(sentences()![0]!.id)
  expect(see(readRound(room, roundId, []))).toEqual([])
})

it.each(['the next round', 'a group with the same words'])('brings a correction into the list when this tab first sees it in %s', where => {
  storage()
  let heard!: Heard
  connect({ roomId, token: key, remember: false, dial: (_, events) => {
    heard = events
    return { send: () => {}, close: () => {} }
  } })
  const join = () => { heard.open(); heard.message({ type: 'welcome', role: 'coach', token: key }) }
  const result = () => sentences()!.map(row => row.result)
  join()
  const room = played()
  const view = viewFor('coach', room)
  heard.message({ type: 'view', view })
  const [before] = result()
  heard.lost('left')
  const corrected = readRound(room, room.now.id, [])
  join()
  if (where === 'the next round') heard.message({ type: 'view', view: viewFor('coach', step(corrected, { type: 'next', roundId: room.now.id })) })
  else {
    if (view.phase !== 'revealed') throw Error('Expected a reveal')
    const now = { ...view.now, id: 'made-up-later', sealHash: 'made-up-later' }
    heard.message({ type: 'view', view: { ...view, now, before: null, control: corrected.shown.at(-1)! } })
  }
  const row = sentences()!.find(r => r.id === room.shown.at(-1)!.sealHash)
  expect(row).toBeDefined()
  expect(row!.result).not.toBe(before)
})

it('keeps saved sentence results on the map where they were tried', () => {
  storage()
  const shown = played().shown[0]!
  rememberSentence(roomId, shown)
  expect(sentences([], shown.habit)).toHaveLength(1)
  expect(sentences([], { ...shown.habit, map: 'rooftops' })).toEqual([])
})

it('keeps new wording in the tab and drops old history that had no consent', () => {
  storage()
  const shown = played().shown[0]!
  rememberSentence(roomId, shown)
  expect(sessionStorage.getItem('duck-sentences')).toContain(shown.wording)
  expect(localStorage.getItem('duck-sentences')).toBeNull()
  localStorage.setItem('duck-sentences', JSON.stringify([{ ...sentences()![0], id: 'legacy' }]))
  expect(sentences()?.map(row => row.id)).toEqual([shown.sealHash])
  expect(localStorage.getItem('duck-sentences')).toBeNull()
  vi.mocked(sessionStorage.removeItem).mockImplementationOnce(() => { throw Error('blocked') })
  endVisit()
  expect(sentences()).toEqual([])
})

it('keeps only with a tick, shows the tick at the next visit and erases the lasting copy on untick', () => {
  storage()
  const shown = played().shown[0]!
  rememberSentence(roomId, shown)
  expect(localStorage.getItem('duck-sentences')).toBeNull()
  expect(keepSentences(true)).toBe(true)
  expect(localStorage.getItem('duck-sentences')).toContain(shown.wording)
  endVisit()
  expect(keepingSentences()).toBe(true)
  rememberSentence('another', { ...shown, sealHash: 'next', wording: 'Hold here.' })
  expect(localStorage.getItem('duck-sentences')).toContain('Hold here.')
  expect(sentences()).toHaveLength(2)
  endVisit()
  expect(sentences()?.map(r => r.wording)).toEqual(['Hold here.', shown.wording])
  expect(keepSentences(true)).toBe(true)
  vi.mocked(localStorage.removeItem).mockImplementationOnce(() => { throw Error('blocked') })
  expect(keepSentences(false)).toBe(false)
  expect(localStorage.getItem('duck-sentences')).toContain(shown.wording)
  expect(keepSentences(false)).toBe(true)
  expect(localStorage.getItem('duck-sentences')).toBeNull()
  expect(sentences()).toEqual([])
  expect(keepingSentences()).toBe(false)
  rememberSentence(roomId, shown)
  expect(keepSentences(true)).toBe(true)
  expect(forgetSentence()).toBe(true)
  expect(keepingSentences()).toBe(false)
  expect(localStorage.getItem('duck-sentences')).toBeNull()
  endVisit()
  expect(sentences()).toEqual([])
})

it('replaces the result when Back adds an arrow under the same seal', () => {
  storage()
  const shown = played().shown[0]!
  rememberSentence(roomId, shown)
  expect(sentences()![0]!.result).toBe('Seat 1 has the job. 1 arrow, 1 plan.')
  rememberSentence(roomId, { ...shown, reading: { ...shown.reading, groups: [[1], [2]] } })
  expect(sentences()).toEqual([expect.objectContaining({ result: expect.stringContaining('2 arrows') })])
})

it('clears the room and the saved id even if a write failed at save', async () => {
  storage()
  const shown = played().shown[0]!
  rememberSentence(roomId, shown)
  expect(keepSentences(true)).toBe(true)
  endVisit()
  rememberSentence(sessionId, { ...shown, sealHash: 'retry' })
  rememberSentence('another', { ...shown, sealHash: 'other' })
  vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw Error('full') })
  const notice = vi.fn()
  const stop = watchCleanup(roomId, notice)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ id: sessionId, deleteKey: key }))
    .mockResolvedValueOnce(new Response(null, { status: 204 })))
  const saved = await save(roomId, key)
  expect(notice).toHaveBeenCalledWith(expect.stringContaining('browser'))
  localStorage.setItem('duck-saved-' + roomId, JSON.stringify(saved))
  expect(sentences()?.some(r => r.room === roomId)).toBe(true)
  await remove(sessionId, key)
  expect(sentences()?.map(r => r.id)).toEqual(['other'])
  expect(localStorage.getItem('duck-sentences')).toContain('other')
  stop()
})

it('reports a blocked cleanup and retries after the server link is gone', async () => {
  storage()
  rememberSentence(roomId, played().shown[0]!)
  localStorage.setItem('duck-saved-' + roomId, JSON.stringify({ id: sessionId, deleteKey: key }))
  const notice = vi.fn()
  const stop = watchCleanup(roomId, notice)
  vi.mocked(sessionStorage.removeItem).mockImplementationOnce(() => { throw Error('blocked') })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({}, { status: 404 })))
  await expect(remove(sessionId, key)).rejects.toMatchObject({ kind: 'cleanup' })
  expect(notice).toHaveBeenCalledWith(expect.stringMatching(/browser.*again/))
  expect(sentences()).toHaveLength(1)
  await expect(remove(sessionId, key)).rejects.toMatchObject({ kind: 'missing' })
  expect(sentences()).toEqual([])
  expect(notice).toHaveBeenLastCalledWith('')
  stop()
})

it('keeps only coach sentences and results, once per reveal, until the link is deleted', async () => {
  const text = storage()
  const shown = played().shown[0]!
  coachShows(shown, 1)
  coachShows(shown, 'screen')
  expect(text()).not.toContain(shown.wording)
  coachShows(shown, 'coach')
  coachShows(shown, 'coach')
  expect(text().split(shown.wording)).toHaveLength(2)
  expect(text()).toContain(shown.habit.ability)
  expect(text()).toContain('1 plan')
  expect(text()).not.toMatch(/path|stamp|answers|salt|token|deleteKey/)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ id: sessionId, deleteKey: key }))
    .mockResolvedValueOnce(Response.json({}, { status: 403 })).mockResolvedValueOnce(new Response(null, { status: 204 })))
  await save(roomId, key)
  rememberSentence('another', { ...shown, wording: 'Wait.', sealHash: 'other' })
  rememberSentence(sessionId, { ...shown, wording: 'Again.', sealHash: 'retry' })
  await expect(remove(sessionId, key)).rejects.toThrow()
  expect(text()).toContain(shown.wording)
  await remove(sessionId, key)
  expect(text()).not.toContain(shown.wording)
  expect(text()).not.toContain('Again.')
  expect(text()).toContain('Wait.')
})

it('lists each attempt newest first and erases one or all', () => {
  const text = storage()
  const shown = played().shown[0]!
  rememberSentence('test', { ...shown, sealedAt: '2030-02-02', sealHash: 'later' })
  rememberSentence('test', { ...shown, sealedAt: '2030-02-01', sealHash: 'earlier' })
  expect(sentences()?.map(s => s.id)).toEqual(['later', 'earlier'])
  expect(forgetSentence('later')).toBe(true)
  expect(sentences()?.map(s => s.id)).toEqual(['earlier'])
  expect(forgetSentence()).toBe(true)
  expect(text()).toBe('[{},{}]')
})

it('treats an already missing link as deleted and leaves other practice alone', async () => {
  storage()
  const shown = played().shown[0]!
  rememberSentence(sessionId, shown)
  rememberSentence('practice', { ...shown, sealHash: 'keep' })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status: 404 })))
  await expect(remove(sessionId, key)).rejects.toMatchObject({ kind: 'missing' })
  expect(sentences()?.map(s => s.id)).toEqual(['keep'])
})

it('requires a marked goal for a job and exactly one seat on the coach link', () => {
  const shown = played().shown[0]!
  const { link, send } = coachShows(shown, 'coach')
  const unclear = { ...finish, who: 'Seat 1 or 2' }
  link.send(unclear)
  expect(send).not.toHaveBeenCalledWith(unclear)
  shown.reading = { ...shown.reading, goalsMet: [false], arrivals: shown.reading.arrivals.map(a => ({ ...a, cleared: false })), sure: false }
  link.send(finish)
  expect(send).not.toHaveBeenCalledWith(finish)
  const open = { ...finish, leftOpen: true }
  link.send(open)
  expect(send).toHaveBeenCalledWith(open)
})

it('keeps empty, copied and unrelated cues off the card and off the wire', () => {
  const room = played()
  const shown = room.shown[0]!
  expect(shown.reading.goalsMet).toContain(true)
  const { link, send } = coachShows(shown, 'coach')
  for (const skipIf of [' ', 'CHECK the corner!', finish.when, 'Seat 1 checks it with a drone', 'we go in early', 'no chance at all']) {
    const msg = { ...finish, skipIf }
    expect(apply(room, 'coach', msg, { now: 2 })).toMatchObject({ refused: { field: 'skipIf' } })
    link.send(msg)
    expect(send).not.toHaveBeenCalledWith(msg)
    expect(link.get().fault).toContain('Skip it if')
  }
  link.send(finish)
  expect(send).toHaveBeenCalledWith(finish)
  expect(step(room, finish).card).toMatchObject({ skipIf: finish.skipIf, others: shown.habit.others })
})

it('accepts an opponent or device cue without guessing what the coach saw', () => {
  const room = played()
  const { link, send } = coachShows(room.shown[0]!, 'coach')
  for (const skipIf of ['I see their alarm box is gone', 'Their alarm box is disabled', 'The turret flashes',
    'They have no chance', 'They hope to win at all costs', 'their box is gone or they move', 'their box is gone. They move.']) {
    const msg = { ...finish, skipIf }
    expect(step(room, msg).card?.skipIf).toBe(skipIf)
    link.send(msg)
    expect(send).toHaveBeenCalledWith(msg)
  }
})

it.each(['correct', 'undo', 'undo to team', 'undo to pick'] as const)('submits only the current draft after %s', action => {
  storage()
  const slot = 'duck-line-test'
  const room = newRoom(madeUp, { revealAfter: 0 })
  const roundId = room.now.id
  const team = action === 'undo to team' || action === 'undo to pick'
  room.phase = 'drawing'
  room.now.goals = team ? [GOALS[0]!.goal, GOALS[2]!.goal] : [GOALS[0]!.goal]
  room.now.answers = SEATS.map(seat => {
    const { x, y, level } = recordOf(room).scene.players.find(p => p.seat === seat)!
    return { seat, roundId, hold: true, path: [{ x, y }], endLevel: level, leaveAt: 0, stamp: null }
  })
  const original = step(room, { type: 'reveal', roundId }).shown[0]!
  const corrected = { ...original, coachReading: [2] as Seat[] }
  const [before, after] = action === 'correct' ? [original, corrected] as const : [corrected, original] as const
  const assigned = { who: 'Seat 2', withWhat: 'a flash', when: 'at the gate', skipIf: 'their box is gone', leftOpen: false }
  const open = { who: '', withWhat: '', when: '', skipIf: '', leftOpen: true }
  const prior = { ...assigned, who: 'Seat 1', when: 'now' }
  keep(slot, team ? prior : open)
  keep(slot + '-pick', action === 'undo to pick')
  keep(slot + '-coach-[2]', assigned)
  const onGo = vi.fn()
  // Keep the form mounted as the other tab changes the reading.
  function Changing() {
    const [changed, setChanged] = useState(false)
    const shown = changed ? after : before
    const form = LastLine({ shown, slot, world: madeUp.world, busy: false, fault: null, onGo, onBack: vi.fn() })
    if (!changed) setChanged(true)
    else form.props.onSubmit({ preventDefault() {} })
    return form
  }
  render(<MemoryRouter><Changing /></MemoryRouter>)
  const expected = {
    correct: assigned, undo: open,
    'undo to team': { ...prior, who: 'Everyone', withWhat: 'no ability here' },
    'undo to pick': { ...prior, who: "Coach's pick: Seat 1" },
  }
  expect(onGo).toHaveBeenCalledWith(expected[action])
})

it('offers a seat only when a marked goal matches, even if the reading is uncertain', () => {
  const shown = played().shown[0]!
  const form = () => render(<MemoryRouter><LastLine world={madeUp.world} slot="test" shown={shown}
    busy={false} fault={null} onGo={vi.fn()} onBack={vi.fn()} /></MemoryRouter>)
  shown.reading = { ...shown.reading, sure: false, goalsMet: [true] }
  expect(form()).toContain('Which seat?')
  for (const sure of [false, true]) {
    shown.reading = { ...shown.reading, sure, goalsMet: [false], arrivals: shown.reading.arrivals.map(a => ({ ...a, cleared: false })) }
    const html = form()
    expect(html).not.toMatch(/Which seat|Who checks it|Choose who/)
    expect(html).toContain('Change the words')
    expect(html).toContain('Leave this open on purpose.')
  }
})

it('a recorded miss stays open even when the old habit has gone', () => {
  const room = played()
  const shown = room.shown[0]!
  room.recordings = { [shown.id]: { people: 1, recordedOn: '2030-01-01', sawRoundBefore: false } }
  shown.habit = { ...shown.habit, state: 'dead' }
  shown.reading = { ...shown.reading, goalsMet: [false], arrivals: shown.reading.arrivals.map(a => ({ ...a, cleared: false })) }
  expect(apply(room, 'coach', finish, { now: 2 })).toMatchObject({ refused: { field: 'leftOpen' } })
  const open = step(room, { ...finish, leftOpen: true, skipIf: '' })
  expect(viewFor('coach', open)).toMatchObject({ line: 'Still open: nobody has this job.' })
})

it('deleting the last sentence keeps permission to save the next one', () => {
  storage()
  const shown = played().shown[0]!
  expect(keepSentences(true)).toBe(true)
  rememberSentence(roomId, shown)
  expect(sentences()).toHaveLength(1)
  expect(forgetSentence(shown.sealHash)).toBe(true)
  expect(sentences()).toEqual([])
  expect(keepingSentences()).toBe(true)
  rememberSentence(roomId, shown, 'next')
  endVisit()
  expect(sentences()?.map(s => s.id)).toEqual(['next'])
  forgetSentence()
  expect(keepingSentences()).toBe(false)
})

it.each(table.live)('finishes on the same line on all three screens: $name', row => {
  storage()
  expect(table.madeUp).toBe(true)
  const seat = row.seat as Seat
  const shown = { ...played().shown[0], ...table.now } as unknown as Shown
  // The phones' case file leaves the round boxes out. A real room always sends them.
  shown.habit = { ...shown.habit, boxes: [] }
  if (row.alive) shown.habit = { ...shown.habit, state: 'alive' }
  if (row.map) shown.scene = { ...shown.scene, map: row.map }
  const card = { ...table.card, leftOpen: !!row.leftOpen }
  const { mine, line } = row
  const roundId = row.gap || row.reload ? undefined : shown.id
  const view = { phase: 'finished' as const, roundId, line: finalLine(card), card, mine: row.sent ?? null }
  if (!row.reload) {
    for (const role of ['coach', 'screen', seat]) keep('duck-seen-test-' + role + '-' + seasonId, [shown])
  }
  if (roundId) {
    expect(lastLine(card, shown.habit, shown)).toBe(line)
    if (!row.map) expect(view.mine ?? playerLine(seat, card, shown, madeUp.world.places)).toBe(mine)
  }
  const props = { view, slot: 'test', send: vi.fn(), fault: null, busy: false }
  const text = (screen: React.ReactNode) => render(<MemoryRouter>{screen}</MemoryRouter>).replace(/<[^>]*>/g, '')
  const coach = text(<CoachScreen {...props} ticket={null} onNew={vi.fn()} />)
  expect.soft(coach).toContain(line)
  expect(coach.includes('What each player takes away')).toBe(!!roundId && !row.map)
  expect.soft(text(<BigScreen {...props} />)).toContain(line)
  const phone = text(<PlayScreen {...props} seat={seat} />)
  expect.soft(phone).toContain(mine ? mine + 'For everyone: ' + line : line)
  if (!mine) expect(phone).not.toContain('For everyone')
})

it('uses only the finished round to explain the line', () => {
  storage()
  const room = played()
  const shown = room.shown[0]!
  shown.goals = [GOALS[2]!.goal]
  const card = step(room, { ...finish, leftOpen: true }).card!
  for (const role of ['screen', 1]) {
    keep('duck-seen-test-' + role + '-' + seasonId, [shown])
    for (const roundId of [shown.id, 'round-2', undefined]) {
      const view = { phase: 'finished' as const, roundId, line: 'Still open.', mine: null, card }
      const html = render(<MemoryRouter>{role === 'screen' ? <BigScreen view={view} slot="test" />
        : <PlayScreen view={view} seat={1} send={vi.fn()} slot="test" fault={null} busy={false} />}</MemoryRouter>)
      expect.soft(html.includes('1 of 5 answered')).toBe(roundId === shown.id)
    }
  }
})

it('keeps a late arrow and a refusal distinct from empty seats', () => {
  const reply = savedExample()
  const shown = reply.session.rounds[0]!
  const start = (seat: number) => {
    const { x, y } = shown.scene.players.find(p => p.seat === seat)!
    return { path: [{ x, y }], endLevel: 0, hold: true as const, stamp: null, leaveAt: 0 }
  }
  shown.answers.push({ ...start(2), seat: 2, roundId: shown.id })
  shown.seats[1]!.state = 'opened-late'
  shown.seats[4]!.state = 'refused'
  reply.mine = start(5)
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } })
  const screens = [<Results key="saved" reply={reply} fault={null} />, <Reveal key="show" shown={shown} world={madeUp.world} />]
  for (const screen of screens) {
    const text = render(<MemoryRouter>{screen}</MemoryRouter>).replace(/<[^>]*>/g, '')
    expect.soft(text.includes('Seat 2: late arrow accepted.')).toBe(true)
    expect.soft(text.includes('Seat 5: arrow refused.')).toBe(true)
    expect.soft(text.includes('Seat 5 did not answer')).toBe(false)
    expect.soft(text.includes('no answer')).toBe(true)
  }
})

it('opens an old card on the last line and keeps its words until the coach fixes them', () => {
  storage()
  const saved = packRoom(step(played(), finish))
  saved.card!.skipIf = 'we are late'
  const room = unpackRoom(saved, madeUp)
  const view = { ...viewFor('coach', room), redo: room.redo }
  const html = render(<MemoryRouter><CoachScreen view={view} slot="test" ticket={null}
    onNew={vi.fn()} send={vi.fn()} fault={null} busy={false} /></MemoryRouter>)
  expect(html).toContain('The card rules changed.')
  for (const value of [finish.who, finish.withWhat, finish.when, saved.card!.skipIf]) {
    expect(html).toContain('value="' + value + '"')
  }
  expect(apply(room, 'coach', { ...finish, skipIf: saved.card!.skipIf }, { now: 2 })).toHaveProperty('refused.field', 'skipIf')
  const fixed = step(room, finish)
  expect(fixed.redo).toBeUndefined()
  expect(unpackRoom(packRoom(fixed), madeUp).phase).toBe('finished')
})
