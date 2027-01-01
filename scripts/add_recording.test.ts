import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { testTone } from './test_tone.ts'
import type { Draft } from '@duck/contracts'
import { expect, it, vi } from 'vitest'
import { madeUp } from '../web/src/content.ts'
import { apply, newRoom, SEATS, type Room } from '../web/src/local/room.ts'
import { sealHash } from '../web/src/local/seal.ts'
import { countLine, recordedRoom } from '../web/src/local/replay.ts'
import { FIRST_WORDS } from '../web/src/ui/Sentence.tsx'
import { GOALS } from '../web/src/ui/words.ts'
import { add, append, convert, readVoices } from './add_recording.ts'

const id = 's'.repeat(22)
const key = 'k'.repeat(22)
const consent = '2030-01-03'
const salt = 'salt-for-test'
const goals = [GOALS[0]!.goal]
const group = 'Group 1'
const retry = 'Seat 3, clear the alarm box now.'
it('indexes tries two and three without the answers, including when adding to an old index', async () => {
  const session = await convert(await sample(FIRST_WORDS, [retry, retry], 'sure'), consent, 5, { group, approved: [retry] })
  const { index, rows } = append([], [], session)
  const later = session.rounds.slice(1).map(({ madeUp, scene, wording, kind, recordedOn, sawRoundBefore }) =>
    ({ madeUp, scene, wording, kind, recordedOn, sawRoundBefore }))
  expect(index[0]).toMatchObject({ later })
  expect(JSON.stringify(index)).not.toMatch(/answers|reasons|goals|feel|path/)
  const old = index.map(({ later: _, ...header }) => header)
  const more = append(old, rows, { ...session, group: 'Group 2' })
  expect(more.index[0]).toEqual(index[0])
  expect(more.index[1]?.later).toEqual(later)
  expect(() => append(more.index, more.rows, session)).toThrow(/already/)
})

/** An arrow with the moment of each point, as a page sends it. */
const drawn = (path: Draft['path']) => ({ path, strokeMs: path.map((_, i) => i * 120) })

async function sample(wording = FIRST_WORDS, more: string[] = [], feel?: 'sure' | 'guessing') {
  let room: Room = newRoom(madeUp, { id })
  let hash = ''
  const send = (...[role, msg]: [Parameters<typeof apply>[1], Parameters<typeof apply>[2]]) => {
    const next = apply(room, role, msg, { now: Date.parse('2030-01-02'), salt, hash })
    if ('refused' in next) throw Error(next.refused.why)
    room = next.room
  }
  for (const [i, words] of [wording, ...more].entries()) {
    if (i) send('coach', { type: 'next', roundId: room.now.id })
    const { id: roundId, sceneId } = room.now
    const marked = more.length && !i ? [GOALS[2]!.goal] : goals
    hash = await sealHash(id, roundId, words, marked, salt)
    send('coach', { type: 'seal', roundId, wording: words, goals: marked })
    for (const seat of SEATS) {
      const { x, y } = madeUp.scenes.find(s => s.scene.id === sceneId)!.scene.players.find(p => p.seat === seat)!
      const draft: Draft = i && seat === 2
        ? { ...drawn(madeUp.places[sceneId]!.find(p => p.name === 'Back yard')!.routeFrom[seat]), endLevel: 0, leaveAt: i, stamp: { ability: 'Drone', at: 1 } }
        : { path: [{ x, y }], hold: true, endLevel: 0, leaveAt: 0, stamp: null }
      send(seat, { type: 'lock', roundId, draft })
    }
    if (more.length) send(1, { type: 'reason', roundId, reason: { word: words.split(' ')[0]!.toLowerCase(), basis: 'chose-it', ...(feel && { feel }) } })
    send('coach', { type: 'reveal', roundId })
  }
  send('coach', { type: 'finish', roundId: room.now.id, leftOpen: true, who: '', withWhat: '', when: '', skipIf: '' })
  return { visitorToken: key, mine: { path: [{ x: 1, y: 2 }], endLevel: 0, leaveAt: 0, stamp: null, hold: true },
    session: { id, rounds: room.shown, savedAt: consent, card: room.card, line: 'Private https://example.invalid' } }
}

