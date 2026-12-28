// pnpm doorways input.json output-directory [1|4]
// Input is { madeUp, rounds: Finished[] }. Each world describes one walkable floor.
import { fork } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Answer, Point, Reading, RecordedRun, SceneRecord, Shown } from '@duck/contracts'
import C from '@duck/contracts/constants.json' with { type: 'json' }
import { inSpot, random, readArrows } from '@duck/reader'
import { hitsWall, inWorld, route, type World } from '../web/src/map/route.ts'
import { goalLine, jobTitle, resultLines } from '../web/src/reveal/say.ts'

export type Finished = Pick<RecordedRun, 'madeUp' | 'recordedOn' | 'answers' | 'people'>
  & Pick<SceneRecord, 'spot' | 'entryAt'> & Pick<Shown, 'goals'>
  & { world: World; spotLevel: number }

const warning = 'made-up input, not a result'
const distances = [0, 1, 2, 4]
const tau = 2 * Math.PI
const edges = (points: Point[]) => points.map((a, i) => [a, points[(i + 1) % points.length]!] as const)
const onSegment = (p: Point, a: Point, b: Point) =>
  Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) < 1e-9
  && (p.x - a.x) * (p.x - b.x) + (p.y - a.y) * (p.y - b.y) <= 0

export function floor({ world, answers, spotLevel }: Finished) {
  const { walls } = world
  const vertices = walls.flat()
  const free = (p: Point) => inWorld(p, world) && !walls.some(w => inSpot(p, w))
  const clear = (a: Point, b: Point) => !hitsWall(a, b, walls)
    && !vertices.some(p => onSegment(p, a, b))
  const dots = answers.filter(a => a.endLevel === spotLevel).map(a => a.path[0]!)
  if (!dots.length || !dots.every(free)) throw Error('Check the player dots and floor.')
  // The route finder rounds to metres. Check every actual segment, including both ends.
  const reachableDots = [...dots]
  const reachable = (p: Point) => reachableDots.some(d => clear(d, p)) || dots.some(d => {
    const walk = route(d, p, world)
    if (walk.length < 2 || !walk.every((q, i) => free(q) && (!i || clear(walk[i - 1]!, q)))) return false
    // Reuse verified bends as starting points for subsequent walks.
    reachableDots.push(...walk.slice(1, -1))
    return true
  })
  return (ring: Point[], centre: Point) => ring.every(free)
    && edges(ring).every(([a, b]) => clear(a, b))
    && !vertices.some(v => inSpot(v, ring)) && free(centre) && reachable(centre)
}

export function centreOf(ring: Point[]) {
  const sum = ring.reduce((s, p) => ({ x: s.x + p.x, y: s.y + p.y }), { x: 0, y: 0 })
  return { x: sum.x / ring.length, y: sum.y / ring.length }
}

export function sampler(round: Finished, seed: number) {
  const { spot, world } = round
  const valid = floor(round)
  const origin = centreOf(spot)
  if (!valid(spot, origin)) throw Error('Original ring overlaps a wall, leaves the map or cannot be reached.')
  const next = random(seed)
  return (metres: number) => {
    for (let attempt = 0; attempt < 10000; attempt++) {
      const direction = next() * tau
      const centre = metres
        ? { x: origin.x + metres * C.unitsPerMetre * Math.cos(direction),
            y: origin.y + metres * C.unitsPerMetre * Math.sin(direction) }
        : { x: next() * world.size.w, y: next() * world.size.h }
      const angle = next() * tau
      const c = Math.cos(angle), s = Math.sin(angle)
      const ring = spot.map(p => ({
        x: centre.x + c * (p.x - origin.x) - s * (p.y - origin.y),
        y: centre.y + s * (p.x - origin.x) + c * (p.y - origin.y),
      }))
      if (valid(ring, centre)) return ring
    }
    throw Error('Could not fit enough reachable rings. No partial result.')
  }
}

// A path outside this padded box cannot touch the ring even after any shake,
// slack check or ability. All such misses give exactly the same Reading.
export function reader(round: Finished) {
  const { answers, goals, entryAt, spotLevel } = round
  const pad = Math.max(C.spotSlack, C.fingerWidth / 2, answers.some(a => a.stamp) ? C.abilityReach : 0) + C.tolerance
  const bounds = (points: Point[]) => {
    const xs = points.map(p => p.x), ys = points.map(p => p.y)
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
  }
  const paths = answers.flatMap(a => a.path.map((p, i) => bounds([p, a.path[i + 1] ?? p])))
  let miss: Reading | undefined
  return (spot: Point[]) => {
    const b = bounds(spot)
    const far = paths.every(p => p.right + pad < b.left || b.right + pad < p.left
      || p.bottom + pad < b.top || b.bottom + pad < p.top)
    if (far && miss) return miss
    const reading = readArrows(answers, spot, goals, entryAt, { spotLevel })
    if (far) miss = reading
    return reading
  }
}

