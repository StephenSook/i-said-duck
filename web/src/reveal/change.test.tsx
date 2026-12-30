import type { ClientMsg, Goal, Role } from '@duck/contracts'
import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- check the finished SVG and text
import { afterEach, expect, it, vi } from 'vitest'
import { sample } from '../content.ts'
import { apply, compared, newRoom, readRound, SEATS, type CoachReading } from '../local/room.ts'
import { after, before, world } from '../story/example.ts'
import { Compare, comparison } from './Compare.tsx'
import { drawComparison } from './save.ts'
import { closeCall } from './closeCall.ts'
import { Picture } from './Picture.tsx'
import * as playback from './PlayBack.tsx'
import { Reveal } from './Reveal.tsx'
import { jobChange, jobLine, spotLine } from './say.ts'
import { TimeStrip } from './TimeStrip.tsx'

vi.mock('../ui/motion.ts', () => ({ useStill: () => true, useClock: () => [3] }))
afterEach(() => vi.unstubAllGlobals())

const point = (x: number, y = 19) => ({ x, y })
const spot = [point(38, 17), point(42, 17), point(42, 21), point(38, 21)]
function start(dead = false) {
  const habit = { ...sample.habits.find(h => h.state === (dead ? 'dead' : 'alive'))!, spot }
  const scenes = sample.scenes.slice(0, 2).map(r => ({ ...r, spot, entryAt: 8, habitId: habit.id, scene: {
    ...r.scene, madeUp: true, players: r.scene.players.map(p => p.seat ? { ...p, ...point(33) } : p),
  } }))
  return newRoom({ ...sample, madeUp: true, habits: [habit], scenes }, { id: 'test', revealAfter: 0 })
}

type Move = 'empty' | 'away' | 'walk' | 'pass' | 'clear' | 'remote' | 'late' | 'late cast' | 'late edge' | 'edge' | 'short' | 'brush' | 'tie' | 'reach'
function play(moves: Move[], room = start(), wording = 'Check the corner.', how: Goal['how'] = 'clear-with-ability') {
  function send(role: Role, msg: ClientMsg) {
    const step = apply(room, role, msg, { now: 0 })
    if ('refused' in step) throw Error(step.refused.why)
    room = step.room
  }
  if (room.phase === 'revealed') send('coach', { type: 'next', roundId: room.now.id })
  const roundId = room.now.id
  send('coach', { type: 'seal', roundId, wording, goals: [{ who: 'one', how, grade: 'best' }] })
  for (const seat of SEATS) {
    const move = moves[seat - 1]
    if (!move || move === 'empty') continue
    const x = { away: 29, walk: 40, pass: 49, clear: 40, remote: 36, late: 40, 'late cast': 36, 'late edge': 38, edge: 38, short: 37.8, brush: 40, tie: 40, reach: 35 }[move]
    const path = move === 'brush' ? [point(33), point(38, 17), point(40, 14)] : [point(33), point(x)]
    const stamp = ['clear', 'remote', 'late cast', 'reach'].includes(move) ? { ability: 'Drone', at: 1 } : null
    const leaveAt = move.startsWith('late') ? 10 : move === 'tie' ? 7 : 0
    send(seat, { type: 'lock', roundId, draft: { path, leaveAt, endLevel: 0, stamp } })
  }
  send('coach', { type: 'reveal', roundId })
  return room
}

const round = (...moves: Move[]) => play(moves).shown[0]!
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

it('starts with all paths and one stopped clock through the longest displayed round', () => {
  const first = { ...before, roundEndsAt: 31 }
  const html = render(<Compare world={world} before={first} now={after} control={null} alone />)
  expect(html.match(/type="range"/g)).toHaveLength(1)
  expect(html).toContain('max="31"')
  expect(html).toContain('class="toggle">Save as picture</button>')
  expect(html).toContain('>Step 1 s<')
  expect(html.match(/data-arrow=/g)).toHaveLength(first.answers.length + after.answers.length)
})

