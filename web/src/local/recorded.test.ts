import { page, inRouter } from './recorded.testing.ts'
import { createElement } from 'react'
import { renderToReadableStream } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- React renders test pages in memory
import { MemoryRouter } from 'react-router'
import { recordings } from './recordingMaps.ts'
import { Start } from '../routes/Start.tsx'
import { drawCard } from '../reveal/save.ts'
import { cardText } from '../reveal/say.ts'
import { CoachScreen } from '../routes/Coach.tsx'
import type { Draft, Seat, Shown } from '@duck/contracts'
import { expect, it, vi } from 'vitest'
import { headers, listings, madeUp, type RecordedSession, type Recording } from '../content.ts'
import { linkOf, readLink } from './useSteps.ts'
import { sealHolds } from './seal.ts'
import sample from '../../../content/made-up/recorded-session.json' with { type: 'json' }
import { ABILITIES } from '../ground.ts'
import { FIRST_WORDS } from '../ui/Sentence.tsx'
import { GOALS } from '../ui/words.ts'
import { apply, newRoom, SEATS, viewFor, type Room } from './room.ts'
import { afterLock, recordingFor, validDates } from './recorded.ts'
import { countLine, idleRun, recordedRoom, sharedStep } from './replay.ts'
import { keep } from './keep.ts'
import rows from '../source/recorded-answers.json' with { type: 'json' }
import { packRoom, unpackRoom } from './pack.ts'

const scene = madeUp.scenes[0]!.scene
const date = '2030-01-02'
const draft = (seat: Seat, place = 'The corner'): Draft => ({
  path: madeUp.places[scene.id]!.find(p => p.name === place)!.routeFrom[seat], stamp: null, leaveAt: 0, endLevel: 0,
})
const run: Recording = {
  madeUp: true, id: 'test', sceneId: scene.id, wording: FIRST_WORDS, people: 5,
  recordedOn: date, consent: date, kind: 'first', sawRoundBefore: false, reasons: [],
  answers: SEATS.map(seat => ({ ...draft(seat, seat <= 3 ? 'The corner' : 'Back yard'), seat, roundId: 'test' })),
}
function drawing(recorded: Recording[] = []) {
  const room = newRoom({ ...madeUp, recorded }, { revealAfter: 0 })
  const step = apply(room, 'coach', { type: 'seal', wording: FIRST_WORDS, roundId: room.now.id, goals: [GOALS[0]!.goal] }, { now: 1, salt: 'salt', hash: 'hash' })
  if ('refused' in step) throw Error(step.refused.why)
  return step.room
}
function lock(room: Room, seat: Seat) {
  const step = apply(room, seat, { type: 'lock', draft: draft(seat), roundId: room.now.id }, { now: 2 })
  if ('refused' in step) throw Error(step.refused.why)
  return afterLock(step.room)
}

const when = 'Somebody clear the alarm box in the first five seconds.'
function again(room: Room, wording?: string) {
  const roundId = room.now.id
  const next = apply(room, 'coach', wording === undefined ? { type: 'next', roundId }
    : { type: 'seal', roundId, wording, goals: [GOALS[2]!.goal] }, { now: 2 })
  if ('refused' in next) throw Error(next.refused.why)
  return next.room
}

function indexed() {
  const session = structuredClone(sample) as unknown as RecordedSession
  const [first, last] = session.rounds
  const answers = madeUp.scenes[1]!.scene.players.flatMap(({ seat, x, y, level }) => seat
    ? [{ seat, path: [{ x, y }], hold: true as const, endLevel: level, stamp: null, leaveAt: 0 }] : [])
  session.rounds.splice(1, 0, { ...last!, scene: 1, wording: when, sawRoundBefore: false, answers,
    reasons: [{ seat: 1, reason: { word: 'five', basis: 'chose-it', feel: 'sure' } }] })
  const [opening, ...later] = session.rounds.map(({ madeUp, scene, wording, kind, recordedOn, sawRoundBefore }) =>
    ({ madeUp, scene, wording, kind, recordedOn, sawRoundBefore }))
  const { group, consent, people } = session
  const room = drawing()
  const header = { ...opening!, group, consent, people, later }
  room.content.recorded = listings(madeUp.scenes, [header])
  const load = vi.fn(() => ({ default: [session] }))
  vi.doMock('../source/recorded-answers.json', load)
  return { room, load, session, first: first!, last: last! }
}

