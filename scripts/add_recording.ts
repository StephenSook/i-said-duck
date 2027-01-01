// node --import tsx scripts/add_recording.ts saved.json --consent YYYY-MM-DD --people 5 --group "Group 1" [--room ROOM] [--add]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import type { Shown } from '@duck/contracts'
import { PLAYED } from '../server/src/rounds.ts'
import { released, withRecordings } from '../web/src/local/recordingMaps.ts'
import { sample, type Released, type Header, type RecordedRound, type RecordedSession, type SavedArrows } from '../web/src/content.ts'
import { ABILITIES, placesFor } from '../web/src/ground.ts'
import { date, validDates } from '../web/src/local/recorded.ts'
import { withoutFeel } from '../web/src/local/feel.ts'
import { replayRound } from '../web/src/local/replay.ts'
import { SEATS } from '../web/src/local/room.ts'
import { sealHolds } from '../web/src/local/seal.ts'
import { opened, sessionId } from '../web/src/local/session.ts'
import { FIRST_WORDS } from '../web/src/ui/Sentence.tsx'
import { Refusal, soundFile } from './voice.ts'

const known = [FIRST_WORDS, 'Seat 2, clear the alarm box before we go in.', 'Somebody clear the alarm box right away.']
const privateWords = /[\p{C}@\u2013\u2014\u2018-\u201d]|https?:|www\.|\d{6,}|\d:\d\d/iu
const incomplete = 'Use a finished session with one answer from each of the same five seats in every round.'

function release(round: Shown, extra: Released) {
  const record = PLAYED.scenes.find(r => r.scene.id === round.scene.id)
  const habit = PLAYED.habits.find(h => h.id === record?.habitId)
  const walks = record && placesFor(record.scene)
  if (!record || !habit || !walks || walks.length !== sample.world.places.length)
    throw new Refusal('Use a known made-up room or practice round.')
  if (!extra.habits.some(h => h.id === habit.id)) extra.habits.push(habit)
  extra.places[record.scene.id] = walks
  extra.scenes.push({ ...record, use: 'solo' })
}

function clean(round: Shown, earlier: RecordedRound[], extra: Released): RecordedRound {
  if (round.answers.length !== SEATS.length || round.seats.length !== SEATS.length ||
    !SEATS.every(s => round.answers.some(a => a.seat === s && a.roundId === round.id)
      && round.seats.some(a => a.seat === s && a.state === 'answered'))) throw new Refusal(incomplete)
  if (!sample.scenes.some(r => r.scene.id === round.scene.id) && !extra.scenes.some(r => r.scene.id === round.scene.id))
    release(round, extra)
  const content = withRecordings(extra, [])
  const scene = content.scenes.findIndex(s => isDeepStrictEqual(s.scene, round.scene)
    && s.habitId === round.notes.habitId && s.habitId === round.habit.id
    && isDeepStrictEqual(s.spot, round.notes.spot) && s.spotLevel === round.notes.spotLevel
    && s.entryAt === round.entryAt && s.roundEndsAt === round.roundEndsAt)
  if (scene < 0 || !round.scene.madeUp) throw new Refusal('The saved scene does not match this round.')
  const answers = round.answers.map(({ seat, path, leaveAt, stamp, endLevel, hold, strokeMs }) => {
    if (stamp && !ABILITIES.includes(stamp.ability)) throw new Refusal('Use a session with only the listed abilities.')
    return {
      seat, path: path.map(({ x, y }) => ({ x, y })), leaveAt, endLevel, ...(hold !== undefined && { hold }),
      ...(strokeMs && { strokeMs: strokeMs.map(Math.round) }), // the pauses while drawing, which the replay shows
      stamp: stamp && { ability: stamp.ability, at: stamp.at },
    }
  })
  const reasons = withoutFeel(round.reasons)
  const goals = round.goals.map(({ who, how, grade }) => ({ who, how, grade }))
  const result: RecordedRound = {
    madeUp: true, scene, recordedOn: round.sealedAt.slice(0, 10), wording: round.wording, kind: round.kind,
    goals, answers, reasons, ...(round.feelCount && { feelCount: round.feelCount }), sawRoundBefore: earlier.some(r => r.scene === scene),
  }
  try { replayRound(content, result, earlier.length) }
  catch { throw new Refusal('Check the date, goals, arrows and tapped words on the coach page.') }
  return result
}

