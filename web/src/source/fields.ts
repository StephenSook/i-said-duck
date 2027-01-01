// Validate JSON before it reaches a component. Exact keys also keep private fields out.
import type { Count, Habit, HabitAnswer, Place, Point, WeaponView } from '@duck/contracts'
import type { Call, Common, Comparison, Depth, Follow, HabitCheck, NewSpot, Next, Permissions, Picks, Score, Stand } from '../habits/depth.ts'
import { cameTrue, combined } from '../habits/picks.ts'
import { EARLY_MATCHES, EARLY_ROUNDS, GONE, LATER_ROUNDS, OFTEN } from '../habits/rule.ts'
import type { PracticeRecord } from '../content.ts'
import type { AbilityInfo, Files, Landings, LandingTest, MainPlayer, OldNote, Tried } from '../habits/join.ts'
import { MAX_OPENING_ROUNDS, type OpeningData } from '../local/peek-opening.ts'
import type { ClipIndex } from './clips.ts'
import type { World } from '../map/route.ts'

export function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error('The season files do not match.')
}

type Check = (value: unknown) => boolean
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const fields = <T>(shape: Record<keyof T, Check>): Check => {
  const keys = Object.keys(shape) as (keyof T & string)[]
  return v => object(v) && keys.length === Object.keys(v).length && keys.every(k => Object.hasOwn(v, k) && shape[k](v[k]))
}
const list = (item: Check, min = 0, max = 100_000): Check =>
  v => Array.isArray(v) && v.length >= min && v.length <= max && v.every(item)
const dictionary = (item: Check): Check => v => object(v) && Object.entries(v).every(([k, x]) => text(k) && item(x))
const one = (...choices: unknown[]): Check => v => choices.includes(v)
const nullable = (check: Check): Check => v => v === null || check(v)
const number = (min: number, max: number): Check => v => typeof v === 'number' && v >= min && v <= max
const integer = (min = 0, max = 10_000_000): Check => {
  const inRange = number(min, max)
  return v => Number.isInteger(v) && inRange(v)
}
const n = integer()
const flag = one(true, false)
const text: Check = v => typeof v === 'string' && v.length <= 256 && !!v.trim() && v === v.trim()
  && !/[\p{Cc}\u2013\u2014\u2018\u2019\u201c\u201d;]/u.test(v) && !Object.hasOwn(Object.prototype, v)
const id: Check = v => typeof v === 'string' && text(v) && /^[\w-]{1,96}$/.test(v)
const day: Check = v => typeof v === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(v)
  && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v