it('offers only exact retries of this group on this scene, with no answer in the next pad', async () => {
  const { room, load, session } = indexed()
  try {
    const other = when.replace('five', 'six')
    room.content.recorded.push({ ...room.content.recorded[0]!, id: 'another', index: 1, group: 'Group 2',
      later: [{ madeUp: true, scene: 1, wording: other, kind: 'new-words', recordedOn: date, sawRoundBefore: false }] })
    const start = recordingFor(room)!
    expect(load).not.toHaveBeenCalled()
    const first = await recordedRoom(room, start)
    expect(page(first)).toContain('They tried again')
    const writing = again(first)
    const pad = again(writing, when)
    const html = page(writing)
    expect.soft(html.includes('Say when. They tried this.')).toBe(true)
    expect.soft(html.includes(other)).toBe(false)
    expect.soft(recordingFor(again(writing, other))).toBeUndefined()
    expect.soft(recordingFor(again(writing, when.replace('five', 'four')))).toBeUndefined()
    expect.soft(recordingFor(again(writing, session.rounds[2]!.wording))).toBeUndefined()
    expect.soft(recordingFor({ ...pad, now: { ...pad.now, kind: 'same-words' } })).toBeUndefined()
    expect.soft(JSON.stringify(packRoom(pad)).includes('"word":"five"')).toBe(false)
    expect.soft(page(pad).includes('data-arrow=')).toBe(false)
    expect(recordingFor(pad)).toMatchObject({ wording: when, group: session.group })
    expect(page(pad)).toContain('Skip drawing')
    session.rounds[1]!.wording = other
    await expect(recordedRoom(pad, recordingFor(pad)!)).rejects.toThrow(/match/)
  } finally { vi.doUnmock('../source/recorded-answers.json') }
})

it('puts one coach button beside each recorded sentence, including the selected retry', async () => {
  const { room, session } = indexed()
  const { voices, voiceFor } = await import('./voices.ts')
  const added = session.rounds.slice(0, 2).map(({ wording, recordedOn }, i) => ({
    madeUp: true as const, group: session.group, index: 0, round: i + 1, wording, recordedOn,
    file: String(i).repeat(64) + '.mp3', consent: date, caption: i ? 'Test tone.' : undefined,
  }))
  const original = voices.splice(0)
  try {
    expect(page(room)).not.toContain('Hear the coach')
    voices.push(...added)
    expect(voiceFor(recordingFor(room)!)).toBe(added[0])
    const result = await recordedRoom(room, recordingFor(room)!)
    const html = page(result)
    expect(html.match(/Hear the coach/g)).toHaveLength(2)
    expect(html).toContain('Test tone.')
    expect(html).not.toContain('.mp3')
    const pad = again(again(result), when)
    expect(voiceFor(recordingFor(pad)!)).toBe(added[1])
    const retry = await recordedRoom(pad, recordingFor(pad)!)
    expect(page(unpackRoom(packRoom(retry), room.content))).toContain('Test tone.')
    added[0]!.consent = ''
    expect(page(await recordedRoom(room, recordingFor(room)!)).match(/Hear the coach/g)).toHaveLength(1)
  } finally {
    voices.splice(0, voices.length, ...original)
    vi.doUnmock('../source/recorded-answers.json')
  }
})

it('uses the actual scene when the original made-up session tried the same map again', async () => {
  const session = sample as unknown as RecordedSession
  const room = drawing()
  const second = session.rounds[1]!
  room.content.recorded = [{ ...run, ...session, madeUp: true }]
  const writing = again(await recordedRoom(room, recordingFor(room)!))
  expect(page(writing).includes(second.wording)).toBe(true)
  const pad = again(writing, second.wording)
  expect(pad.now.sceneId).toBe(scene.id)
  expect(again(writing, 'Other words.').now.sceneId).toBe(madeUp.scenes[0]!.similarId)
  const result = await recordedRoom(pad, recordingFor(pad)!)
  expect(result.shown[1]?.reasons).toEqual(second.reasons)
  const link = readLink(linkOf({ room: result, side: 'compare' }))!
  const shared = await sharedStep(again(newRoom(room.content), link.words), link)
  expect(shared.side).toBe('compare')
  expect(shared.room.shown[1]?.reasons).toEqual(second.reasons)
})

it('keeps the same words separate and names the retry on its drawing link', async () => {
  const { room, session } = indexed()
  try {
    const retry = session.rounds[1]!
    retry.wording = FIRST_WORDS
    retry.kind = 'same-words'
    retry.reasons = []
    const listing = room.content.recorded[0]!
    if (!('index' in listing)) throw Error('Expected an index')
    delete listing.later // old index with only first words
    const first = await recordedRoom(room, listing)
    const writing = again(first)
    expect(page(writing).includes('Same words again. They tried this.')).toBe(true)
    const pad = again(writing, FIRST_WORDS)
    expect(recordingFor(pad)?.kind).toBe('same-words')
    expect(readLink(linkOf({ room: pad, side: '' }))?.run).toBe('0.2')
    const second = await recordedRoom(pad, recordingFor(pad)!)
    expect(second.now.answers.every(a => a.hold)).toBe(true)
  } finally { vi.doUnmock('../source/recorded-answers.json') }
})

