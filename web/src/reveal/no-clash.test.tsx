import type { Card, ClientMsg, Draft, Goal, Point, Seat, Shown } from '@duck/contracts'
import { parseClientMsg } from '@duck/contracts/parse'
import { roomEnd } from '@duck/contracts/lines'
import { random } from '@duck/reader'
import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- inspect the finished pages
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { sealHash, sealHolds } from '../local/seal.ts'
import { InLiveRoom } from '../local/inLiveRoom.ts'
import { nameLastRound } from '../local/liveRoom.ts'
import { keep } from '../local/keep.ts'
import { seasonId } from '../source/index.ts'
import { CoachScreen } from '../routes/Coach.tsx'
import { PlayScreen } from '../routes/Play.tsx'
import { Results } from '../routes/Saved.tsx'
import { TableView } from '../table/TableView.tsx'
import { PlayBack } from './PlayBack.tsx'
import { LastLine } from '../ui/CoachForms.tsx'
import { drawCard } from './save.ts'
import { sample } from '../content.ts'
import { cardJob, goalResult, needsOpen } from '../local/lines.ts'
import { packRoom, unpackRoom } from '../local/pack.ts'
import { roomLine } from '../local/useSeen.ts'
import { apply, compared, newRoom, readRound, recordOf, SEATS, viewFor, type Room } from '../local/room.ts'
import { BigScreen } from '../routes/Screen.tsx'
import { GOALS } from '../ui/words.ts'
import { CardView } from './CardView.tsx'
import { closeCall } from './closeCall.ts'
import { Compare } from './Compare.tsx'
import { ResultSummary } from './Picture.tsx'
import { Reveal } from './Reveal.tsx'
import * as say from './say.ts'
import { cardText, extraWalkers, goalLine, requestLine, resultLines, seatState, spotResult, summary } from './say.ts'

vi.mock('../ui/motion.ts', () => ({ useStill: () => true, useClock: () => [3] }))
beforeAll(() => vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } }))
afterAll(() => vi.unstubAllGlobals())

const { world } = sample
const point = (x: number, y = 19) => ({ x, y })
const spot = [point(38, 17), point(42, 17), point(42, 21), point(38, 21)]
const moves = ['stay', 'away', 'elsewhere', 'walk', 'late', 'clear', 'remote', 'late cast', 'through', 'brush', 'cast and pass'] as const
type Move = typeof moves[number] | 'refused' | 'empty'
const goals: Goal[] = [...GOALS.map(g => g.goal), { how: 'clear-with-ability', who: 'any', grade: 'fine' }]
const choices = goals.flatMap(g => [[g], ...goals.filter(h => g !== h).map(h => [g, h])])
// Words put before a sentence. Only a comma right after one seat names it here; the rest must change nothing.
const calls = ['', 'Seat 1, ', 'Seat 2, ', 'Seat 3, ', 'Seat 4, ', 'seat 5, ', 'Seats 1 and 2, ', 'Wait 2 seconds. ', 'Seat 2 meters along. ']

function draft(start: Point, move: Move): Draft {
  const end = move === 'elsewhere' || move === 'away' ? point(29) : move === 'remote' || move === 'late cast' ? point(36) : point(40)
  const path = [start, end]
  if (move === 'through' || move === 'cast and pass') path.push(point(49))
  if (move === 'brush') path.splice(1, 1, point(38, 17), point(40, 14))
  const use = ['clear', 'remote', 'late cast', 'elsewhere', 'cast and pass'].includes(move)
  return { path: move === 'stay' ? [start] : path, ...(move === 'stay' && { hold: true }),
    leaveAt: move.startsWith('late') ? 10 : 0, endLevel: 0, stamp: use ? { ability: 'Drone', at: move === 'cast and pass' ? 0.45 : 1 } : null }
}

function step(room: Room, msg: ClientMsg, seat?: Seat) {
  const result = apply(room, seat ?? 'coach', msg, { now: 0 })
  if ('refused' in result) throw Error(result.refused.why)
  return result.room
}

function start(index: number) {
  const habit = { ...sample.habits[index]!, spot }
  const scenes = sample.scenes.slice(0, 2).map((r, i) => ({ ...r, spot, habitId: habit.id, scene: {
    ...r.scene, madeUp: true, players: r.scene.players.map(p => p.seat ? { ...p, ...point(33, i ? 22 - p.seat : 16 + p.seat) } : p),
  } }))
  return newRoom({ ...sample, madeUp: true, habits: [habit], scenes }, { id: 'test', revealAfter: 0 })
}

// Lock only accepted drafts. The nearby room also tells us which locks opened late or were refused.
function play(room: Room, actions: Move[], marked = [goals[0]!], wording = 'Check the corner.', openedLate?: Seat) {
  if (room.phase === 'revealed') room = step(room, { type: 'next', roundId: room.now.id })
  const roundId = room.now.id
  room = step(room, { type: 'seal', roundId, goals: marked, wording })
  for (const seat of SEATS) {
    const move = actions[seat - 1]
    if (!move || move === 'empty') continue
    const { x, y } = recordOf(room).scene.players.find(p => p.seat === seat)!
    const arrow = draft(point(x, y), move)
    if (move === 'refused') {
      arrow.leaveAt = recordOf(room).roundEndsAt
      const result = apply(room, seat, { type: 'lock', roundId, draft: arrow }, { now: 0 })
      check('refused' in result && result.refused.field === 'path', 'impossible arrow accepted')
    } else room = step(room, { type: 'lock', roundId, draft: arrow }, seat)
  }
  room = step(room, { type: 'reveal', roundId })
  for (const row of room.shown.at(-1)!.seats) {
    if (actions[row.seat - 1] === 'refused') row.state = 'refused'
    if (row.seat === openedLate && row.state === 'answered') row.state = 'opened-late'
  }
  return room
}