it('requires separate voice consent, a matching round and a checked caption for each test tone', async () => {
  const session = await convert(await sample(), consent, 5, { group })
  const dir = mkdtempSync('scripts/.voice-')
  const file = join(dir, 'private.mp3')
  const flag = '1:2030-01-04:' + file
  try {
    writeFileSync(file, testTone())
    const read = (voice = [flag], spoken = ['1:same']) => readVoices(session, voice, spoken)
    for (const day of ['', '2030-02-29']) expect(() => read(['1:' + day + ':' + file])).toThrow(/consent/i)
    expect(() => read(['2:2030-01-04:' + file])).toThrow(/round/i)
    expect(() => read([flag, flag])).toThrow(/one/i)
    expect(() => read([flag], [])).toThrow(/spoken/i)
    expect(() => read([flag], ['1:  '])).toThrow(/spoken/i)
    expect(() => read([flag], ['1:Call 12345678'])).toThrow(/private/i)
    expect(() => read([], ['1:same'])).toThrow(/voice/i)
    expect(read()[0]!.meta).toMatchObject({ consent: '2030-01-04', round: 1 })
    const renamed = join(dir, 'test.m4a')
    writeFileSync(renamed, testTone())
    expect(() => read(['1:2030-01-04:' + renamed])).toThrow(/Use an MP3 file/)
    for (const [bytes, message] of [
      [Buffer.alloc(400001), /400 KB/], [testTone(556), /20 seconds/],
      [Buffer.from('not a sound'), /complete MP3/], [testTone().subarray(0, 200), /complete MP3/],
      [Buffer.concat([Buffer.from('ID3'), testTone()]), /remove.*tags/i],
      [Buffer.concat([testTone(), Buffer.from('TAG'), Buffer.alloc(125)]), /remove.*tags/i],
    ] as const) {
      writeFileSync(file, bytes)
      expect(() => read()).toThrow(message)
    }
  } finally { rmSync(dir, { recursive: true }) }
})

it('previews the voice flags without printing the local path or the test tone bytes', async () => {
  const dir = mkdtempSync('scripts/.voice-')
  try {
    const file = join(dir, 'private.mp3')
    const saved = join(dir, 'saved.json')
    writeFileSync(file, testTone())
    writeFileSync(saved, JSON.stringify(await sample()))
    const run = (day: string) => spawnSync(process.execPath, ['--import', 'tsx', 'scripts/add_recording.ts', saved,
      '--people', '5', '--group', group, '--consent', consent, '--voice', '1:' + day + ':' + file,
      '--spoken', '1:Test tone.'], { encoding: 'utf8' })
    const bad = run('')
    expect(bad.status).toBe(1)
    expect(bad.stderr).toMatch(/^Give .*voice consent.*\n$/)
    const good = run('2030-01-04')
    expect(good.status).toBe(0)
    expect(good.stdout).not.toMatch(/bytes|private/i)
    expect(JSON.parse(good.stdout).voices).toMatchObject([{ caption: 'Test tone.', round: 1 }])
  } finally { rmSync(dir, { recursive: true }) }
})

it('writes identical iPhone and Android files with and without a web test tone', async () => {
  const session = await convert(await sample(FIRST_WORDS, [retry]), consent, 5, { group, approved: [retry] })
  const dir = mkdtempSync('scripts/.voice-')
  try {
    const file = join(dir, 'private.mp3')
    writeFileSync(file, testTone())
    const clips = readVoices(session, ['2:2030-01-04:' + file], ['2:Clear the box.'])
    for (const name of ['silent', 'sound']) {
      const root = join(dir, name)
      mkdirSync(join(root, 'src/source'), { recursive: true })
      for (const part of ['recordings', 'recorded-answers', 'voices']) writeFileSync(join(root, 'src/source', part + '.json'), '[]')
      add(session, name === 'sound' ? clips : [], root)
    }
    for (const part of ['recordings', 'recorded-answers']) {
      const path = 'src/source/' + part + '.json'
      const bytes = readFileSync(join(dir, 'sound', path), 'utf8')
      expect(JSON.parse(bytes)).toHaveLength(1)
      expect(bytes).toBe(readFileSync(join(dir, 'silent', path), 'utf8'))
    }
    const data = readFileSync(join(dir, 'sound/src/source/voices.json'), 'utf8')
    expect(data).not.toContain('private')
    const [voice] = JSON.parse(data)
    expect(voice).toMatchObject({ madeUp: true, index: 0, round: 2, caption: 'Clear the box.', consent: '2030-01-04' })
    expect(readFileSync(join(dir, 'sound/public/voices', voice.file))).toEqual(testTone())
  } finally { rmSync(dir, { recursive: true }) }
})