const countDay: Check = v => v === '' || day(v)
const countFields = fields<Count>({ hits: n, rounds: n, series: n, from: countDay, to: countDay })
const count: Check = v => {
  if (!countFields(v)) return false
  const c = v as Count
  return c.hits <= c.rounds && c.series <= c.rounds && (c.rounds === 0 || c.series > 0) && !!c.from === !!c.to && c.from <= c.to
}
const level = integer(0, 10)
const xy = { x: number(0, 1000), y: number(0, 1000) }
const point = fields(xy)
const polygon = list(point, 3, 512)
const cells = list(fields({ x: n, y: n, level, count: integer(1) }))
const side = one('attack', 'defence')
const quality = one('1hz', '5hz')
const windowOfUse = one('buy', 's0to20', 's20to40', 'after', null)
const place = { name: text, at: point, level }
const world = {
  madeUp: flag, name: text, size: fields({ w: integer(1, 1000), h: integer(1, 1000) }),
  walls: list(polygon, 0, 256), places: list(fields(place), 1, 256),
}
type Floor = World & { starts?: { attack: Point; defence: Point } }
const floor = fields({ ...world, starts: fields({ attack: point, defence: point }) })
const plain = fields<World>(world)
const map: Check = v => plain(v) || floor(v)
const path = list(point, 1, 512)
const walks = fields<Place>({ ...place, routeFrom: fields({ 1: path, 2: path, 3: path, 4: path, 5: path }) })
const maxRoundSeconds = 300
const round = {
  schema: one(1), habitId: id, spot: polygon, spotLevel: level, similarId: id, entryAt: number(0, maxRoundSeconds), roundEndsAt: number(0, maxRoundSeconds),
  pickedBecause: text, approvedBy: one('us', 'coach', 'agent', 'person'), approvedAt: nullable(day), use: one('solo'),
  scene: fields<PracticeRecord['scene']>({
    schema: one(1), madeUp: flag, id, map: text, side, freezeSecond: number(0, maxRoundSeconds), quality, floor: one('footsteps', 'hand'),
    players: list(fields({ ...xy, level, seat: nullable(integer(1, 5)), agent: text, ours: flag, ageSeconds: number(0, 2) }), 5, 10),
  }),
} satisfies Record<keyof Omit<PracticeRecord, 'goal'>, Check>
const team = { team: text, map: text, side }
const ability = { agent: text, ability: text }
const habit = fields<Habit>({
  id, ...team, ...ability, patch: text, early: count, later: count, others: count, spot: polygon, spotLevel: level, cells,
  range: list(number(0, 1), 2, 2), timing: fields({ buy: n, s0to20: n, s20to40: n, after: n }),
  state: one('alive', 'unclear', 'dead'), thin: flag, quality, roster: one('same-five', 'changed', 'unknown'),
  byEye: fields({ confirmed: n, watched: n }),
  boxes: list(fields<Habit['boxes'][number]>({
    hit: flag, part: one('early', 'later'), match: v => typeof v === 'string' && /^M[1-9]\d{0,7}$/.test(v),
    date: nullable(day), roundNumber: nullable(integer(1, 999)), stood: nullable(point), event: text, patch: text,
    opponent: nullable(text), agent: text, weapon: nullable(text), comp: list(text, 0, 5), window: windowOfUse,
  })),
})
const answer = fields<HabitAnswer>({ habitId: id, ...ability, from: point, window: windowOfUse, teams: n, count })
const weapon = fields<WeaponView>({
  ...team, weapon: one('Operator', 'Odin'), held: count, bought: n, kept: n, moved: n, forward: n, back: n, early: n, late: n,
  agents: list(fields({ agent: text, rounds: n })), cells,
})
const info = fields<AbilityInfo>({ ...ability, kind: one('device', 'recon', 'smoke', 'stall', 'flash'), placed: flag, recorded: flag })
const tried = fields<Tried>({ ...team, ...ability, used: count, tested: flag })
const note = fields<OldNote>({ keptBy: text, habitId: id })
const holders = { mainPlayerRounds: n, someoneElseRounds: n }
const maps = { madeUp: flag, maps: list(map) }
type Example = Pick<Habit, 'map' | 'early' | 'later' | 'others'> & { habitId: string }
const examples = list(fields<Example>({ map: text, habitId: id, early: count, later: count, others: count }), 2, 256)
const span = { total: integer(1), from: day, to: day, countedBy: text }
const score = number(-Number.MAX_VALUE, 0)
const tested = { from: day, to: day, countedBy: text, people: integer(1), rounds: integer(1) }
const seconds = number(Number.MIN_VALUE, Number.MAX_VALUE)
/** Pairs of arrows for the same words, and how many of them gave the same answer. */
const agreement = (people: number): Check => v => object(v) && Number(v.agreements) <= Number(v.pairs)
  && fields({ ...tested, agreements: n, pairs: integer(1), people: integer(people) })(v)
const heldOnly = fields({ ...span, held: n })
/** In how many cases the later count fell inside each method's range. */
const inside = fields({ simple: n, raw: n, model: n })
const within = (v: unknown, total: unknown) => object(v) && Object.values(v).every(k => Number(k) <= Number(total))
const breakdown = fields({ ...span, from: countDay, to: countDay, held: n, faded: n, unclear: n })
const short = fields({ ...span, simple: score, raw: score, model: score })
const whole = fields({ ...span, simple: score, raw: score, model: score, inside, habits: fields({ total: integer(1), inside }) })
/** Habits are some of the cases, so they can hold no more of them, and no more hits or misses. */
const partOf = (some: unknown, all: Record<string, unknown>) => object(some) && within(some.inside, some.total) && object(some.inside) && object(all.inside)
  && Object.entries(some.inside).every(([k, hits]) => {
    const inside = Number((all.inside as Record<string, unknown>)[k])
    return Number(hits) <= inside && Number(some.total) - Number(hits) <= Number(all.total) - inside
  })