const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
const named = (line: string) => line.match(/[1-5]/g)?.sort().join('') ?? ''
function check(ok: boolean, claim: string) {
  if (!ok) throw Error(claim)
}

function facts(s: Shown) {
  const { answers, reading: r } = s
  const n = answers.length
  const still = n > 0 && answers.every(a => a.hold)
  const clears = r.arrivals.filter(a => a.cleared).map(a => a.seat)
  const walkers = r.arrivals.filter(a => a.at !== null && !a.cleared)
  const met = s.goals.filter((g, i) => r.goalsMet[i] && !(g.how === 'go-around' && still))
  const short = n < 5 && s.goals.some(g => g.how !== 'clear-with-ability') && !met.some(g => g.how === 'clear-with-ability')
  const sure = n > 0 && r.sure && !short
  const count = n ? `${n} arrow${n === 1 ? '' : 's'}, ${r.groups.length} plan${r.groups.length === 1 ? '' : 's'}.` : 'Nobody answered.'
  // A clear met the answer, and the one seat the call named is not among those who cleared.
  const called = Number(/^seat ([1-5]), /i.exec(s.wording)?.[1]) as Seat
  const elsewhere = sure && met[0]?.how === 'clear-with-ability' && !!called && !clears.includes(called)
  const did = clears.length === 1 ? 'Seat ' + clears[0] : 'Seats ' + clears.slice(0, -1).join(', ') + ' and ' + clears.at(-1)
  const call = elsewhere ? `The words named seat ${called}. ${did} did it.` : ''
  const job = sure && (!still || elsewhere) && met[0]?.how
  const title = still && !elsewhere ? n === 5 ? 'Nobody moved.' : `${n} stayed put.`
    : job === 'ignore' ? 'Nobody spent anything here.' : job === 'go-around' ? 'Everybody kept clear.' : job ? 'job' : count
  const answered = n ? `${n} seat${n === 1 ? '' : 's'} answered.` : count
  return { n, still, clears, walkers, met, short, sure, title, count, answered, called, elsewhere, call }
}

function checkMap(html: string, s: Shown) {
  const { reading: r, answers } = s
  const { n, sure, clears, count, title, still, answered, elsewhere, call } = facts(s)
  const words = text(html)
  const paths = html.match(/aria-label="Paths">(.*?)<\/ul>/s)![1]!
  check((paths.match(/<li>/g) ?? []).length === n, 'spoken paths')
  for (const a of answers) {
    const row = paths.match(new RegExp('<li>Seat ' + a.seat + ' (.*?)</li>'))![1]!
    const at = r.arrivals.find(t => t.seat === a.seat)!.at
    check(row.startsWith('stays put') === !!a.hold && row.includes('Uses ') === !!a.stamp, 'spoken move')
    check(at === null ? !row.includes('At the spot') : row.includes('At the spot at ' + Number((at + 1e-9).toFixed(2)) + ' second'), 'spoken arrival')
  }
  const drawn = [...html.matchAll(/data-arrow="(\d)"( data-hold)?/g)]
  check(drawn.length === n && answers.every(a => drawn.some(m => Number(m[1]) === a.seat && !!m[2] === !!a.hold)), 'drawn seats')
  check(words.includes(answered), 'answer count')
  check(still || words.includes(count), 'plan count')
  const job = words.match(/Seats? [\d, and]+ (?:cleared it|ha(?:s|ve) the job)\./)?.[0]
  const comparing = html.includes('compare-words')
  if (comparing) check(!job && words.includes(count), 'plan count without a second job title')
  else check(title === 'job' ? !!job && named(job) === clears.join('') : !job && words.includes(title), 'job title')
  check(words.includes('The words named') === elsewhere && words.includes(call), 'call line')
  check(!elsewhere || !/ha(s|ve) the job\./.test(words), 'job beside a call')
  const open = sure && r.uncoveredFor > 0
  check(html.includes('data-spot="open"') === open && words.includes('The spot stays open') === open, 'open spot')
  check(words.includes('The spot is covered') === (sure && !open) && !(open && words.includes('Covered')), 'covered spot')
  const label = spotResult(s)
  if (label.line === 'Too close to call.') check(words.replaceAll('&#x27;', "'").includes(closeCall(s)), 'close call explanation')
  else if (!comparing && label.line && (title === count || still && !elsewhere)) check(words.includes(label.line), 'spot sentence')
  check(html.includes('>' + label.word + '<'), 'spot word')
  const lit = sure ? [...new Set([...clears, ...r.seats])].sort().join('') : ''
  check(label.lit.join('') === lit && (!lit || named(label.line) === lit), 'spot seats')
  const dots = [...html.matchAll(/data-dot="(\d)".*?<\/g>/gs)].filter(m => m[0].includes('fill="#ffc93c"'))
  check(dots.map(m => m[1]).sort().join('') === lit, 'lit dots')
  check((label.word === 'Too close to call') === (!sure && !!n), 'certainty')
  if (sure) {
    if (r.seats.length && clears.every(seat => r.seats.includes(seat))) {
      check(label.word === (r.seats.length === 1 ? 'Seat ' + r.seats[0] : r.seats.length + ' reach it'), 'on-time seats')
    }
    if (clears.some(seat => !r.seats.includes(seat))) check(label.word === 'Covered', 'remote cover')
    const covers = label.line.match(/Seats? ([\d, and]+) covers? the spot/)
    if (covers) check(named(covers[1]!) === clears.join(''), 'passer credited with cover')
    const time = r.uncoveredFor < 1 ? 'less than 1' : Math.round(r.uncoveredFor)
    if (open) check(words.includes(`open for ${time} s after the first attacker goes in.`), 'open time')
    check(!words.includes('Nobody took this job.') || !lit && !r.usedAbility.length && !r.arrivals.some(a => a.at !== null), 'empty job')
    if (label.word === 'Attackers go in first') {
      const late = r.arrivals.filter(a => a.at !== null && a.at > s.entryAt)
      check(!lit && named(label.line) === (late.length ? late.map(a => a.seat) : r.usedAbility).join(''), 'late seats')
    }
  }
}