it('keeps only the count, and adds nothing when they did not say', async () => {
  const said = await convert(await sample(FIRST_WORDS, [retry], 'guessing'), consent, 5, { group, approved: [retry] })
  expect(said.rounds.map(r => r.feelCount)).toEqual([{ sure: 0, guessing: 1 }, { sure: 0, guessing: 1 }])
  expect(JSON.stringify(said)).not.toContain('"feel":')
  const silent = await convert(await sample(FIRST_WORDS, [retry]), consent, 5, { group, approved: [retry] })
  expect(JSON.stringify(silent)).not.toContain('"feelCount":')
  expect(silent.rounds.every(r => r.reasons.length === 1 && !('feel' in r.reasons[0]!.reason))).toBe(true)
})

it('keeps the pauses somebody made while drawing, in whole milliseconds', async () => {
  const reply = await sample(FIRST_WORDS, [FIRST_WORDS])
  const sent = reply.session.rounds[1]!.answers.find(a => a.seat === 2)!
  sent.strokeMs = sent.path.map((_, i) => i * 120.4)
  const { rounds } = await convert(reply, consent, 5, { group })
  const arrow = rounds[1]!.answers.find(a => a.seat === 2)!
  expect(arrow.strokeMs).toEqual(arrow.path.map((_, i) => Math.round(i * 120.4)))
  expect(arrow.path.length).toBeGreaterThan(1)
  expect(rounds[0]!.answers.some(a => 'strokeMs' in a)).toBe(false)
})

it('keeps only the known words, five anonymous answers and public context', async () => {
  const reply = await sample()
  const result = await convert(reply, consent, 5, { group })
  expect(result).toMatchObject({ madeUp: true, group, consent, people: 5, rounds: [{ recordedOn: '2030-01-02', wording: FIRST_WORDS }] })
  expect(result.rounds[0]!.answers).toHaveLength(5)
  const json = JSON.stringify(result)
  for (const value of [id, key, salt, 'Private', 'https:', 'round-1', 'pond-1']) expect(json).not.toContain(value)
  expect(json).not.toMatch(/"\w*(id|key|name|token|link)":/i)
  reply.session.id = 't'.repeat(22)
  await expect(convert(reply, consent, 5, { group })).rejects.toThrow(/seal/i)
  expect(await convert(reply, consent, 5, { group, room: id })).toEqual(result)
})

it('refuses missing consent, impossible dates, unknown words, a bad seal or a missing seat', async () => {
  const reply = await sample()
  for (const people of [1, 4, NaN]) await expect(convert(reply, consent, people, { group })).rejects.toThrow(/five different people/)
  for (const date of ['', '2030-02-29', '01/02/2030']) await expect(convert(reply, date, 5, { group })).rejects.toThrow(/consent/i)
  await expect(convert(await sample('Go to https://example.invalid'), consent, 5, { group })).rejects.toThrow(/words/i)
  for (const change of [
    (r: typeof reply.session.rounds[number]) => { r.sealHash = '0'.repeat(64) },
    (r: typeof reply.session.rounds[number]) => { r.answers.pop() },
    (r: typeof reply.session.rounds[number]) => { r.answers[1]!.seat = 1 },
    (r: typeof reply.session.rounds[number]) => { r.seats[1]!.state = 'no-answer' },
    (r: typeof reply.session.rounds[number]) => { r.answers[0]!.stamp = { ability: 'Private', at: 0 } },
  ]) {
    const copy = structuredClone(reply)
    change(copy.session.rounds[0]!)
    await expect(convert(copy, consent, 5, { group })).rejects.toThrow()
  }
})