const results: Record<string, Check> = {
  habits: v => heldOnly(v) || (object(v) && breakdown(v) && !!v.from === !!v.to
    && Number(v.held) + Number(v.faded) + Number(v.unclear) === v.total),
  methods: v => short(v) || (object(v) && whole(v) && within(v.inside, v.total) && partOf(v.habits, v)),
  luck: fields({ ...span, round: n, team: n, match: n }),
  doorway: fields({ ...span, advice: n, metres: one(1, 2, 4) }),
  arrows: fields({ ...span, agreed: n, target: integer(1) }),
  words: fields({ ...span, sameWords: n, newWords: n }),
  samePerson: agreement(1),
  otherPeople: agreement(2),
  // The middle of the measured times. One very slow or very fast try must not decide it.
  coachTime: fields({ ...tested, withPageSeconds: seconds, withoutPageSeconds: seconds }),
}
export const testResults: Check = v => object(v) && Object.keys(v).length > 1 &&
  Object.entries(v).every(([key, row]) => key === 'madeUp' || (Object.hasOwn(results, key) && results[key]!(row)
    && object(row) && String(row.from) <= String(row.to)
    && (!('total' in row) || Object.entries(row).every(([k, value]) => k === 'metres' || typeof value !== 'number' || value <= Number(row.total)))))
const tests: Check = v => object(v) && flag(v.madeUp) && testResults(v)
  && (!v.madeUp || Object.keys(v).every(k => ['madeUp', 'habits', 'luck'].includes(k)))
/** Every field of `need`, and any of `may`. */
const withAny = (need: Record<string, Check>, may: Record<string, Check>): Check => v => object(v) &&
  fields({ ...need, ...Object.fromEntries(Object.entries(may).filter(([k]) => Object.hasOwn(v, k))) })(v)
const scene = withAny(round, { goal: one('clear-with-ability', 'ignore', 'go-around') })
const change = fields<NonNullable<MainPlayer['change']>>({ changed: nullable(flag), hits: n, rounds: integer(1), from: countDay, to: countDay })
const windows = fields<NonNullable<MainPlayer['windows']>>({ map: text, minCell: integer(1), s0to20: cells, s20to40: cells })
const main = withAny(holders, { missingMovement: n, change: nullable(change), windows })
const optional = (shape: Record<string, Check>): Check => v =>
  object(v) && Object.keys(v).every(k => Object.hasOwn(shape, k) && shape[k]!(v[k]))
const verdict = one('alive', 'dead', 'unclear', 'not a habit', 'no other team to compare', 'too few rounds')
const follow = fields<Follow>({ weeks: one(2, 4, 8, 12), device: nullable(text), watched: integer(1), held: n, from: day, to: day })
const common = fields<Common>({ ...team, ability: text, early: count, others: count, at: point, reason: one('less than twice as often') })
const comparisons = fields<Comparison>({ habitId: id, ...ability, window: windowOfUse, with: nullable(count), without: nullable(count) })
const other = nullable(fields({ at: point, hits: integer(1) }))
const next = fields<Next>({ early: other, later: other, compared: n, lower: n, excluded: n })
const newSpot = fields<NewSpot>({ ...team, ability: text, early: count, later: count, at: point })
const draw = fields({ observed: n, round: list(n, 1), match: list(n, 1) })
const metre = fields<Point>({ x: n, y: n })
const throws = ['snake-bite', 'incendiary', 'hot-hands', 'nanoswarm', 'paint-shells', 'shock-bolt',
  'frag-ment', 'mosh-pit', 'special-delivery', 'razorvine', 'aftershock']