function checkReveal(html: string, s: Shown, big: boolean) {
  checkMap(html, s)
  const { n, title, count, still, walkers, clears, met, sure, short, elsewhere, call } = facts(s)
  const words = text(html)
  const heading = text(html.match(/<h1.*?<\/h1>/s)![0])
  check(title === 'job' ? named(heading) === clears.join('') : heading === title, 'heading')
  const rows = [...html.matchAll(/<th scope="row">(.*?)<\/th>(.*?)<\/tr>|<p class="m-0"><b>([\d, and]+)<\/b> · (.*?)<\/p>/g)]
  check(rows.length === s.reading.groups.length, 'plan rows')
  rows.forEach((row, i) => {
    const group = s.reading.groups[i]!
    const detail = text(row[2] ?? row[4]!)
    check(named(text(row[1] ?? row[3]!)) === group.join(''), 'plan seats')
    check(detail.includes('Stays put') === s.answers.some(a => group.includes(a.seat) && !!a.hold), 'stationary plan')
    check(detail.includes('Drone at spot') === group.some(seat => s.reading.usedAbility.includes(seat)), 'ability in plan')
  })
  for (const { seat, state } of s.seats) {
    const label = seatState[state]
    if (label) check([...words.matchAll(/Seats? ([\d, and]+): ([^.]+)\./g)].some(m => named(m[1]!).includes(String(seat)) && m[2] === label), label)
  }
  check(words.includes('too few to tell') === (short && n > 0), 'missing answers')
  check(!big || !/asked for|coach marked/.test(words), 'big screen goals')
  if (!n) check(!words.includes('Too close to call'), 'empty clock')
  const number = ['Nobody', 'One', 'Two', 'Three', 'Four', 'Five']
  const request = requestLine(s, false)
  if (sure && !big && (title === count || still && !elsewhere)) check(words.includes(request), 'request')
  const goal = goalLine(s)
  for (const [where, line] of [['request', request], ['goal', goal], ['summary', summary(s)], ['short result', text(render(<ResultSummary shown={s} verdict />))]] as const) {
    check(line.includes('The words named') === elsewhere && line.includes(call), 'call in the ' + where)
  }
  const extra = extraWalkers(s)
  const claims = [words, request, goal].join(' ')
  check(!claims.includes('This matches') || sure && met.length > 0, 'false match')
  check(!claims.includes('does not match') || sure && !met.length, 'false miss')
  check(!claims.includes('Nobody cleared it in time') || !clears.length, 'clear denied')
  const r = s.reading
  if (sure && clears.length && walkers.length) {
    check(extra.startsWith(number[walkers.length]!) && extra.includes('more') === r.arrivals.some(a => a.cleared && a.at !== null), 'extra walkers')
    if (title === 'job') check(words.includes(extra), 'missing walkers')
  }
  if (sure && request.includes('no abilities here')) check(request.endsWith(number[r.usedAbility.length] + ' used one.'), 'ability count')
  if (sure && /asked for (one|a clear)\./.test(request)) {
    const fact = clears.length ? number[clears.length] + ' cleared it.' : walkers.length ? number[walkers.length] + ' went.' : 'Nobody went there.'
    check(request.includes(fact), 'clear count')
  }
  if (sure && request.includes('a way around.')) check(request.includes('They kept clear.') === !!met.length, 'around')
  if (sure && title === 'job') check(!r.uncoveredFor && clears.length > 0, 'job without coverage')
  if (sure && title === 'Everybody kept clear.') check(!r.usedAbility.length && !walkers.length, 'kept clear')
  if (sure && title === 'Nobody spent anything here.') check(!r.usedAbility.length, 'spent nothing')
  if (!big && sure && !met.length) check(words.includes(goal), 'missing verdict')
  if (sure && met.length) check(goal.includes('This matches') || !!extra && goal.includes(extra), 'missing match')
  const spent = s.habit.state === 'dead' && s.reading.sure && s.reading.usedAbility.length > 0
  check(words.includes('spent where') === (!big && spent), 'spent ability')
  if (spent && !big) check(named(words.match(/Seats? [\d, and]+ used abilit(?:ies|y) here\.|Seat \d used an ability here\./)![0]) === r.usedAbility.join(''), 'spent seats')
  const ticks = [...html.matchAll(/data-there="(true|false)"[^>]*>(\d)<\/span>/g)]
  check(ticks.length === n && r.arrivals.every(a => ticks.some(m => Number(m[2]) === a.seat && m[1] === String(a.at !== null))), 'clock seats')
  if (sure) {
    const first = Math.min(...r.arrivals.map(a => a.at ?? Infinity))
    const tied = r.arrivals.filter(a => a.at !== null && a.at - first < 0.05)
    const clock = text(html.match(/<figcaption.*?<b>(.*?)<\/b>/s)![1]!)
    check(tied.length ? named(clock.split(', at')[0]!) === tied.map(a => a.seat).join('') && clock.includes('at ' + Math.round(first) + ' s,')
      : clock === 'Nobody reaches the spot.', 'first arrival')
  }
}

function teamAnswer(s: Shown) {
  const { met, sure } = facts(s)
  if (!sure || met.some(g => g.how === 'clear-with-ability')) return
  return met[0]?.how
}