it('a shared retry pad waits for a lock or skip before loading either set of arrows', async () => {
  const { room, load } = indexed()
  try {
    const link = { round: madeUp.scenes[1]!.scene.id, step: 'draw', words: when, goals: [GOALS[2]!.goal], prior: ['0'], run: '0.2' }
    const fresh = newRoom(room.content, { sceneId: link.round })
    fresh.now.recordingId = link.run
    const { room: pad } = await sharedStep(again(fresh, when), link)
    expect(load).not.toHaveBeenCalled()
    expect(pad.shown).toEqual([])
    expect(recordingFor(pad)).toMatchObject({ wording: when })
    const back = unpackRoom(packRoom(pad), room.content)
    expect(readLink(linkOf({ room: back, side: '' }))).toEqual(link)
    const result = await recordedRoom(back, recordingFor(back)!)
    expect(result.shown.map(s => s.wording)).toEqual([FIRST_WORDS, when])
  } finally { vi.doUnmock('../source/recorded-answers.json') }
})

it('scores the chosen retry through comparison, sharing, finish and reload, then finds round three', async () => {
  const { room, first, last } = indexed()
  try {
    const opening = await recordedRoom(room, recordingFor(room)!)
    const pad = again(again(opening), when)
    const run = recordingFor(pad)
    expect(run).toBeDefined()
    const result = await recordedRoom(pad, run!)
    const shown = viewFor('coach', result)
    expect(shown).toMatchObject({ phase: 'revealed', before: { wording: first.wording, goals: first.goals },
      now: { wording: when, goals: last.goals, reading: { goalsMet: [false] }, feelCount: { sure: 1, guessing: 0 } } })
    expect(result.now.goals).toEqual([GOALS[2]!.goal])
    expect(JSON.stringify(packRoom(result))).not.toContain('"feel":')
    expect(page(result)).not.toContain('They tried again')
    expect(page(result)).toContain('Put both side by side')
    for (const side of ['', 'compare', 'last'] as const) {
      const link = readLink(linkOf({ room: result, side }))!
      const fresh = newRoom(room.content, { sceneId: link.round })
      fresh.now.recordingId = link.run
      const shared = await sharedStep(again(fresh, link.words), link)
      expect(shared.side).toBe(side)
      expect(viewFor('coach', shared.room)).toMatchObject({ phase: 'revealed', before: { wording: first.wording },
        now: { wording: when, goals: last.goals, reading: { goalsMet: [false] } } })
    }
    const finished = apply(result, 'coach', { type: 'finish', roundId: result.now.id, leftOpen: true,
      who: '', withWhat: '', when: '', skipIf: '' }, { now: 3 })
    if ('refused' in finished) throw Error(finished.refused.why)
    const back = unpackRoom(packRoom(finished.room), room.content)
    expect(back.card?.leftOpen).toBe(true)
    expect(page(back)).toContain(GOALS[0]!.say)
    expect(page(back)).toContain('Still open: nobody has this job.')
    expect(viewFor('coach', { ...back, phase: 'revealed' })).toMatchObject({
      now: { goals: last.goals, reading: { goalsMet: [false] } },
    })
    const cardLink = readLink(linkOf({ room: back, side: '' }))!
    const fresh = newRoom(room.content, { sceneId: cardLink.round })
    const opened = await sharedStep(again(fresh, cardLink.words), cardLink)
    expect(opened.room.phase).toBe('revealed')
    expect(opened.room.card).toBeNull()
    expect(await sealHolds(opened.room.id, opened.room.shown.at(-1)!)).toBe(true)
    const third = again(again(result), last.wording)
    expect(recordingFor(third)).toMatchObject({ wording: last.wording, sawRoundBefore: true })
    const final = await recordedRoom(third, recordingFor(third)!)
    expect(viewFor('coach', final)).toMatchObject({ phase: 'revealed', before: { wording: when },
      now: { wording: last.wording, reasons: last.reasons } })
  } finally { vi.doUnmock('../source/recorded-answers.json') }
})