const landingTest = fields<LandingTest>({
  ability: one(...throws), passed: flag, reason: one('few', 'coverage', 'wide', 'aim', null),
  ring: nullable(n), held: nullable(n), casts: n, from: day, to: day,
})
const landings = fields<Landings>({
  tests: list(landingTest, throws.length, throws.length),
  looks: list(fields({ ...team, ability: text, part: one('early', 'later'), places: list(fields({ at: metre, count }), 1, 3) })),
  answers: list(fields({ habitId: id, ...ability, window: one('buy', 's0to20', 's20to40', 'after'), at: metre, hits: integer(3), throws: integer(3) })),
})
const repeat = { moreThanChance: flag, small: verdict, large: verdict, earlier: verdict }
const stand = fields<Stand>({
  ...team, ...ability, ...repeat, at: metre, early: count, later: count, others: count, state: one('alive', 'dead', 'unclear'),
})
const after = fields({
  won: fields({ early: nullable(count), later: nullable(count) }),
  lost: fields({ early: nullable(count), later: nullable(count) }),
})
const watchSeconds = integer(1, Number.MAX_SAFE_INTEGER)
const checks = withAny(repeat, {
  smallLater: count, largeLater: count,
  watch: fields({ early: watchSeconds, later: watchSeconds }),
  tries: integer(1), teamTries: integer(1), wider: nullable(count), sameEvent: flag,
  full: fields({ early: nullable(count), later: nullable(count), others: nullable(count) }),
  after,
})
const call = fields<Call>({ ...team, ability: text, at: metre, low: number(0, 1), early: count, later: count, plain: n })
const picks = withAny({ ours: n, plain: n, tried: n, short: n, empty: n, from: countDay, to: countDay }, {
  calls: list(v => {
    if (!call(v)) return false
    const { early, later, plain } = v as Call
    return early.hits > 0 && early.rounds >= EARLY_ROUNDS && early.series >= EARLY_MATCHES &&
      later.rounds >= LATER_ROUNDS && plain <= later.rounds && early.to <= later.from
  }),
  season: fields<Score>({ ours: n, plain: n, tried: integer(1), from: day, to: day }),
})
const inOrder = (r: Score) => Math.max(r.ours, r.plain) <= r.tried && !!r.from === !!r.to && r.from <= r.to
/** The list is part of the season, so no number of the season can be smaller.
 * With fewer than ten calls left out, the difference gives their results away. */
const holds = (all: Score, r: Score) => all.ours >= r.ours && all.plain >= r.plain && all.tried - r.tried >= 10 &&
  all.tried - all.ours >= r.tried - r.ours && all.tried - all.plain >= r.tried - r.plain &&
  (!r.from || (all.from <= r.from && all.to >= r.to))
const depth = optional({
  standTries: fields({ attack: n, defence: n }),
  stands: list(v => {
    if (!stand(v)) return false
    const { early, later, others, state } = v as Stand
    const strong = (c: Count) => 100 * c.hits >= OFTEN * c.rounds && c.hits * others.rounds >= 2 * others.hits * c.rounds
    return early.rounds >= EARLY_ROUNDS && early.series >= EARLY_MATCHES && later.rounds >= LATER_ROUNDS && others.rounds > 0 &&
      early.to <= later.from && others.to <= later.from && strong(early) &&
      state === (strong(later) ? 'alive' : 100 * later.hits <= GONE * later.rounds ? 'dead' : 'unclear')
  }),
  checks: dictionary(v => {
    const r = v as HabitCheck
    return checks(v) && (r.teamTries ?? 0) <= (r.tries ?? 0) && (r.wider === undefined) === (r.sameEvent === undefined)
  }),
  picks: v => {
    const r = v as Picks
    return picks(v) && (r.calls !== undefined || inOrder(r)) &&
      (!r.season || (r.calls !== undefined && inOrder(r.season) && holds(r.season, r)))
  },
  stale: list(v => {
    const r = v as Follow
    return follow(v) && r.held <= r.watched && r.from <= r.to
  }),
  common: list(v => {
    if (!common(v)) return false
    const { early: a, others: b } = v as Common
    return a.rounds >= 30 && a.series >= 2 && b.rounds > 0 && 5 * a.hits >= 2 * a.rounds && a.hits * b.rounds < 2 * b.hits * a.rounds
  }),
  comparisons: list(comparisons),
  next: dictionary(v => next(v) && (v as Next).lower <= (v as Next).compared),
  newSpots: list(v => {
    if (!newSpot(v)) return false
    const { early: a, later: b } = v as NewSpot
    return a.rounds >= 30 && a.series >= 2 && a.hits === 0 && b.rounds >= 10 && 5 * b.hits >= 2 * b.rounds
  }),
  dropped: dictionary(integer(0, Number.MAX_SAFE_INTEGER)),
  shuffle: v => {
    const r = v as NonNullable<Depth['shuffle']>
    return draw(v) && r.round.length === r.match.length
  },
} satisfies Record<keyof Depth, Check>)
const permissions = fields<Permissions>({ dates: flag, opponents: flag, singleRounds: flag, roundPairs: flag })
const search = { madeUp: flag, abilities: list(info, 1), tried: list(tried), oldNotes: list(note) }
const season = { madeUp: flag, habits: list(habit) }
const practice = { madeUp: flag, habits: list(habit, 1) }
const opening = fields<OpeningData>({
  habitId: id,
  rounds: list(fields<OpeningData['rounds'][number]>({
    date: day, match: text, roundNumber: integer(1, 999), players: list(metre, 5, 5), device: nullable(metre),
  }), 1, MAX_OPENING_ROUNDS),
})