function checkCard(html: string, s: Shown, card: Card, picked: boolean) {
  const words = text(html)
  const { clears, sure, answered, called, elsewhere } = facts(s)
  check(words.includes(answered), 'card answer count')
  const seat = Number(card.who.at(-1)) as Seat
  const rows = [...html.matchAll(/<li><b>Seat (\d)\.<\/b> (.*?)<\/li>/g)]
  check(rows.length === 5, 'personal lines')
  const team = teamAnswer(s)
  if (team && !picked) {
    check(!/\b(checks?|clear it|drone|your job|one job|still open)\b/i.test(words), 'unwanted check')
    const plan = team === 'ignore' ? 'Nobody uses an ability here' : 'Everybody goes around it'
    check(words.includes(`${plan} now unless their box is gone.`), 'team plan')
    check(rows.every(row => row[2]!.includes(team === 'ignore' ? 'Save your abilities' : 'Stay clear')), 'personal plan')
    return
  }
  const oldNotes = s.habit.state === 'dead' && !team
  if (oldNotes) check(words.includes('Skip this check unless you see it.'), 'old notes')
  const assigned = !card.leftOpen && !oldNotes
  for (const [, id, line] of rows) {
    const who = Number(id) as Seat
    check(line!.includes('This is your job.') === (assigned && who === seat), 'personal job')
    if (assigned && who === seat) continue
    if (s.answers.length === 1) check(!line!.includes(' too.'), 'second arrow invented: ' + line)
    if (s.seats.find(row => row.seat === who)!.state === 'refused') check(line!.includes('Your arrow was refused.'), 'refused called missing')
    if (assigned && clears.includes(who)) check(line!.includes('Leave the check') && line!.includes(card.who), 'old clearer told no change')
    if (assigned && elsewhere && who === called) check(!line!.includes('No change for you.'), 'named seat told no change')
  }
  if (s.answers.length && !sure) check(words.includes('too few to tell') || words.includes('The drawing did not settle it.'), 'uncertain card')
  if (!card.leftOpen) {
    check(words.includes('Seat ' + seat + ' checks it with'), 'assignment')
    const choice = 'The coach chose Seat ' + seat + '.'
    check(words.split(choice).length === (sure && clears.includes(seat) ? 1 : 2), 'new job without explanation')
  } else if (s.habit.state !== 'dead') check(words.includes('Still open: nobody has this job.'), 'open card')
}

function finish(room: Room, who: Seat, leftOpen: boolean, picked = true) {
  const s = room.shown.at(-1)!
  const job = cardJob(goalResult(s).team, { who: 'Seat ' + who, withWhat: 'a drone' }, picked)
  const end = step(room, parseClientMsg({ type: 'finish', roundId: s.id, ...job, leftOpen, when: 'now', skipIf: 'their box is gone' }))
  const view = viewFor('coach', end)
  if (view.phase !== 'finished') throw Error(view.phase)
  const html = render(<CardView world={world} roomId={room.id} shown={s} card={view.card} line={view.line} />)
  checkCard(html, s, view.card, picked)
  check(text(html).includes(view.line), 'coach card')
  check(text(render(<BigScreen view={viewFor('screen', end)} slot="test" />)).includes(view.line), 'big screen card')
  for (const seat of SEATS) {
    const player = viewFor(seat, end)
    check(player.phase === 'finished' && player.line === view.line && !!player.mine &&
      html.includes(`<b>Seat ${seat}.</b> ${player.mine}</li>`), 'player card')
  }
  if (teamAnswer(s)) {
    const live = { ...view, line: roomEnd(view.card, s) }
    check(text(render(<BigScreen view={live} slot="test" />)).includes(view.line), 'live screen without round')
    check(roomLine(live, s) === view.line, 'saved session')
    const saved = viewFor('coach', unpackRoom(packRoom(end), room.content))
    check(saved.phase === 'finished' && saved.line === view.line, 'saved practice')
    const chat = cardText(view.line, view.card, s)
    check(chat.includes(view.line) && (picked || !/checks? |drone/i.test(chat)), 'team chat')
  }
  return { html, s, card: view.card }
}

it.each([goals[1]!, goals[2]!])('rejects a planted check on the $how card', goal => {
  const room = play(start(0), SEATS.map(() => 'away'), [goals[0]!, goal])
  const { html, s, card } = finish(room, 1, false, false)
  const changed = html.replace('<b>Seat 1.</b> ', '<b>Seat 1.</b> Check the corner with a drone. ')
  expect(changed).not.toBe(html)
  expect(() => checkCard(changed, s, card, false)).toThrow('unwanted check')
  finish(room, 2, false, true)
})

it('prints the new job and the missing answer together', () => {
  const { html } = finish(play(start(0), ['clear']), 2, false)
  expect(text(html)).toContain('Seat 2. No answer. This is your job. Check the corner with a drone')
})
it('does not suggest another seat drew the same place with only one arrow', () => finish(play(start(0), ['walk'], [goals[2]!]), 2, false))
it('explains a new job after everyone kept clear', () => finish(play(start(0), SEATS.map(() => 'away'), [goals[1]!]), 1, false))

it('keeps a refused draft distinct from a missing one on the card', () => finish(play(start(0), ['refused']), 1, true))
it('tells the previous clearer about a change', () => finish(play(start(0), ['cast and pass']), 2, false))
it('does not call an empty clock a close call', () => {
  const s = play(start(0), [], [goals[1]!]).shown[0]!
  checkReveal(reveal(s), s, false)
})
it('separates a path through the spot from the ability that covers it', () => {
  const s = play(start(0), ['through', 'remote', 'remote']).shown[0]!
  expect(text(reveal(s))).toContain('Seats 2 and 3 cover the spot with an ability. Seat 1 reaches the spot in time.')
  checkReveal(reveal(s), s, false)
})

const reveal = (s: Shown) => render(<Reveal world={world} shown={s} />)