type Import = RecordedSession & { released?: Released }
type Options = { group: string; room?: string; approved?: string[]; preview?: (sentence: string) => void }

export async function convert(input: unknown, consent: string, people: number, options: Options): Promise<Import> {
  if (!validDates({ consent, recordedOn: consent })) throw new Refusal('Use --consent YYYY-MM-DD.')
  if (people !== SEATS.length) throw new Refusal('Use --people 5 only if the same five different people drew every round.')
  const { group, room, approved = [], preview } = options
  if (!/^Group [1-9]\d*$/.test(group)) throw new Refusal('Use a label like --group "Group 1" for the same five people.')
  const id = (input as { session?: { id?: unknown } })?.session?.id
  if (!sessionId(id)) throw new Refusal('Use the session reply after locking.')
  let session
  try { session = opened(input, id).session }
  catch { throw new Refusal(incomplete) }
  const additions = structuredClone(released)
  const rounds: RecordedRound[] = []
  for (const round of session.rounds) {
    if (!await sealHolds(room ?? id, round)) throw new Refusal('Check the seal with --room from the original coach page.')
    rounds.push(clean(round, rounds, additions))
  }
  const extra = new Set(rounds.map(r => r.wording).filter(w => !known.includes(w)))
  for (const words of extra) {
    if (privateWords.test(words))
      throw new Refusal('Use plain coaching words without links, codes, clock times or private details.')
    preview?.(words)
  }
  if ([...extra].some(w => !approved.includes(w)) || approved.some(w => !extra.has(w)))
    throw new Refusal('Check each new sentence for names and private details, then repeat it exactly with --approve-words.')
  // Do not publish the id of an unseen next round.
  for (const record of additions.scenes) {
    const next = PLAYED.scenes.find(s => s.scene.id === record.scene.id)?.similarId ?? record.similarId
    record.similarId = additions.scenes.some(s => s.scene.id === next) ? next : record.scene.id
  }
  return { madeUp: true, group, people, consent, rounds,
    ...(additions.scenes.length > released.scenes.length && { released: additions }) }
}

type Row = SavedArrows | RecordedSession

function header({ group, consent, people, rounds }: RecordedSession): Header {
  const [first, ...later] = rounds.map(({ madeUp, scene, wording, kind, recordedOn, sawRoundBefore }) =>
    ({ madeUp, scene, wording, kind, recordedOn, sawRoundBefore }))
  return { ...first!, group, consent, people, ...(later.length && { later }) }
}

export function append(index: Header[], rows: Row[], session: Import) {
  if (index.length !== rows.length) throw new Refusal('Check that both recording files have the same number of entries.')
  const { group } = session
  const seen = new Set<number>()
  for (const row of rows) {
    if (!('rounds' in row) || row.group !== group) continue
    const withoutHistory = ({ sawRoundBefore: _, ...rest }: RecordedRound) => rest
    if (isDeepStrictEqual(row.rounds.map(withoutHistory), session.rounds.map(withoutHistory)))
      throw new Refusal('Skip this session because it is already in the file.')
    for (const round of row.rounds) seen.add(round.scene)
  }
  const rounds = session.rounds.map(r => {
    const sawRoundBefore = r.sawRoundBefore || seen.has(r.scene)
    seen.add(r.scene)
    return { ...r, sawRoundBefore }
  })
  const { released: updated = released, ...run } = session
  const entries = [...rows, { ...run, rounds }]
  const headers = entries.map((row, i) => 'rounds' in row ? header(row) : index[i]!)
  return { index: headers, rows: entries, released: updated, groups: new Set(headers.flatMap(h => h.group ? [h.group] : [])).size }
}

