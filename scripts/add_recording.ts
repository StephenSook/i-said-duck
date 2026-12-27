// node --import tsx scripts/add_recording.ts saved.json --consent YYYY-MM-DD --people 5 [--room ROOM] [--add]
import { readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { madeUp, type Header, type SavedArrows } from '../web/src/content.ts'
import { ABILITIES } from '../web/src/ground.ts'
import { validDates } from '../web/src/local/recorded.ts'
import { apply, newRoom, SEATS } from '../web/src/local/room.ts'
import { sealHolds } from '../web/src/local/seal.ts'
import { opened, sessionId } from '../web/src/local/session.ts'
import { FIRST_WORDS } from '../web/src/ui/Sentence.tsx'

// Only the site's prepared sentences can pass through. Never copy a coach's free text.
const known = [FIRST_WORDS, 'Seat 2, clear the alarm box before we go in.', 'Somebody clear the alarm box in the first five seconds.']

export async function convert(input: unknown, consent: string, people: number, room?: string): Promise<Header & SavedArrows> {
  if (!validDates({ consent, recordedOn: consent })) throw Error('Use --consent YYYY-MM-DD.')
  // One person can fill all five seats, so the file cannot say how many played. Whoever ran the round says it.
  if (people !== SEATS.length) throw Error('Use --people 5, only when five different people drew.')
  const id = (input as { session?: { id?: unknown } })?.session?.id
  if (!sessionId(id)) throw Error('Use the session reply after locking.')
  const { session } = opened(input, id)
  const round = session.rounds.at(-1)!
  for (const shown of session.rounds) {
    if (!known.includes(shown.wording)) throw Error('Unknown words. Use a prepared sentence.')
    if (!await sealHolds(room ?? id, shown)) throw Error('Wrong seal. Check --room against the original coach page.')
    if (shown.answers.length !== SEATS.length || shown.seats.length !== SEATS.length ||
      !SEATS.every(s => shown.answers.some(a => a.seat === s && a.roundId === shown.id)
        && shown.seats.some(a => a.seat === s && a.state === 'answered'))) throw Error('Each seat must answer once.')
  }
  // Live rooms may have a different label. Never move an arrow to a different start.
  const scene = madeUp.scenes.findIndex(s => isDeepStrictEqual(s.scene, { ...round.scene, id: s.scene.id })
    && isDeepStrictEqual(s.spot, round.notes.spot) && s.spotLevel === round.notes.spotLevel
    && s.entryAt === round.entryAt && s.roundEndsAt === round.roundEndsAt)
  if (scene < 0 || !round.scene.madeUp) throw Error('No matching public practice round.')
  const recordedOn = round.sealedAt.slice(0, 10)
  if (!validDates({ consent, recordedOn })) throw Error('Missing recording date.')
  const practice = newRoom(madeUp, { sceneId: madeUp.scenes[scene]!.scene.id })
  const roundId = practice.now.id
  const sealed = apply(practice, 'coach', { type: 'seal', roundId, wording: round.wording, goals: round.goals }, { now: 0 })
  if ('refused' in sealed) throw Error('Missing goals.')
  const answers = round.answers.map(({ seat, path, leaveAt, stamp, endLevel, hold }) => {
    if (stamp && !ABILITIES.includes(stamp.ability)) throw Error('Unknown ability.')
    const draft = {
      path: path.map(({ x, y }) => ({ x, y })), leaveAt, endLevel, ...(hold && { hold }),
      stamp: stamp && { ability: stamp.ability, at: stamp.at },
    }
    if ('refused' in apply(sealed.room, seat, { type: 'lock', roundId, draft }, { now: 0 })) throw Error('Invalid arrow.')
    return { seat, ...draft }
  })
  const reasons = round.reasons.map(({ seat, reason: { word, basis } }) => {
    if (!round.wording.toLowerCase().split(/\W+/).includes(word.toLowerCase())) throw Error('Unknown reason word.')
    return { seat, reason: { word, basis } }
  })
  return {
    madeUp: true, scene, consent, recordedOn, people, wording: round.wording, kind: round.kind, answers, reasons,
    sawRoundBefore: session.rounds.slice(0, -1).some(r => r.scene.id === round.scene.id),
  }
}

function add({ answers, reasons, ...header }: Header & SavedArrows) {
  const file = (name: string) => new URL('../web/src/source/' + name + '.json', import.meta.url)
  const index: Header[] = JSON.parse(readFileSync(file('recordings'), 'utf8'))
  const rows: SavedArrows[] = JSON.parse(readFileSync(file('recorded-answers'), 'utf8'))
  if (index.length !== rows.length || index.some(r => r.scene === header.scene && r.wording === header.wording))
    throw Error('Check existing recordings for a mismatch or a duplicate.')
  writeFileSync(file('recorded-answers'), JSON.stringify([...rows, { madeUp: true, answers, reasons }], null, 2) + '\n')
  writeFileSync(file('recordings'), JSON.stringify([...index, header], null, 2) + '\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      consent: { type: 'string' }, people: { type: 'string' }, room: { type: 'string' }, add: { type: 'boolean' },
    } })
    if (positionals.length !== 1 || !values.consent) throw Error('Use saved.json --consent YYYY-MM-DD --people 5.')
    const data = JSON.parse(readFileSync(positionals[0]!, 'utf8'))
    const run = await convert(data, values.consent, Number(values.people), values.room)
    if (values.add) add(run)
    else console.log(JSON.stringify(run, null, 2))
  } catch (error) {
    // Parser and file errors can quote private input.
    console.error(error instanceof Error && error.constructor === Error && !('code' in error) ? error.message : 'Check the local session file and flags.')
    process.exitCode = 1
  }
}