const any = goals[3]!
it.each<[string, string, Move[], Goal, string, string]>([
  ['the named seat clears', 'Seat 2, ', ['away', 'clear'], goals[0]!, 'Seat 2 has the job.', ''],
  ['another seat clears alone', 'Seat 2, ', ['empty', 'away', 'clear'], goals[0]!, 'Seat 3 cleared it.', 'The words named seat 2. Seat 3 did it.'],
  ['the named seat walks in and another clears', 'Seat 2, ', ['empty', 'walk', 'remote'], goals[0]!, 'Seat 3 cleared it.', 'The words named seat 2. Seat 3 did it.'],
  ['the named seat does not answer', 'Seat 2, ', ['empty', 'empty', 'clear'], goals[0]!, 'Seat 3 cleared it.', 'The words named seat 2. Seat 3 did it.'],
  ['the named seat and another both clear', 'Seat 2, ', ['empty', 'clear', 'remote'], any, 'Seats 2 and 3 have the job.', ''],
  ['two others clear', 'Seat 2, ', ['remote', 'away', 'remote'], any, 'Seats 1 and 3 cleared it.', 'The words named seat 2. Seats 1 and 3 did it.'],
  ['two others clear and one was asked for', 'Seat 2, ', ['remote', 'away', 'remote'], goals[0]!, '3 arrows, 2 plans.', ''],
  ['the call names two seats', 'Seat 2 and seat 4, ', ['empty', 'away', 'clear'], goals[0]!, 'Seat 3 has the job.', ''],
  ['the call names two seats in the plural', 'Seats 2 and 4, ', ['empty', 'away', 'clear'], goals[0]!, 'Seat 3 has the job.', ''],
  ['the call names no seat', '', ['empty', 'away', 'clear'], goals[0]!, 'Seat 3 has the job.', ''],
  ['the number counts seconds', 'Wait 2 seconds. ', ['empty', 'away', 'clear'], goals[0]!, 'Seat 3 has the job.', ''],
  ['the number counts meters', 'Seat 2 meters back. ', ['empty', 'away', 'clear'], goals[0]!, 'Seat 3 has the job.', ''],
  ['nobody clears', 'Seat 2, ', ['empty', 'away', 'walk'], goals[0]!, '2 arrows, 2 plans.', ''],
  ['the clear is late', 'Seat 2, ', ['empty', 'away', 'late cast'], goals[0]!, '2 arrows, 2 plans.', ''],
])('says whom the call named when %s', (_name, before, actions, goal, title, call) => {
  const room = play(start(0), actions, [goal], before + 'check the corner.')
  const s = room.shown[0]!
  expect(resultLines(s).title).toBe(title)
  const big = render(<BigScreen slot="test" view={viewFor('screen', room)} />)
  for (const page of [text(reveal(s)), text(big), summary(s), text(render(<ResultSummary shown={s} />))]) {
    expect(page.includes('The words named')).toBe(!!call)
    expect(page).toContain(call)
  }
  checkReveal(reveal(s), s, false)
  checkReveal(big, s, true)
  for (const who of [2, 3] as const) finish(room, who, !s.reading.goalsMet[0])
})

it('rejects a planted clash in the call line', () => {
  const s = play(start(0), ['empty', 'away', 'clear'], [goals[0]!], 'Seat 2, check the corner.').shown[0]!
  const clean = reveal(s)
  checkReveal(clean, s, false)
  expect(() => checkReveal(clean.replaceAll('The words named seat 2. Seat 3 did it.', ''), s, false)).toThrow('call line')
  expect(() => checkReveal(clean.replaceAll('The words named seat 2. Seat 3 did it.', 'The words named seat 4. Seat 3 did it.'), s, false)).toThrow('call line')
})

it.each([
  ['plan count', '>1 arrow, 1 plan.<', '>1 arrow, 2 plans.<'],
  ['answer count', '1 seat answered.', '2 seats answered.'],
  ['open spot', 'The spot is covered when', 'The spot stays open for 3 s after'],
  ['drawn seats', 'data-arrow="1"', 'data-arrow="2"'],
  ['spot word', '>Seat 1<', '>Nobody took this job.<'],
  ['job title', '>1</span>', '>3</span>'],
])('rejects a planted clash in the %s', (claim, from, to) => {
  const s = play(start(0), ['clear']).shown[0]!
  const clean = reveal(s)
  checkReveal(clean, s, false)
  const changed = claim === 'job title' ? clean.replace(/<h1.*?<\/h1>/s, h => h.replace(from, to)) : clean.replace(from, to)
  expect(changed).not.toBe(clean)
  expect(() => checkReveal(changed, s, false)).toThrow(claim)
})