it('reveals on lock five only when alone and keeps the first lock', () => {
  const four = SEATS.slice(0, 4).reduce(lock, drawing())
  expect(four.phase).toBe('drawing')
  expect(apply(four, 'coach', { type: 'reveal', roundId: four.now.id }, { now: 2 })).toMatchObject({ room: { phase: 'revealed' } })
  expect(lock({ ...four, passing: true }, 5).phase).toBe('drawing')
  const last = lock(four, 5)
  expect(last.phase).toBe('revealed')
  expect(lock(last, 5).shown).toHaveLength(1)
  expect(unpackRoom(packRoom(last), madeUp).shown).toEqual(last.shown)
})

it('requires consent and a real calendar day for every recording in the page data', () => {
  expect(validDates(run)).toBe(true)
  for (const bad of [{ consent: undefined }, { consent: '' }, { recordedOn: undefined }, { recordedOn: '2030-02-30' }]) {
    expect(validDates({ ...run, ...bad })).toBe(false)
  }
  for (const item of recordings.recorded) expect(validDates(item)).toBe(true)
  expect(rows).toHaveLength(recordings.recorded.length)
  expect(madeUp.recorded).not.toContain(run)
})

it('matches only this scene and sentence, never while passing or after a solo lock', () => {
  const room = drawing([run])
  expect(recordingFor(room)).toBe(run)
  expect(recordingFor(drawing())).toBeUndefined()
  expect(recordingFor({ ...room, passing: true })).toBeUndefined()
  expect(recordingFor(lock(room, 1))).toBeUndefined()
  for (const change of [{ sceneId: 'other' }, { wording: FIRST_WORDS + ' Go!' }, { consent: '' }]) {
    expect(recordingFor(drawing([{ ...run, ...change }]))).toBeUndefined()
  }
})

it('shares only a matching public recording and can move from it to a new sentence', async () => {
  const room = drawing([run])
  const link = { round: scene.id, words: FIRST_WORDS, step: 'reveal', goals: room.now.goals }
  const revealed = await sharedStep(room, link)
  expect(revealed.room.shown[0]?.answers).toHaveLength(5)
  expect(revealed.mine).toBeUndefined()
  expect((await sharedStep(room, { ...link, step: 'last' })).side).toBe('last')
  const next = madeUp.scenes[0]!.similarId
  const retry = await sharedStep({ ...room, now: { ...room.now, sceneId: next } }, { ...link, round: next, step: 'reword' })
  expect(retry.room.phase).toBe('writing')
  expect(retry.room.now.sceneId).toBe(next)
  expect(retry.room.shown).toEqual(revealed.room.shown)
  for (const step of ['compare', 'card', 'draw', 'unknown']) expect((await sharedStep(room, { ...link, step })).room).toBe(room)
  const two = drawing([run, { ...run, id: 'other' }])
  expect((await sharedStep(two, link)).room).toBe(two)
  expect((await sharedStep(two, { ...link, run: 'other' })).room.phase).toBe('revealed')
  expect((await sharedStep(room, { ...link, run: 'missing' })).room).toBe(room)
  expect((await sharedStep(drawing(), link)).room.phase).toBe('drawing')
})

it('draw and skip leave exactly the same five recorded seats, reading and seal', async () => {
  const room = drawing([run])
  const copy = structuredClone(room)
  const result = await recordedRoom(room, run)
  expect(room).toEqual(copy)
  expect(result.now.answers).toHaveLength(5)
  const shown = result.shown[0]!
  expect(shown.seats.every(s => s.state === 'answered')).toBe(true)
  expect(shown.sealHash).toBe(room.now.sealHash)
  expect(countLine(shown, draft(1))).toBe('Three of the five went this way too.')
  expect(countLine(shown, null)).toBe('You skipped this one.')
  expect(unpackRoom(packRoom(result), room.content).shown).toEqual(result.shown)
  expect(result.shown).toEqual((await recordedRoom(room, run)).shown)
  const partial = { ...run, answers: run.answers.slice(1) }
  await expect(recordedRoom(drawing([partial]), partial)).rejects.toThrow()
})

it('counts zero through five from the plans without changing their groups', async () => {
  const shown = (await recordedRoom(drawing([run]), run)).shown[0]!
  for (const [n, word] of ['None', 'One', 'Two', 'Three', 'Four', 'Five'].entries()) {
    const answers = SEATS.map(seat => ({ ...draft(seat, seat <= n ? 'The corner' : 'Back yard'), seat, roundId: shown.id }))
    const groups = [SEATS.slice(0, n), SEATS.slice(n)].filter(g => g.length)
    const sample: Shown = { ...shown, answers, reading: { ...shown.reading, groups } }
    const before = structuredClone(sample)
    expect(countLine(sample, draft(1))).toMatch(new RegExp('^' + word + ' '))
    expect(sample).toEqual(before)
  }
})