it('saves the displayed attempts in order, with dates and only group confidence', async () => {
  const lines: string[] = []
  const maps: number[][] = []
  const g = new Proxy({
    rotate: vi.fn(),
    measureText: (text: string) => ({ width: text.length * 16 }),
    fillText: (text: string) => lines.push(text),
    translate: (x: number, y: number) => { if (y > world.size.h) maps.push([x, y]) },
  }, { get: (target, key) => Reflect.get(target, key) ?? vi.fn() })
  vi.stubGlobal('document', { fonts: { ready: Promise.resolve() }, createElement: () => ({ getContext: () => g }) })
  const retry = play(['clear'], play(['away']))
  const third = play(['empty', 'clear'], retry, 'Try again.')
  const view = compared(third.shown)
  const source = { people: 5, recordedOn: '2030-01-02', sawRoundBefore: false }
  const recordings = { [view.now.id]: { ...source, rounds: [{ ...source, shown: { ...after, feelCount: { sure: 4, guessing: 1 } } }] } }
  const result = comparison({ world, ...view, before: view.before!, alone: true, recordings })
  const wide = await drawComparison(result, false)
  const text = lines.join(' ')
  const arrows = result.panels.flatMap(p => p.shown.answers).filter(a => !a.hold && a.path.length > 1)
  expect(arrows.length).toBeGreaterThan(0)
  expect(g.rotate).toHaveBeenCalledTimes(arrows.length)
  expect(text).toContain(result.change)
  expect(text).toContain('1 person alone.')
  expect(text).toContain(after.wording)
  expect(text).not.toContain('Try again.')
  expect(text).toContain('Same words again')
  expect(text).toContain('5 arrows, 5 plans.')
  expect(text).toContain('1 of 5 was guessing.')
  expect(text).not.toMatch(/Seat \d was (sure|guessing)/)
  expect(text).toContain('Recorded run, 5 people, Jan 2, 2030.')
  expect(text).toContain('Counted in made-up rounds')
  expect(text).toContain('We cannot tell if the new words helped.')
  expect(maps).toHaveLength(3)
  expect(new Set(maps.map(([x]) => x)).size).toBe(3)
  expect(new Set(maps.map(([, y]) => y)).size).toBe(1)
  maps.length = lines.length = 0
  const narrow = await drawComparison(comparison({ ...compared(retry.shown), world, before: retry.shown[0]!, alone: true }), true)
  expect(narrow.width).toBeLessThan(wide.width)
  expect(maps).toHaveLength(2)
  expect(maps[1]![1]).toBeGreaterThan(maps[0]![1]!)
  expect(lines.join(' ')).toContain('The words did not change.')
  expect(lines.join(' ')).not.toContain('new words helped')
})

it('draws each scene at the shared second until its own clock stops', () => {
  const clock = vi.spyOn(playback, 'useReplay')
  try {
    for (const at of [0, 1.5, 19]) {
      clock.mockReturnValue({ at, slider: {}, button: <button /> })
      const html = render(<Compare world={world} before={before} now={after} control={null} alone />)
      const dots = (svg: string) => svg.match(/<g data-dot="\d".*?<\/g>/gs) ?? []
      const second = Math.min(at, 18)
      expect(html).toContain(`>Second ${second}${second === 18 ? ' (end)' : ''}<`)
      const positions = dots(html)
      expect(positions).toHaveLength(before.answers.length + after.answers.length)
      expect(positions).toEqual([
        ...dots(render(<playback.ReplayMap world={world} shown={before} at={at} />)),
        ...dots(render(<playback.ReplayMap world={world} shown={after} at={second} />)),
      ])
    }
  } finally { clock.mockRestore() }
})

it('compares the job even when both rounds have five plans and two visitors', () => {
  expect(jobLine(before)).toBe('Nobody has the job.')
  expect(jobLine(after)).toBe('Seat 2 has the job.')
  expect(jobChange(before, after)).toBe('Before: nobody had the job. After: seat 2 has it.')
  expect(jobChange(before, before)).toBe('No change: nobody has the job.')
  expect(jobChange(after, after)).toBe('No change: seat 2 has the job.')
})