function checkComparison(html: string, { before, control, now }: ReturnType<typeof compared>) {
  const heading = text(html.match(/<p class="big-line[^"]*">.*?<\/p>/s)![0])
  const rounds = control ? [before!, control, now] : [before!, now]
  const parts = heading.startsWith('Before: ') ? heading.slice(8).split(/ Same words again: | After: /) : [heading, heading]
  check(parts.length === rounds.length, 'comparison order')
  if (heading.startsWith('No change:')) expect(before!.goals).toEqual(now.goals)
  rounds.forEach((round, i) => {
    const { sure, clears } = facts(round)
    const expected = sure && round.goals.some(g => g.how === 'clear-with-ability') ? clears : []
    const claim = parts[i]!.match(/seats? [\d, and]+ (?:cleared it|ha(?:s|ve|d) (?:the job|it))\./i)
    check(named(claim?.[0] ?? '') === expected.join(''), 'job above maps')
  })
}

it('rejects a wrong seat from the comparison formatter', () => {
  const first = play(start(0), ['clear'])
  const repeat = play(first, ['away', 'remote'])
  const view = compared(play(repeat, ['away', 'away', 'clear'], undefined, 'Go now.').shown)
  const page = () => render(<Compare world={world} {...view} before={view.before!} alone={false} />)
  checkComparison(page(), view)
  const spy = vi.spyOn(say, 'jobChange')
  try {
    const line = 'Before: seat 1 had the job. Same words again: seat 2 has it. After: seat 3 has it.'
    expect(text(page())).toContain(line)
    for (const seat of ['1', '2', '3']) {
      spy.mockReturnValue(line.replace(seat, '5'))
      const bad = page()
      expect(text(bad)).toContain('seat 5')
      expect(() => checkComparison(bad, view)).toThrow('job above maps')
    }
  } finally {
    spy.mockRestore()
  }
})

const screens = new Set<string>()
afterAll(() => {
  if (screens.size) console.log(screens.size, 'different result screens in total')
})

it.each(['alive', 'dead', 'unclear'])('checks 700 rooms when the habit is %s', state => {
  const index = sample.habits.findIndex(h => h.state === state)
  const next = random(20261228 + index)
  const pick = <T,>(a: readonly T[]) => a[Math.floor(next() * a.length)]!
  const seen = new Set<string>()
  let rounds = 0
  let passed = 0
  let teams = 0
  for (let i = 0; i < 700; i++) {
    const control = i % 40 === 15
    const change = i % 4
    const words = ['Check the corner.', 'Check the corner now.', 'Stay back.', 'Check the corner now.'][change]!
    let room = start(index)
    const attempts = i % 5 ? 1 : control ? 3 : 2
    // Words both rounds share would turn a whole new sentence into one change, so that comparison names nobody.
    const call = change === 2 && attempts > 1 ? '' : calls[i % calls.length]!
    for (let j = 0; j < attempts; j++) {
      const n = Math.floor(next() * 6)
      const offset = pick(SEATS)
      const actions = SEATS.map((seat): Move => {
        if ((seat + offset) % 5 >= n) return next() < 0.3 ? 'refused' : 'empty'
        return i % 17 === 0 ? 'stay' : pick(moves)
      })
      room = play(room, actions, pick(choices), call + (j === (control ? 2 : 1) ? words : 'Check the corner.'), pick(SEATS))
      const s = room.shown[j]!
      const page = reveal(s)
      seen.add(text(page))
      rounds++
      try {
        checkReveal(page, s, false)
        if (n && i % 7 === 0) {
          const seats = s.answers.map(a => a.seat)
          for (const choice of ['unsure', [], seats.slice(0, 1), seats] as const) {
            const changed = readRound(room, s.id, choice === 'unsure' ? choice : [...choice]).shown[j]!
            const html = reveal(changed)
            const heading = text(html.match(/<h1.*?<\/h1>/s)![0])
            const lit = [...html.matchAll(/data-dot="(\d)".*?<\/g>/gs)].filter(m => m[0].includes('fill="#ffc93c"'))
            const expected = choice === 'unsure' ? '' : choice.join('')
            check(named(heading) === expected && lit.map(m => m[1]).sort().join('') === expected, 'coach seats')
            check((html.match(/data-arrow=/g) ?? []).length === n, 'changed arrows')
            if (choice === 'unsure') check(!/matches an answer|does not match|has the job|have the job/.test(html), 'scored an unknown')
            else {
              const walkers = s.reading.arrivals.filter(a => a.at !== null && !expected.includes(String(a.seat)))
              check(named(extraWalkers(changed)) === walkers.map(a => a.seat).join(''), 'coach walkers')
            }
          }
        }
        checkReveal(render(<BigScreen slot="test" view={viewFor('screen', room)} />), s, true)
        const { met, sure, elsewhere } = facts(s)
        if (elsewhere) passed++
        if (teamAnswer(s)) teams++
        finish(room, pick(SEATS), !met.length || !sure && next() < 0.5, false)
      } catch (cause) {
        throw Error(JSON.stringify({ i, j, actions, goals: s.goals, reading: s.reading }), { cause })
      }
    }
    if (attempts === 1) continue
    const view = compared(room.shown)
    const html = render(<Compare world={world} {...view} before={view.before!} alone={false} />)
    const sections = html.match(/<section .*?<\/section>/gs)!
    checkComparison(html, view)
    check(sections.length === room.shown.length, 'comparison size')
    sections.forEach((section, j) => checkMap(section, room.shown[j]!))
    check(html.includes('The words did not change.') === !change, 'same words')
    check(html.includes('same round again') === control, 'same map')
    if (control) check(html.includes('Same words again'), 'control')
    if (change === 2) check(html.includes('more than one thing') && html.includes('Removed </span>Check the corner.'), 'new sentence')
    if (change % 2) check(html.includes('One thing changed.') && html.includes('Added </span>now.'), 'new word')
  }
  for (const screen of seen) screens.add(screen)
  console.log(state, rounds, 'rounds,', seen.size, 'different result screens,', passed, 'cleared by another seat than the call named,', teams, 'team cards')
  expect(teams).toBeGreaterThan(0)
  expect(seen.size).toBeGreaterThanOrEqual(700)
  expect(passed).toBeGreaterThanOrEqual(20)
  // Measured on Pravin's Windows laptop: 20 seconds alone, and up to 107 beside the other tests.
}, process.platform === 'win32' ? 240_000 : 20_000)

it('after a gap, seat 3 keeps the room line even with an old reveal in the tab', () => {
  const room = play(start(sample.habits.findIndex(h => h.state === 'dead')), ['stay', 'stay', 'clear', 'stay', 'stay'])
  const shown = room.shown[0]!
  expect(shown.scene.madeUp).toBe(true)
  expect(shown.reading.arrivals.find(a => a.seat === 3)?.cleared).toBe(true)
  const slot = 'late-phone'
  keep(`duck-seen-${slot}-3-${seasonId}`, [shown])
  const { early, later, others } = shown.habit
  const job = { early, later, others, who: 'Seat 3', withWhat: 'a drone', when: 'now', skipIf: 'their box is gone', leftOpen: false }
  for (const card of [job, { ...job, leftOpen: true }, { ...job, who: 'Everyone', withWhat: 'a way around' }, { ...job, who: "Coach's pick: Seat 3" }]) {
    for (const last of [shown, { ...shown, coachReading: [3] as Seat[] }]) {
      const line = roomEnd(card, last)
      if (card === job) expect(line).toContain('Skip this check unless you see it.')
      const view = { phase: 'finished' as const, card, line, mine: null }
      const receive = vi.fn()
      const wire = nameLastRound(slot, { open() {}, lost() {}, mismatch() {}, message: receive })
      wire.open()
      wire.message({ type: 'view', view: viewFor(3, room) })
      wire.lost('left')
      wire.open()
      wire.message({ type: 'view', view })
      expect(receive).toHaveBeenLastCalledWith({ type: 'view', view })
      const page = render(<PlayScreen slot={slot} seat={3} view={view} send={vi.fn()} busy={false} fault={null} />)
      expect(text(page.match(/<h1.*?<\/h1>/s)![0]).replaceAll('&#x27;', "'")).toBe(line)
      expect(roomLine(view, last)).toBe(line)
    }
  }
})

const coachCases: ['unsure' | Seat[], string, string][] = [
  [[2], 'Seat 2 cleared it.', 'met'],
  [[2, 3], 'Seats 2 and 3 cleared it.', 'missed'],
  [[], 'Nobody cleared it.', 'missed'],
  ['unsure', 'The coach cannot tell.', 'uncertain'],
]

it.each(coachCases)('keeps the coach reading %j across the sweep', async (choice, title, status) => {
  const room = play(start(0), ['clear', 'walk', 'through', 'away', 'stay'])
  const first = room.shown[0]!
  first.sealHash = await sealHash(room.id, first.id, first.wording, first.goals, first.salt)
  const original = structuredClone(first)
  const corrected = readRound(room, room.now.id, choice)
  const reload = (r: Room) => unpackRoom(JSON.parse(JSON.stringify(packRoom(r))), r.content)
  const back = reload(corrected)
  expect(back.coachReads).toBe(1)
  const s = back.shown[0]!
  expect(await sealHolds(back.id, s)).toBe(true)
  expect(s).toEqual({ ...original, coachReading: choice })
  expect(room.shown[0]).toEqual(original)
  expect(goalResult(s)).toMatchObject({ status, canAssign: status === 'met' })
  expect(spotResult(s).lit).toEqual(choice === 'unsure' ? [] : choice)
  const page = reveal(s)
  if (status === 'met') expect(page).not.toContain('No ability at spot')
  expect(text(page.match(/<h1.*?<\/h1>/s)![0])).toBe(title)
  expect(page).not.toMatch(/data-spot="open"|The spot stays open|The spot is covered/)
  const replay = render(<PlayBack world={world} shown={s} alone still />)
  const table = render(<TableView world={world} shown={s} at={s.entryAt} onAt={vi.fn()} still />)
  for (const timed of [table, replay]) {
    expect(text(timed)).toContain(spotResult(s).word)
    expect(timed).not.toMatch(/Time open|The spot is covered|The spot stays open/)
  }
  expect(goalLine(s).includes('This matches')).toBe(status === 'met')
  expect(goalLine(s).includes('does not match')).toBe(status === 'missed')
  const form = render(<LastLine shown={s} slot="test" world={world} fault={null} busy={false} onBack={vi.fn()} onGo={vi.fn()} />)
  if (status === 'met') expect(form).toContain('value="Seat 2"')
  else expect(form).not.toContain('Who checks it?')
  const msg = { type: 'finish', roundId: s.id, who: 'Seat 2', withWhat: 'a drone', when: 'now', skipIf: 'their box is gone', leftOpen: false } as const
  if (status !== 'met') expect(apply(back, 'coach', msg, { now: 0 })).toHaveProperty('refused')
  if (choice === 'unsure') {
    expect(needsOpen(msg, s)).toContain('cannot tell')
    expect(apply(back, 'coach', msg, { now: 0 })).toMatchObject({ refused: { why: 'The coach cannot tell.' } })
  }
  const end = reload(step(back, { ...msg, leftOpen: status !== 'met' }))
  const view = viewFor('coach', end)
  if (view.phase !== 'finished') throw Error(view.phase)
  const card = render(<CardView world={world} roomId={room.id} shown={s} card={view.card} line={view.line} />)
  expect(card.includes('This is your job.')).toBe(status === 'met')
  const line = roomEnd(view.card, s)
  expect(roomLine(view, s)).toBe(line)
  expect(roomLine({ ...view, line }, s)).toBe(line)
  const liveCard = render(<CardView world={world} roomId={room.id} shown={s} card={view.card} line={line} />)
  expect(text(liveCard)).toContain(line)
  const session = { id: room.id, savedAt: s.sealedAt, rounds: [s], card: view.card, line }
  const saved = render(<Results reply={{ session, visitorToken: 'made-up', mine: s.answers[0]! }} fault={null} />)
  expect(text(saved)).toContain('The last line' + line)
  const slot = 'live-correction'
  for (const role of ['coach', 'screen', ...SEATS]) keep(`duck-seen-${slot}-${role}-${seasonId}`, [s])
  for (const finished of [{ ...view, line }, { ...view, line, roundId: s.id }]) {
    const props = { slot, view: finished, busy: false, fault: null, send: vi.fn() }
    const pages = [
      <CoachScreen {...props} ticket={null} onNew={vi.fn()} />,
      <BigScreen slot={slot} view={finished} />,
      ...SEATS.map(seat => <PlayScreen key={seat} {...props} seat={seat} />),
    ]
    for (const page of pages) {
      const words = text(render(<InLiveRoom value>{page}</InLiveRoom>))
      expect(words).toContain(line)
      expect(words.split(say.coachCredit)).toHaveLength(2)
      expect(words).not.toMatch(/Use our reading|I read it differently/)
    }
  }
  for (const copy of [text(liveCard), cardText(line, view.card, s)]) {
    expect(copy.split(say.coachCredit)).toHaveLength(2)
  }
  for (const seat of SEATS) {
    const player = viewFor(seat, end)
    expect(player.phase === 'finished' && card.includes('<b>Seat ' + seat + '.</b> ' + player.mine)).toBe(true)
  }
  const next = play(back, ['away'], [goals[0]!], 'Try again.')
  expect(next.shown[1]).not.toHaveProperty('coachReading')
  const comparison = render(<Compare world={world} {...compared(next.shown)} before={s} alone />)
  const firstMap = text(comparison.split('</section>')[0]!)
  expect(firstMap).toContain(choice === 'unsure' ? 'Before: the coach cannot tell.' : 'Before: the coach says ' + title.replace('Nobody', 'nobody'))
  expect(firstMap).toContain('Our reading was that Seat 1 cleared it.')
  expect(firstMap).not.toContain('Seat 1 has the job')
  const picture: string[] = []
  const g = new Proxy({ measureText: () => ({ width: 1 }), fillText: (line: string) => picture.push(line) },
    { get: (target, key) => Reflect.get(target, key) ?? vi.fn() })
  Object.assign(document, { fonts: { ready: Promise.resolve() }, createElement: () => ({ getContext: () => g }) })
  await drawCard(world, 'Card', view.line, view.card, s)
  const soloPicture = picture.join(' ')
  picture.length = 0
  await drawCard(world, 'Card', line, view.card, s)
  expect(picture.join(' ').split(say.coachCredit)).toHaveLength(2)
  for (const line of [text(page), text(render(<BigScreen slot="test" view={viewFor('screen', back)} />)),
    text(render(<ResultSummary shown={s} verdict />)), summary(s), text(card),
    cardText(view.line, view.card, s), soloPicture, picture.join(' ')]) {
    expect(line).toContain(title)
    expect(line).toContain('The coach read it this way.')
    expect(line).toContain('Our reading was that Seat 1 cleared it.')
    expect(line).not.toContain('Seat 1 has the job')
    if (choice === 'unsure') expect(line).not.toMatch(/matches an answer|does not match|This is your job/)
  }
  const undone = reload(readRound(back, s.id, null))
  expect(undone.shown).toEqual([original])
  expect(undone.coachReads).toBe(1)
  checkReveal(reveal(undone.shown[0]!), original, false)
  expect(reload(room).shown).toEqual([original])
})

it('compares three separate coach choices and keeps the reply near the form', () => {
  const room = play(start(0), ['away', 'walk'])
  const shown = room.shown[0]!
  const before: Shown = { ...shown, coachReading: [2] }
  const control: Shown = { ...shown, kind: 'same-words', id: 'round-2', coachReading: [] }
  const now: Shown = { ...shown, kind: 'new-words', id: 'round-3', wording: 'Wait.', coachReading: 'unsure' }
  const screen = (compare: boolean) => render(<InLiveRoom value><CoachScreen slot="test" ticket={null}
    view={{ phase: 'revealed', now, before, control }} send={vi.fn()} initialSide={compare ? 'compare' : ''}
    busy={false} fault="Try again." onNew={vi.fn()} /></InLiveRoom>)
  expect(text(screen(true))).toContain('Before: the coach says Seat 2 cleared it. Same words again: the coach says nobody cleared it. After: the coach cannot tell.')
  expect(text(screen(false))).toContain('Try again.Use our reading')
})

it('offers a reading to an active coach in practice and live, only for answering seats', () => {
  const r = play(start(0), ['refused', 'walk'])
  const screen = (live: boolean, ended = false, room = r) => render(<InLiveRoom value={live}><CoachScreen slot="test" ticket={null}
    view={viewFor('coach', room)} send={vi.fn()} onRead={live ? undefined : vi.fn()} ended={ended} busy={false} fault={null} onNew={vi.fn()} /></InLiveRoom>)
  expect(screen(false)).toContain('I read it differently')
  expect(screen(true)).toContain('I read it differently')
  expect(screen(true, true)).not.toContain('I read it differently')
  expect(screen(true, false, play(start(0), []))).not.toContain('I read it differently')
  expect(screen(true, false, readRound(r, r.now.id, [2]))).toContain('Use our reading')
  expect(reveal(r.shown[0]!)).not.toContain('I read it differently')
  for (const seats of [[1], [2, 2], [3]] as Seat[][]) expect(readRound(r, r.now.id, seats)).toBe(r)
  expect(readRound(r, 'round-2', [2])).toBe(r)
  const recorded = { ...r, recordings: { [r.now.id]: { group: 'Test', people: 5, sawRoundBefore: false, recordedOn: '2030-01-02' } } }
  expect(readRound(recorded, r.now.id, [2])).toBe(recorded)
})

it('checks the marked answers, including team plans and any number of clears', () => {
  for (const goal of goals.slice(1)) {
    const r = play(start(0), SEATS.map(() => 'away'), [goal])
    const result = (choice: Seat[] | 'unsure') => goalResult(readRound(r, r.now.id, choice).shown[0]!)
    expect(result([1, 2]).status).toBe(goal.how === 'clear-with-ability' ? 'met' : 'missed')
    expect(result([]).status).toBe(goal.how === 'clear-with-ability' ? 'missed' : 'met')
    expect(result('unsure')).toMatchObject({ status: 'uncertain', canAssign: false })
  }
})