it('never calls another way in or another ability choice the same plan', async () => {
  const shown = (await recordedRoom(drawing([run]), run)).shown[0]!
  const { spot } = shown.notes
  const middle = { x: spot.reduce((n, p) => n + p.x, 0) / spot.length, y: spot.reduce((n, p) => n + p.y, 0) / spot.length }
  const from = (dx: number): Draft => ({ path: [{ x: middle.x + dx, y: middle.y }, middle], stamp: null, leaveAt: 0, endLevel: shown.notes.spotLevel })
  const answers = SEATS.map(seat => ({ ...from(20), seat, roundId: shown.id }))
  const sample: Shown = { ...shown, answers, reading: { ...shown.reading, groups: [SEATS] } }
  expect(countLine(sample, from(20))).toMatch(/^Five /)
  expect(countLine(sample, from(-20))).toMatch(/^None /)
  expect(countLine(sample, { ...from(20), stamp: { ability: ABILITIES[0]!, at: 1 } })).toMatch(/^None /)
})

it('offers one reason for the final solo seat, including after a reload', () => {
  const four = SEATS.slice(0, 4).reduce(lock, drawing())
  const roundId = four.now.id
  const fifth = apply(four, 5, { type: 'lock', roundId, draft: draft(5) }, { now: 2 })
  if ('refused' in fifth) throw Error(fifth.refused.why)
  const room = unpackRoom(packRoom(fifth.room), madeUp)
  const ask = page(room)
  expect(ask).toContain('Which word did you act on?')
  expect(ask).toContain('Were you sure?')
  const buttons = ask.split('<button')
  for (const label of ['Sure', 'Guessing']) expect(buttons.find(b => b.includes(label + '</button>'))).toContain('aria-pressed="false"')
  expect(ask).toContain('Seat 5')
  expect(ask).toContain('>Skip</button>')
  expect(ask).not.toContain('data-arrow=')
  const said = apply(room, 5, { type: 'reason', roundId, reason: { word: 'clear', basis: 'chose-it' } }, { now: 3 })
  if ('refused' in said) throw Error(said.refused.why)
  expect(afterLock(said.room).shown[0]!.reasons.map(r => r.seat)).toEqual([5])
  expect(afterLock(room).shown[0]!.reasons).toEqual([])
})

it('shows the option to skip only with a recording', () => {
  expect(page(drawing()).includes('All five are you.')).toBe(true)
  expect(page(drawing()).includes('Skip drawing')).toBe(false)
  const html = page(drawing([run]))
  expect(html.includes('Skip drawing')).toBe(true)
  expect(html.includes('All five are you')).toBe(false)
  expect(html.includes('data-arrow=')).toBe(false)
})

it('plays the recorded reveal with the visitor on the same map', async () => {
  const room = await recordedRoom(drawing([run]), run)
  const html = page(room, draft(1))
  expect(html.includes('class="reveal"')).toBe(true)
  expect(html.match(/<svg[^>]*class="map[ "]/g)).toHaveLength(1)
  expect(html).toContain('Where the player stood')
  expect(html).not.toContain(madeUp.scenes[0]!.pickedBecause)
  expect(html).not.toContain('I read it differently')
  expect(page(room)).not.toContain('I read it differently')
  expect(html.match(/data-arrow=/g)).toHaveLength(6)
  for (const text of ['Recorded run', '5 people', 'Jan 2, 2030', 'You', 'Three of the five went this way too.']) expect(html.replace(/<[^>]+>/g, '').includes(text), text).toBe(true)
  expect(html.includes('played live')).toBe(false)
  expect(page(room).replace(/<[^>]+>/g, '').includes('You skipped this one.')).toBe(true)
  expect(page(room).match(/data-arrow=/g)).toHaveLength(5)
})

it('both reword forms start from the answers used before', () => {
  const room = drawing()
  room.now.goals = [GOALS[1]!.goal, GOALS[2]!.goal]
  const first = SEATS.reduce(lock, room)
  const next = apply(first, 'coach', { type: 'next', roundId: first.now.id }, { now: 2 })
  if ('refused' in next) throw Error(next.refused.why)
  const coach = inRouter(createElement(CoachScreen, {
    view: viewFor('coach', next.room), slot: 'test', ticket: null, busy: false, send: vi.fn(), fault: null, onNew: vi.fn(),
  }))
  for (const html of [page(next.room), coach]) {
    expect(html.match(/type="checkbox"/g)).toHaveLength(3)
    expect(html.match(/type="checkbox" checked=""/g)).toHaveLength(2)
  }
})