const clipRow = { map: text, date: day, stood: nullable(metre), hit: flag }
const clipFile = (row: Check, after: Check) => withAny({ madeUp: flag, clips: dictionary(dictionary(dictionary(row))) }, { after })
const clipClock = { useAt: nullable(v => typeof v === 'number' && v >= 0 && v <= 2 && Number.isInteger(v * 10)) }
const clipIndex = clipFile(withAny(clipRow, clipClock), list(id, 0, 512))
// Same list as scenes.ROLE_OF. A name from the position table is never an agent.
const agent = one('iso', 'jett', 'neon', 'phoenix', 'raze', 'reyna', 'waylay', 'yoru', 'breach', 'fade',
  'gekko', 'kay/o', 'skye', 'sova', 'tejo', 'astra', 'brimstone', 'clove', 'harbor', 'omen', 'viper',
  'chamber', 'cypher', 'deadlock', 'killjoy', 'sage', 'veto', 'vyse')
const sample = (end: number): Check => v => Array.isArray(v) && v.length === 3 && typeof v[0] === 'number' &&
  Number.isInteger(v[0] * 10) && v[0] >= 0 && v[0] <= end && n(v[1]) && n(v[2])
const players = list(fields({ agent, side, track: list(sample(10), 1, 101) }), 6, 10)
const afterRounds = dictionary(fields({
  map: text, end: number(0.1, 20), players: list(fields({ seat: integer(1, 5), track: list(sample(20), 1, 201) }), 5, 5),
}))
export const clipFields = clipFile(withAny({ ...clipRow, players }, clipClock), afterRounds)

export type Documents = Omit<Files, 'pond' | 'maps'> & {
  season: Files['season'] & { clipIndex?: ClipIndex; tests?: Record<string, unknown> }
  world: Floor
  places: { madeUp: boolean; places: Record<string, Place[]> }
  scenes: PracticeRecord[]
  habits: Pick<Files['season'], 'madeUp' | 'habits'> & { opening?: OpeningData }
  maps: { madeUp: boolean; maps: Floor[]; note?: string; examples?: Example[] }
}
const parts = {
  world: map, places: fields({ madeUp: flag, places: dictionary(list(walks, 1, 256)) }), scenes: list(scene, 0, 512),
  habits: (v: unknown) => fields(practice)(v) || fields({ ...practice, opening })(v),
  // examplesFor checks the two optional choices against the playable rounds after joining the files.
  season: withAny(season, { clipIndex, ownTeam: text, tests, landings, permissions, lastMatch: () => true, secondHabit: () => true, ownHabits: () => true }),
  answers: fields({ madeUp: flag, answers: list(answer) }),
  weapons: fields({ madeUp: flag, weapons: list(weapon), mainPlayer: dictionary(main) }),
  tried: (v: unknown) => fields(search)(v) || fields({ ...search, depth })(v),
  maps: (v: unknown) => fields(maps)(v) || fields({ ...maps, note: text })(v)
    || fields({ ...maps, examples })(v) || fields({ ...maps, examples, note: text })(v),
}
const documents = fields<Documents>(parts)

/** The three files that somebody who was let into a room may load. The walks stay empty, because the page works them out from the room's own starts. */
export function checkFloors(input: { world: unknown; maps: unknown }): asserts input is Pick<Documents, 'world' | 'maps'> {
  requireValid(map(input.world) && fields(maps)(input.maps))
}

/** The files whose own shape is wrong. For the command that packs a season. */
export const brokenFiles = (input: Record<string, unknown>) => (Object.keys(parts) as (keyof Documents)[]).filter(key => !parts[key](input[key]))