export function readVoices(session: RecordedSession, flags: string[], spoken: string[]) {
  const captions = new Map<number, string>()
  for (const text of spoken) {
    const match = /^([1-9]\d*):(.+)$/u.exec(text)
    const round = Number(match?.[1])
    const words = match?.[2]?.trim()
    if (!words || captions.has(round)) throw new Refusal('Give one --spoken entry per voice, starting with the round number.')
    if (privateWords.test(words) || words.length > 200) throw new Refusal('Use a short caption without private details.')
    captions.set(round, words)
  }
  const seen = new Set<number>()
  const clips = flags.map(flag => {
    const match = /^([1-9]\d*):([^:]*):(.+)$/u.exec(flag)
    const round = Number(match?.[1])
    const consent = match?.[2]
    if (!match || !consent || !date(consent)) throw new Refusal('Give the written voice consent date with --voice 1:YYYY-MM-DD:file.mp3.')
    const part = session.rounds[round - 1]
    if (!part) throw new Refusal('Choose a round in this session, starting at 1.')
    if (seen.has(round)) throw new Refusal('Give only one sound file for each round.')
    seen.add(round)
    const words = captions.get(round)
    if (!words) throw new Refusal('Confirm the same words with --spoken 1:same or give the round number and the exact spoken words.')
    const { bytes, file } = soundFile(match[3]!)
    const { wording, recordedOn } = part
    const meta = { madeUp: true as const, group: session.group, round, wording, recordedOn, consent, file,
      ...(words !== 'same' && words !== wording && { caption: words }) }
    return { meta, bytes }
  })
  if (captions.size !== clips.length) throw new Refusal('Give a voice file for each spoken sentence.')
  return clips
}

export function add(session: Import, clips: ReturnType<typeof readVoices>, root = join(import.meta.dirname, '../web')) {
  const file = (name: string) => join(root, 'src/source', name + '.json')
  const index: Header[] = JSON.parse(readFileSync(file('recordings'), 'utf8'))
  const rows: Row[] = JSON.parse(readFileSync(file('recorded-answers'), 'utf8'))
  const next = append(index, rows, session)
  // Android rejects unknown keys. Keep both shared files independent of web sound.
  if (clips.length) {
    const voices = JSON.parse(readFileSync(file('voices'), 'utf8'))
    const dir = join(root, 'public/voices')
    mkdirSync(dir, { recursive: true })
    for (const { meta, bytes } of clips) {
      voices.push({ ...meta, index: rows.length })
      writeFileSync(join(dir, meta.file), bytes)
    }
    writeFileSync(file('voices'), JSON.stringify(voices, null, 2) + '\n')
  }
  writeFileSync(file('recorded-answers'), JSON.stringify(next.rows, null, 2) + '\n')
  if (session.released) writeFileSync(file('released'), JSON.stringify(next.released, null, 2) + '\n')
  writeFileSync(file('recordings'), JSON.stringify(next.index, null, 2) + '\n')
  console.log(`Groups with labels: ${next.groups}.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2)
    const { positionals, values } = parseArgs({ allowPositionals: true, args: args.map((arg, i) =>
      arg === '--approve-words' && (!args[i + 1] || args[i + 1]!.startsWith('--')) ? '--approve-words=' : arg), options: {
      consent: { type: 'string' }, people: { type: 'string' }, room: { type: 'string' }, add: { type: 'boolean' },
      group: { type: 'string' }, 'approve-words': { type: 'string', multiple: true },
      voice: { type: 'string', multiple: true }, spoken: { type: 'string', multiple: true },
    } })
    if (positionals.length !== 1 || !values.consent || !values.group)
      throw new Refusal('Use saved.json --consent YYYY-MM-DD --people 5 --group "Group 1".')
    const data = JSON.parse(readFileSync(positionals[0]!, 'utf8'))
    const approval = values['approve-words'] ?? []
    const preview = approval.includes('')
    const run = await convert(data, values.consent, Number(values.people), {
      group: values.group, room: values.room, approved: approval.filter(Boolean),
      preview: preview ? words => console.log(words) : undefined,
    })
    const clips = readVoices(run, values.voice ?? [], values.spoken ?? [])
    if (values.add && !preview) add(run, clips)
    else console.log(JSON.stringify({ ...run, ...(clips.length && { voices: clips.map(c => c.meta) }) }, null, 2))
  } catch (error) {
    console.error(error instanceof Refusal ? error.message : 'Check the local session file and flags.')
    process.exitCode = 1
  }
}