it('offers both rewordings for the ability in the round', () => {
  const room = drawing()
  room.content.habits = room.content.habits.map(h => ({ ...h, ability: 'Trapwire' }))
  room.now.wording = 'Somebody clear the trapwire before we go in.'
  const first = SEATS.reduce(lock, room)
  const next = apply(first, 'coach', { type: 'next', roundId: first.now.id }, { now: 2 })
  if ('refused' in next) throw Error(next.refused.why)
  const html = page(next.room)
  expect(html).toContain('Seat 2, clear the trapwire before we go in.')
  expect(html).toContain('Somebody clear the trapwire in the first five seconds.')
  expect(html).not.toContain('alarm box')
})

it('keeps two plans for the same place apart by arrival time and level', async () => {
  const split = { ...run, answers: SEATS.map(seat => ({ ...draft(seat), seat, leaveAt: seat <= 2 ? 0 : 8, roundId: 'test' })) }
  const shown = (await recordedRoom(drawing([split]), split)).shown[0]!
  expect(shown.reading.groups).toEqual([[3, 4, 5], [1, 2]])
  expect(countLine(shown, draft(1))).toMatch(/^Two /)
  expect(countLine(shown, { ...draft(1), leaveAt: 8 })).toMatch(/^Three /)
  expect(countLine(shown, { ...draft(1), endLevel: 1 })).toMatch(/^None /)
})

it('loads an indexed file only when asked for the five', async () => {
  const { answers, reasons, ...header } = run
  const load = vi.fn(() => ({ default: [{ madeUp: true, answers: answers.map(({ roundId: _, ...a }) => a), reasons }] }))
  vi.doMock('../source/recorded-answers.json', load)
  try {
    const listing = { ...header, index: 0 }
    const room = drawing()
    room.content.recorded = [listing]
    expect(recordingFor(room)).toBe(listing)
    expect(load).not.toHaveBeenCalled()
    const shown = await recordedRoom(room, listing)
    expect(load).toHaveBeenCalledOnce()
    expect(shown.shown).toEqual((await recordedRoom(drawing([run]), run)).shown)
  } finally { vi.doUnmock('../source/recorded-answers.json') }
})

it('offers only playable recordings for the current scene, with exact words first', async () => {
  const slot = 'test-editor'
  const view = viewFor('coach', newRoom(madeUp))
  if (view.phase !== 'writing') throw Error('Expected the opening form')
  const edit = async (text: string, recorded: Recording[]) => {
    keep(slot, { text, picked: [1] })
    try {
      const stream = await renderToReadableStream(createElement(Start, {
        slot, content: { ...madeUp, recorded }, view, passing: false, onPass: vi.fn(), onHabit: vi.fn(), onGo: vi.fn(), waiting: false, fault: null,
      }))
      await stream.allReady
      return new Response(stream).text()
    } finally { keep(slot, null) }
  }
  const other = { ...run, sceneId: 'other' }
  const invalid = { ...run, consent: '' }
  const changed = { ...run, wording: 'Wait by the wall.' }
  for (const text of [FIRST_WORDS, ' Wait by the wall. ']) {
    const html = await edit(text, [other, invalid, run, changed])
    expect(html.includes('Recorded run, 5 people, Jan 2, 2030.')).toBe(true)
    expect(html).not.toMatch(/Nobody has answered|Yes, use it|You draw all five/)
  }
  expect(await edit('Wait by the wall', [changed])).toContain('Yes, use it')
  expect(await edit('Wait by the wall', [changed])).toContain('>No</button>')
  expect(await edit('Wait by the wall.', [{ ...changed, wording: 'Wait by the wall!' }, changed])).not.toContain('Yes, use it')
  expect(await edit('Wait by the wall', [{ ...changed, sceneId: 'other' }])).not.toContain('Yes, use it')
  expect(await edit(FIRST_WORDS, [other, invalid])).toContain('Nobody has answered this yet.')
})

it.each([true, false])('the printable card separates the recorded answers from the visitor, drew = %s', async drew => {
  const room = await recordedRoom(drawing([run]), run)
  const card = { ...room.shown[0]!.habit, leftOpen: true, who: '', when: '', withWhat: '', skipIf: '' }
  const html = page({ ...room, phase: 'finished', card }, drew ? draft(1) : null)
  const printed = html.slice(html.indexOf('print result-card'), html.indexOf('result-options'))
  for (const words of ['Recorded run, 5 people, Jan 2, 2030.', FIRST_WORDS, drew ? 'You\nThree of the five went this way too.' : 'You skipped this one.']) {
    expect(printed.includes(words), words).toBe(true)
  }
  expect(printed).not.toMatch(/before anyone drew|live round|All five are you|do not know how many/)
})