function counts(goals: Finished['goals']) {
  return {
    total: 0, owner: 0, advice: 0, becameUnsure: 0, certainty: 0, plans: 0, openTime: 0,
    goals: goals.map(() => ({ changed: 0, met: 0 })), unvisited: 0, visitedOwner: 0, visitedAdvice: 0,
  }
}

export function compare(base: Reading, moved: Reading, goals: Finished['goals'], out = counts(goals), answers?: Answer[]) {
  const owner = base.seats.join() !== moved.seats.join()
  const adviceFor = (reading: Reading) => {
    const shown = { reading, goals, ...(answers && { answers }) }
    return jobTitle(shown) || goalLine(shown)
  }
  const advice = adviceFor(base) !== adviceFor(moved)
  out.total++
  if (owner) out.owner++
  if (advice) out.advice++
  if (base.sure && !moved.sure) out.becameUnsure++
  if (base.sure !== moved.sure) out.certainty++
  if (base.groups.length !== moved.groups.length) out.plans++
  if (Math.abs(base.uncoveredFor - moved.uncoveredFor) > C.tolerance) out.openTime++
  out.goals.forEach((g, i) => {
    if (moved.goalsMet[i]) g.met++
    if (base.goalsMet[i] !== moved.goalsMet[i]) g.changed++
  })
  if (moved.arrivals.every(a => a.at === null)) out.unvisited++
  else {
    if (owner) out.visitedOwner++
    if (advice) out.visitedAdvice++
  }
  return out
}

function validate(r: Finished) {
  const positive = (n: number) => Number.isFinite(n) && n > 0
  const polygon = (ps: Point[]) => ps.length >= 3 && ps.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))
    && Math.abs(edges(ps).reduce((sum, [a, b]) => sum + a.x * b.y - b.x * a.y, 0)) > 1e-9
  const answer = (a: Answer) => Number.isInteger(a.seat) && a.seat >= 1 && a.seat <= 5
    && a.roundId === r.answers[0]!.roundId && typeof a.roundId === 'string'
    && Number.isFinite(a.leaveAt) && a.leaveAt >= 0 && Number.isInteger(a.endLevel)
    && a.path.length && a.path.length <= C.maxPoints
    && a.path.every(p => Number.isFinite(p.x) && Number.isFinite(p.y) && inWorld(p, r.world))
    && (a.stamp === null || (Number.isFinite(a.stamp.at) && a.stamp.at >= 0 && a.stamp.at <= 1
      && typeof a.stamp.ability === 'string'))
  if (typeof r.madeUp !== 'boolean' || typeof r.world.madeUp !== 'boolean'
    || !/^\d{4}-\d\d-\d\d$/.test(r.recordedOn) || new Date(r.recordedOn).toISOString().slice(0, 10) !== r.recordedOn
    || !Number.isInteger(r.people) || r.people < 1 || r.people > 5
    || !positive(r.world.size.w) || !positive(r.world.size.h) || !r.world.walls.every(polygon)
    || !polygon(r.spot) || !Number.isInteger(r.spotLevel) || !Number.isFinite(r.entryAt) || r.entryAt < 0
    || !r.answers.length || !r.answers.every(answer) || new Set(r.answers.map(a => a.seat)).size !== r.answers.length
    || !r.goals.every(g => ['one', 'any'].includes(g.who) && ['fine', 'best'].includes(g.grade)
      && ['ignore', 'go-around', 'clear-with-ability'].includes(g.how))) throw Error('Invalid finished round.')
}

type Job = { round: Finished; index: number }
function run({ round, index }: Job) {
  const seed = C.seed + index
  const sample = sampler(round, seed)
  const read = reader(round)
  const base = read(round.spot)
  const moves = distances.map(metres => {
    const changes = counts(round.goals)
    for (let i = 0; i < 1000; i++) compare(base, read(sample(metres)), round.goals, changes, round.answers)
    return { metres: metres || null, ...changes }
  })
  const { recordedOn, people, goals } = round
  const { title, count } = resultLines({ reading: base, goals, answers: round.answers })
  return { index, seed, recordedOn, people, goals, base, moves, result: [title, count].filter(Boolean).join(' ') }
}

type Result = ReturnType<typeof run>
const self = fileURLToPath(import.meta.url)
function batch(jobs: Job[]) {
  return new Promise<Result[]>((accept, reject) => {
    const child = fork(self, ['--batch'], { execArgv: ['--import', 'tsx'] })
    child.on('error', reject)
    child.on('message', (reply: Result[] | string) => {
      if (typeof reply === 'string') reject(Error(reply))
      else accept(reply)
    })
    child.on('exit', () => reject(Error('Worker exited before reporting.')))
    child.send(jobs)
  })
}

const share = (n: number, total: number) => total
  ? `${n}/${total} (${(100 * n / total).toFixed(1)}%)` : 'no cases (0/0)'