export function checkFields(input: unknown): asserts input is Documents {
  requireValid(documents(input))
  const d = input as Documents
  const allow = d.season.permissions
  const dates = allow?.dates !== false
  requireValid(dates || !d.season.landings)
  const summary = d.season.tests?.habits
  if (object(summary) && 'faded' in summary) requireValid(!!summary.from === dates)
  const evidence = d.tried.depth
  const habits = [...d.habits.habits, ...d.season.habits]
  const counts = [
    ...habits.flatMap(h => [h.early, h.later, h.others]),
    ...d.tried.tried.map(t => t.used), ...d.answers.answers.map(a => a.count), ...d.weapons.weapons.map(w => w.held),
    ...(evidence?.stands ?? []).flatMap(r => [r.early, r.later, r.others]),
    ...(evidence?.picks?.calls ?? []).flatMap(r => [r.early, r.later]),
    ...(evidence?.common ?? []).flatMap(r => [r.early, r.others]),
    ...(evidence?.comparisons ?? []).flatMap(r => [r.with, r.without]),
    ...(evidence?.newSpots ?? []).flatMap(r => [r.early, r.later]),
    ...Object.values(evidence?.checks ?? {}).flatMap(r => [
      r.smallLater, r.largeLater, r.wider, ...Object.values(r.full ?? {}), ...Object.values(r.after ?? {}).flatMap(group => Object.values(group)),
    ]),
    ...Object.values(d.weapons.mainPlayer).map(r => r.change),
  ]
  requireValid(counts.every(c => !c || !!c.from === dates))
  const score = evidence?.picks
  if (score?.calls) {
    const calls = score.calls
    const later = combined(calls, 'later')
    if (calls.length !== score.tried || later.from !== score.from || later.to !== score.to ||
      calls.filter(c => cameTrue(c)).length !== score.ours || calls.filter(c => cameTrue(c, c.plain)).length !== score.plain) {
      throw new Error('The first pick totals do not match the calls.')
    }
  }
  if (score) requireValid(!!score.from === (dates && score.tried > 0))
  requireValid(d.scenes.every(r => !!r.approvedAt === dates) && (dates || !evidence?.stale?.length))
  requireValid(allow?.roundPairs === false ? !d.scenes.length : d.scenes.length >= 2)
  requireValid(!d.habits.opening || (dates && allow?.singleRounds !== false && allow?.roundPairs !== false))
  requireValid(allow?.opponents !== false || !d.tried.oldNotes.length)
  // One use at a spot is one round.
  requireValid(allow?.singleRounds !== false || (Object.values(evidence?.next ?? {}).every(r => [r.early, r.later].every(s => !s || s.hits > 1)) &&
    (score?.calls ?? []).every(c => c.early.hits > 1)))
  // A second count beside the first could leave one round when the two are compared.
  requireValid(allow?.singleRounds !== false || (Object.values(d.weapons.mainPlayer).every(r => !r.windows && !r.change) && !evidence?.comparisons?.length &&
    Object.values(evidence?.checks ?? {}).every(c => !c.full && !c.wider)))
  for (const h of habits) {
    const { watch, after, small, large, smallLater, largeLater } = evidence?.checks?.[h.id] ?? {}
    for (const c of [smallLater, largeLater]) if (c) requireValid(dates && allow?.singleRounds !== false && c.rounds > 0 && c.from >= h.early.to)
    // The same rule that names a habit gone: at most 1 in 10 of the later rounds.
    for (const [state, c] of [[small, smallLater], [large, largeLater]] as const) if (c && (state === 'dead' || state === 'alive')) requireValid((state === 'dead') === (10 * c.hits <= c.rounds))
    if (watch) requireValid(watch.early <= h.early.rounds * maxRoundSeconds && watch.later <= h.later.rounds * maxRoundSeconds)
    // A small group, or what is left beside a large one, could give one round away.
    if (after) requireValid(allow?.singleRounds !== false && [after.won, after.lost].every(g => (['early', 'later'] as const).every(part => !g[part] || g[part].rounds >= LATER_ROUNDS)))
    requireValid(h.boxes.every(b => !!b.date === dates && (allow?.opponents !== false || b.opponent === null)))
  }
}