it('puts the same sources on the picture and in chat', async () => {
  const shown = (await recordedRoom(drawing([run]), run)).shown[0]!
  shown.reasons = [{ seat: 2, reason: { word: 'clear', basis: 'chose-it', feel: 'guessing' } }]
  const card = { ...shown.habit, leftOpen: true, who: '', when: '', withWhat: '', skipIf: '' }
  const recording = { ...run, comparison: countLine(shown, draft(1)) }
  const lines: string[] = []
  const g = new Proxy({
    measureText: (text: string) => ({ width: text.length * 15 }),
    fillText: (text: string) => lines.push(text),
  }, { get: (target, key) => Reflect.get(target, key) ?? vi.fn() })
  vi.stubGlobal('document', { fonts: { ready: Promise.resolve() }, createElement: () => ({ getContext: () => g }) })
  try {
    await drawCard(madeUp.world, 'Still open', 'Still open.', card, shown, false, false, recording)
    expect(lines).toContain('You')
    for (const copy of [lines.join(' '), cardText('Still open.', card, shown, false, false, recording)]) {
      expect(copy).toContain('Recorded run, 5 people, Jan 2, 2030.')
      expect(copy).toContain(FIRST_WORDS)
      expect(copy).toContain('1 of 5 was guessing. 4 did not say.')
      expect(copy).toMatch(/You\s+Three of the five went this way too\./)
      expect(copy).not.toMatch(/live round|All five are you/)
    }
  } finally { vi.unstubAllGlobals() }
})

it('keeps the visitor beside round one and shows a missed goal on the retry, even after reload', async () => {
  const recording = structuredClone(sample) as unknown as RecordedSession
  const first = recording.rounds[0]!
  const second = recording.rounds[1]!
  second.reasons[0]!.reason.feel = 'sure'
  expect(first.goals).toEqual([GOALS[2]!.goal])
  expect(second.goals).toEqual([GOALS[0]!.goal])
  const session = { ...recording, id: run.id, sceneId: scene.id, wording: first.wording, kind: first.kind,
    recordedOn: first.recordedOn, sawRoundBefore: first.sawRoundBefore }
  const room = drawing()
  room.content.recorded = [session]
  const result = await recordedRoom(room, session)
  const html = page(unpackRoom(packRoom(result), room.content), draft(1))
  const [before, after] = html.split('<section aria-label="They tried again"')
  expect(before!.match(/data-arrow=/g)).toHaveLength(6)
  expect(after?.match(/data-arrow=/g)).toHaveLength(10)
  const text = after!.replace(/<[^>]+>/g, '')
  expect(before).not.toContain('was sure')
  expect(text).toContain('1 of 5 was sure. 4 did not say.')
  const damaged = JSON.parse(JSON.stringify(packRoom(result)))
  expect(JSON.stringify(damaged)).not.toContain('"feel":')
  const retry = damaged.recordings[room.now.id].rounds[1].shown
  delete retry.feelCount
  retry.reasons[0].reason.feel = 'sure'
  const restored = packRoom(unpackRoom(damaged, room.content))
  expect(JSON.stringify(restored)).not.toContain('"feel":')
  expect(restored.recordings?.[room.now.id]?.rounds?.[1]?.shown.feelCount).toEqual({ sure: 1, guessing: 0 })
  damaged.recordings[room.now.id].rounds[1].shown.reasons[0].reason.feel = 'maybe'
  expect(() => unpackRoom(damaged, room.content)).toThrow()
  expect(text).toContain('Group 1')
  expect(text.indexOf(first.wording)).toBeLessThan(text.indexOf(second.wording))
  expect(text).toContain('Jan 3, 2030')
  expect(text).toContain('They saw this round before.')
  expect(text).toContain('The words left this open.')
  expect(text).not.toMatch(/proved|works|live round|All five are you/i)
  expect(page(result).match(/data-arrow=/g)).toHaveLength(15)
  expect(page(await recordedRoom(drawing([run]), run))).not.toContain('They tried again')
  expect(page(drawing())).not.toMatch(/They tried again|Recorded run/)
})

it('gives one drawing hint across the coach and phone with two recordings', () => {
  const room = drawing([run, { ...run, id: 'second', group: 'Group 2' }])
  const html = page(room, null, true)
  expect(html).toContain('Coach screen')
  expect(html).toContain('Group 2')
  expect(html).toContain('Skip drawing, show the five')
  const text = html.replace(/<span[^>]*class="sr-only">[^<]*<\/span>/g, '').replace(/<[^>]+>/g, '')
  expect(text.match(/Drag where you go|Draw or skip|Choose a recording|A tool like a drone|Choose a place|Set when/g))
    .toEqual(['Drag where you go'])
})