function overview(rounds: Result[]) {
  const dates = rounds.map(r => r.recordedOn).sort()
  const date = dates[0] === dates.at(-1) ? dates[0] : `${dates[0]} to ${dates.at(-1)}`
  const lines = [`${rounds.length} rounds, ${date}`]
  for (const [i, metres] of distances.entries()) {
    const moves = rounds.map(r => r.moves[i]!)
    const sum = (key: 'owner' | 'advice' | 'becameUnsure' | 'unvisited' | 'total' | 'visitedAdvice') =>
      moves.reduce((n, m) => n + m[key], 0)
    const total = sum('total')
    const visited = total - sum('unvisited')
    lines.push(metres ? `[ Move ${metres} m ]` : '[ Across the map ]',
      `Seats changed in ${share(sum('owner'), total)}.`,
      `Advice changed in ${share(sum('advice'), total)}.`,
      `Became too close to call in ${share(sum('becameUnsure'), total)}.`,
      `No visits in ${share(sum('unvisited'), total)}.`,
      visited ? `Advice changed at ${share(sum('visitedAdvice'), visited)} of visited places.` : 'No visited places to compare.')
  }
  return lines
}

function describe({ index, recordedOn, people, base, moves, goals, result }: Result) {
  const lines = [`Round ${index + 1} on ${recordedOn}. ${people === 1 && base.arrivals.length === 5 ? 'All five are you.' : ''}`, result,
    `Original ring. Seats in time: ${base.seats.join(', ') || 'none'}. Open for ${base.uncoveredFor.toFixed(2)} s. ${base.sure ? 'Sure.' : 'Too close to call.'}`]
  for (const m of moves) {
    const rate = (n: number) => share(n, m.total)
    const visited = m.total - m.unvisited
    lines.push(m.metres ? `[ Move ${m.metres} m ]` : '[ Across the map ]',
      `Seats in time changed in ${rate(m.owner)}. Advice changed in ${rate(m.advice)}.`,
      `Became too close to call in ${rate(m.becameUnsure)}. Certainty changed in ${rate(m.certainty)}.`,
      `Plan count changed in ${rate(m.plans)}. Open time changed in ${rate(m.openTime)}.`,
      ...m.goals.map((g, i) => `Goal ${i + 1} (${goals[i]!.how.replaceAll('-', ' ')}) started ${base.goalsMet[i] ? 'met' : 'unmet'}. Met in ${rate(g.met)}. Changed in ${rate(g.changed)}.`),
      `Nobody visited ${rate(m.unvisited)}.`,
      visited ? `At visited places, seats changed in ${share(m.visitedOwner, visited)} and advice changed in ${share(m.visitedAdvice, visited)}.`
        : 'No visited places to compare.')
  }
  return lines
}

function main() {
  const [input, dir, workers = '4', extra] = process.argv.slice(2)
  if (!input || !dir || !['1', '4'].includes(workers) || extra) throw Error('Use pnpm doorways input.json output-directory [1|4]')
  const data: { madeUp: boolean; rounds: Finished[] } = JSON.parse(readFileSync(input, 'utf8'))
  if (typeof data.madeUp !== 'boolean' || !data.rounds?.length) throw Error('Supply madeUp and finished rounds.')
  data.rounds.forEach(validate)
  const madeUp = data.madeUp || data.rounds.some(r => r.madeUp || r.world.madeUp)
  const batches: Job[][] = Array.from({ length: Math.min(Number(workers), data.rounds.length) }, () => [])
  data.rounds.forEach((round, index) => batches[index % batches.length]!.push({ round, index }))
  return Promise.all(batches.map(batch)).then(parts => {
    const rounds = parts.flat().sort((a, b) => a.index - b.index)
    const lines = [
      'What if the ring moves?',
      ...(rounds.length > 1 ? overview(rounds) : []),
      '[ How to read this ]',
      'Seats are the people who arrive by entry time.',
      'Advice includes who took the job. We count changes in plans separately.',
      'A high share of changes can make the words look fragile.',
      'A low share can hide changes if most rings miss every path.',
      'Moving off every path can remove a job entirely. Compare visited places and short moves near the original ring.',
      'Each move also turns the ring. Visits include late arrivals. Goal counts include uncertain readings.',
      ...rounds.flatMap(describe),
    ]
    const label = madeUp ? warning : 'Doorways'
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'doorways.json'), JSON.stringify({ label, madeUp, random: C.random, rounds }) + '\n')
    const summary = lines.flatMap(line => line.startsWith('[') || line.startsWith('Round ') ? ['', line] : [line])
    const labelled = summary.map(line => madeUp ? warning + (line ? ' | ' + line : '') : line)
    writeFileSync(join(dir, 'doorways.txt'), labelled.join('\n') + '\n')
    console.log(label + ' | Wrote doorways.json and doorways.txt')
  })
}

if (process.argv[1] && resolve(process.argv[1]) === self) {
  if (process.argv[2] === '--batch' && process.send) {
    process.once('message', (jobs: Job[]) => {
      try { process.send!(jobs.map(run)) }
      catch (e) { process.send!(String(e)) }
      process.disconnect!()
    })
  } else {
    Promise.resolve().then(main).catch(e => {
      const reason = e instanceof SyntaxError ? 'Invalid JSON.' : String(e).split('\n')[0]
      console.error('No report | made-up input, not a result | ' + reason)
      process.exitCode = 1
    })
  }
}