it('separates a visit from a clear and names every timely clearer, even when only one was requested', () => {
  expect(jobLine(round('pass', 'away', 'away', 'away', 'away'))).toBe('Nobody has the job.')
  expect(jobLine(round('walk'))).toBe('Seat 1 goes to the spot without clearing it.')
  expect(jobLine(round('empty', 'remote'))).toBe('Seat 2 has the job.')
  expect(jobLine(round('clear', 'away', 'remote'))).toBe('Seats 1 and 3 have the job.')
  expect(jobLine(round('late'))).toBe('Seat 1 gets there late.')
  expect(jobLine(round('late cast'))).toBe('Seat 1 uses an ability late.')
  const stopped = play(['clear'], start(true)).shown[0]!
  expect(jobLine(stopped)).toBe('Seat 1 has the job.')
  expect(render(<Compare world={world} before={before} now={stopped} control={null} alone />)).toContain('It was spent where this habit has stopped.')
  expect(jobLine(round())).toBe('Nobody answered.')
  expect(jobChange(round(), round())).toBe('Nobody answered either time.')
  expect(jobLine(round('away'))).toBe('Nobody who answered has the job.')
  expect(jobChange(before, round('short'))).toBe('Before: nobody had the job. After: too close to call.')
  expect(jobChange(round('edge'), round('edge'))).not.toContain('No change')
})

it('uses the actual team goal and keeps missing answers distinct from close calls', () => {
  const team = (how: Goal['how'], n: number) => play(Array<Move>(n).fill('away'), start(), 'Wait.', how).shown[0]!
  expect(jobLine(team('ignore', 5))).toBe('Nobody spent anything here.')
  expect(jobLine(team('go-around', 5))).toBe('Everybody kept clear.')
  const short = team('ignore', 2)
  expect(jobLine(short)).toBe('2 of 5 answered, too few to tell.')
  expect(spotLine(short)).toBe(jobLine(short))
  expect(spotLine(team('ignore', 0))).toBe('')
})

it('credits a coach reading without filling in an unanswered seat', () => {
  const room = play(['away', 'clear'])
  const coach = (choice: CoachReading) => readRound(room, room.now.id, choice).shown[0]!
  expect(jobLine(coach([1]))).toBe('The coach says Seat 1 cleared it.')
  expect(jobLine(coach([2, 1]))).toBe('The coach says Seats 1 and 2 cleared it.')
  expect(jobLine(coach([]))).toBe('The coach says nobody cleared it.')
  expect(jobLine(coach('unsure'))).toBe('The coach cannot tell.')
  expect(spotLine(coach('unsure'))).toBe('The coach cannot tell.')
  expect(jobLine(coach([5]))).toBe('Seat 2 has the job.')
})

it('keeps the same-words retry in order and reads the recorded map instead of the practice answer', () => {
  const retry = play(['clear'], play(['away']))
  const third = play(['empty', 'clear'], retry, 'Try again.')
  const view = compared(third.shown)
  const pair = render(<Compare world={world} {...compared(retry.shown)} before={retry.shown[0]!} alone />)
  expect(pair).toContain('Before: nobody who answered had the job. After: seat 1 has it.')
  const html = render(<Compare world={world} {...view} before={view.before!} alone />)
  expect(html).toContain('Before: nobody who answered had the job. Same words again: seat 1 has it. After: seat 2 has it.')
  expect(html).toContain('We cannot tell if the new words helped.')
  expect(html).not.toContain('>Seat 2 has the job.<')
  const source = { people: 5, recordedOn: '2030-01-02', sawRoundBefore: false }
  const recordings = { [view.now.id]: { ...source, rounds: [{ ...source, shown: before }] } }
  const saved = render(<Compare world={world} before={after} now={view.now} control={null} alone recordings={recordings} />)
  expect(saved).toContain('Before: seat 2 had the job. After: nobody has it.')
  expect(saved).toContain('Recorded run, 5 people')
})