it('lets a visitor pick a later session with the same first words', async () => {
  const other = { ...run, group: 'Group 2', id: 'second', recordedOn: '2030-01-03' }
  const room = drawing([run, other])
  expect(page(room)).toContain('Choose a recording')
  expect(page(drawing([run]))).not.toContain('Choose a recording')
  room.now.recordingId = other.id
  expect(recordingFor(room)).toBe(other)
  expect((await recordedRoom(room, other)).recordings![room.now.id]!.group).toBe('Group 2')
})

it('keeps the group heading fixed for a match, a different plan and a skip', async () => {
  const result = await recordedRoom(drawing([run]), run)
  const heading = (mine: Draft | null) => page(result, mine).match(/<h1[^>]*>(.*?)<\/h1>/)?.[1]?.replace(/<[^>]+>/g, '').trim()
  expect(heading(null)).toBe('5 arrows, 2 plans.')
  expect(heading(draft(1))).toBe(heading(null))
  expect(heading(draft(1, 'Back yard'))).toBe(heading(null))
  expect(page(result)).toContain('1 round. Their first look.')
})

it('uses the recorded goals even for a single try and gives the size of the run', async () => {
  const { answers, reasons, ...header } = run
  const first = { ...header, madeUp: true as const, scene: 0, goals: [GOALS[2]!.goal], reasons,
    answers: answers.map(({ roundId: _, ...a }) => a) }
  for (const rounds of [[first], [first, { ...first, kind: 'same-words' as const, sawRoundBefore: true }]]) {
    const session = { ...header, madeUp: true as const, group: 'Group 1', rounds }
    const room = drawing()
    room.content.recorded = [session]
    const result = await recordedRoom(room, session)
    const html = page(result)
    const idle = await idleRun(room.content, session)
    expect(idle.rounds).toEqual(result.recordings[room.now.id]!.rounds)
    const side = page(unpackRoom(packRoom(result), room.content), draft(1), true)
    const [coach, phone] = side.split('data-viewer="phone"')
    expect(coach!.match(/data-arrow=/g)).toHaveLength(5)
    expect(phone!.split('They tried again')[0]!.match(/data-arrow=/g)).toHaveLength(6)
    expect(phone).toContain('Three of the five went this way too.')
    expect(html).toContain(rounds.length === 1 ? '1 round. Their first look.' : '2 rounds. Their first look.')
    expect(html.split('They tried again')[0]).not.toContain('The words left this open.')
    if (rounds.length > 1) expect(html).toContain('Same words again')
  }
})

it('keeps an older recording independent of the goals a visitor marks', async () => {
  const room = drawing([run])
  room.now.goals = [GOALS[2]!.goal]
  const idle = await idleRun(room.content, run)
  const result = await recordedRoom(room, run)
  expect(result.shown[0]!.goals).toEqual(room.now.goals)
  expect(result.recordings[room.now.id]!.rounds?.[0]?.shown.reading.groups).toEqual(idle.rounds[0]!.shown.reading.groups)
  expect(result.recordings[room.now.id]!.rounds?.[0]?.shown.goals).toEqual(idle.rounds[0]!.shown.goals)
  expect(page(result)).toContain('Using the practice goal.')
})

it('offers recordings on their own map even when the season has the same scene id', async () => {
  const season = { ...madeUp, madeUp: false, world: { ...madeUp.world, madeUp: false, name: 'Other pond' }, recorded: [] }
  const view = viewFor('coach', newRoom(season))
  if (view.phase !== 'writing') throw Error('Expected opening')
  const { id, sceneId, answers: _answers, reasons: _reasons, ...info } = run
  headers.push({ ...info, scene: 0 })
  recordings.recorded.push(run)
  try {
    const stream = await renderToReadableStream(createElement(MemoryRouter, null, createElement(Start, {
      slot: 'test-run', content: season, view, passing: false, onPass: vi.fn(), onHabit: vi.fn(), onGo: vi.fn(), waiting: false, fault: null,
    })))
    await stream.allReady
    const html = await new Response(stream).text()
    expect(html).toContain('/?recording=' + id + '#round=' + sceneId)
    expect(html).toContain('Recorded run, 5 people, Jan 2, 2030.')
    expect(html).not.toContain('data-arrow=')
  } finally {
    recordings.recorded.pop()
    headers.pop()
  }
})