it('replays the exported five and makes the same card even when the visitor draws elsewhere', async () => {
  const reply = await sample()
  const saved = await convert(reply, consent, 5, { group })
  const { scene, ...data } = saved.rounds[0]!
  const sceneId = madeUp.scenes[scene]!.scene.id
  const run = { ...data, consent, people: 5, sceneId, id: 'test', answers: data.answers.map(a => ({ ...a, roundId: 'test' })) }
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

it('keeps both rounds through the two files, including a worse second result and the original goals', async () => {
  const reply = await sample(FIRST_WORDS, [retry], 'sure')
  const session = await convert(reply, consent, 5, { group, approved: [retry] })
  expect(session.rounds).toHaveLength(2)
  const { index, rows } = append([], [], session)
  expect(index).toHaveLength(1)
  expect(JSON.stringify(index)).not.toMatch(/answers|reasons/)
  expect(JSON.stringify(rows)).not.toMatch(/Private|https:|T00:|salt|round-1|pond-1/)
  const { scene, ...head } = index[0]!
  const sceneId = madeUp.scenes[scene]!.scene.id
  const run = { ...head, sceneId, id: '0', index: 0 }
  const practice = newRoom({ ...madeUp, recorded: [run] }, { sceneId })
  const roundId = practice.now.id
  const step = apply(practice, 'coach', { type: 'seal', roundId, wording: FIRST_WORDS, goals }, { now: 1 })
  if ('refused' in step) throw Error(step.refused.why)
  vi.doMock('../web/src/source/recorded-answers.json', () => ({ default: JSON.parse(JSON.stringify(rows)) }))
  try {
    const room = await recordedRoom(step.room, run)
    const rounds = room.recordings![roundId]!.rounds!
    expect(room.shown[0]?.feelCount).toEqual({ sure: 1, guessing: 0 })
    expect(rounds.map(r => r.shown.feelCount?.sure)).toEqual([1, 1])
    expect(rounds.map(r => r.shown.reading.goalsMet)).toEqual([[true], [false]])
    for (const [i, { wording, goals, kind, answers, reading, reasons, scene }] of reply.session.rounds.entries()) {
      expect(rounds[i]).toMatchObject({ recordedOn: '2030-01-02', sawRoundBefore: false,
        shown: { wording, goals, kind, answers, reading, reasons, scene } })
    }
  } finally { vi.doUnmock('../web/src/source/recorded-answers.json') }
})

it('checks each seal and each set of seats, even on an approved retry', async () => {
  for (const i of [0, 1]) {
    const reply = await sample(FIRST_WORDS, [retry])
    const round = reply.session.rounds[i]!
    const read = () => convert(reply, consent, 5, { group, approved: [retry] })
    const wording = round.wording
    round.wording = wording + '!'
    await expect(read()).rejects.toThrow(/seal/i)
    round.wording = wording
    round.answers.pop()
    await expect(read()).rejects.toThrow(/five|seat/i)
  }
})

it('requires the exact words and a plain group label', async () => {
  const reply = await sample(FIRST_WORDS, [retry])
  for (const approved of [[], [retry.toLowerCase()], [retry + '!']]) {
    await expect(convert(reply, consent, 5, { group, approved })).rejects.toThrow(/approve-words/)
  }
  for (const label of ['', 'Group 01', 'Private']) {
    await expect(convert(await sample(), consent, 5, { group: label })).rejects.toThrow(/group/i)
  }
  for (const words of ['Meet at 10:30.', 'Call 12345678.', 'Go to https://example.invalid']) {
    await expect(convert(await sample(words), consent, 5, { group, approved: [words] })).rejects.toThrow(/private/i)
  }
})

it('counts the same five once and remembers repeats within and across sessions', async () => {
  const first = append([], [], await convert(await sample(), consent, 5, { group }))
  const more = await convert(await sample(FIRST_WORDS, [retry, retry]), consent, 5, { group, approved: [retry] })
  expect(more.rounds.map(r => r.sawRoundBefore)).toEqual([false, false, true])
  const both = append(first.index, first.rows, more)
  expect(both.groups).toBe(1)
  expect(both.index).toHaveLength(2)
  expect(both.index[1]!.sawRoundBefore).toBe(true)
  expect(() => append(both.index, both.rows, more)).toThrow(/already/)
  expect(append(both.index, both.rows, { ...more, group: 'Group 2' }).groups).toBe(2)
})

it('previews new words only on request and never quotes the file in an error', async () => {
  const file = '.recording-' + crypto.randomUUID() + '.json'
  const first = 'Someone clear the alarm box.'
  const reply = await sample(first, [retry])
  const run = (...args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', 'scripts/add_recording.ts', file,
    '--people', '5', '--group', group, '--consent', consent, ...args], { encoding: 'utf8' })
  writeFileSync(file, JSON.stringify(reply), { flag: 'wx' })
  try {
    const preview = run('--approve-words')
    expect(preview.status).toBe(1)
    expect(preview.stdout.trim().split('\n')).toEqual([first, retry])
    expect(preview.stderr).toMatch(/^Check .*--approve-words\.\n$/)
    const bad = run('--approve-words', first, '--approve-words', retry + '!')
    expect(bad.status).toBe(1)
    expect(bad.stdout).toBe('')
    expect(bad.stderr).toBe(preview.stderr)
    const good = run('--approve-words', first, '--approve-words', retry)
    expect(good.status).toBe(0)
    expect(JSON.parse(good.stdout)).toEqual(await convert(reply, consent, 5, { group, approved: [first, retry] }))
    writeFileSync(file, 'Private invalid input')
    const invalid = run('--approve-words')
    expect(invalid.status).toBe(1)
    expect(invalid.stdout).toBe('')
    expect(invalid.stderr).toBe('Check the local session file and flags.\n')
  } finally { unlinkSync(file) }
})