it.each([
  ['edge', "Seat 2's arrow ends near the edge of the spot."],
  ['short', "Seat 2's arrow ends near the edge of the spot."],
  ['brush', "Seat 2's arrow passes near the edge of the spot."],
  ['tie', 'Seat 2 reaches the spot at 7.93 s, close to when the first attacker goes in at 8 s.'],
  ['reach', "Seat 2's ability is near the limit of its reach."],
] as const)('explains %s from the arrow that can change the reading', (move, line) => {
  const s = round('away', move)
  expect(s.reading.sure).toBe(false)
  expect(closeCall(s)).toBe(line)
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } })
  const html = render(<Reveal shown={s} world={world} alone />)
  const visible = text(html)
  expect(visible.match(/Too close to call/g)).toHaveLength(1)
  expect(visible).not.toContain('A small wobble in one arrow')
  expect(html.match(/class="big-line">([^<]+)/)?.[1]?.replace('&#x27;', "'")).toBe(line + ' So we do not score it.')
  const strip = text(render(<TimeStrip shown={s} />))
  expect(strip).not.toContain('Too close to call')
  if (s.reading.arrivals[1]!.at !== null) expect(strip).toMatch(/filled square.*open circle/i)
})

it('avoids picking a single seat when several paths could change the result', () => {
  expect(closeCall(round('edge', 'edge'))).toBe('A small wobble could change who reaches the spot in time.')
  const both = play(['reach', 'reach', 'away', 'away', 'away'], start(), 'Save it.', 'ignore').shown[0]!
  expect(both.reading.sure).toBe(false)
  expect(closeCall(both)).toBe('A small wobble could change whether an ability reaches the spot.')
  const one = round('reach', 'clear')
  expect(one.reading.sure).toBe(false)
  expect(closeCall(one)).toBe("Seat 1's ability is near the limit of its reach.")
})

it('checks the whole route when the job is to go around, even after entry', () => {
  const around = (second: Move) => play(['late edge', second, 'away', 'away', 'away'], start(), 'Go around.', 'go-around').shown[0]!
  expect(around('away').reading.sure).toBe(false)
  expect(closeCall(around('away'))).toBe("Seat 1's arrow ends near the edge of the spot.")
  expect(around('late edge').reading.sure).toBe(false)
  expect(closeCall(around('late edge'))).toBe('A small wobble could change which arrows reach the spot.')
})

it('labels zero, both marks and a pass on the way to another place', () => {
  const strip = text(render(<TimeStrip shown={round('pass', 'away')} />))
  expect(strip).toContain('0 s')
  expect(strip).toContain('Seat 1 passes the spot')
  expect(strip).toMatch(/filled square.*open circle/i)
  expect(text(render(<TimeStrip shown={round('pass', 'pass')} />))).toContain('Seats 1 and 2 pass the spot together')
  expect(text(render(<TimeStrip shown={round('walk', 'pass')} />))).toContain('Seat 2 passes the spot')
})

it('paints every line and paper gap before any head, including guesses and replay', () => {
  const guess = { seat: 1 as const, draft: before.answers[0]! }
  for (const [node, n] of [
    [<Picture world={world} shown={before} guess={guess} drawn={0.6} />, 6],
    [<playback.PlayBack world={world} shown={after} still alone />, 5],
  ] as const) {
    const svg = render(node)
    const paths = [...svg.matchAll(/<defs><path id="([^"]+)"/g)].map(match => match[1])
    expect(new Set(paths).size).toBe(n)
    expect([...svg.matchAll(/<use href="#([^"]+)"/g)].map(match => match[1])).toEqual(paths.flatMap(id => [id, id]))
    expect(svg.match(/data-head=/g)).toHaveLength(n)
    expect(svg.match(/stroke-linecap="round"/g)).toHaveLength(2 * n)
    expect(svg.lastIndexOf('stroke-linecap="round"')).toBeLessThan(svg.indexOf('data-head='))
  }
})
