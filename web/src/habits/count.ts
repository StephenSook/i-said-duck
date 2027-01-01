// Counting and filtering. Every number on the page comes from one list of rounds, through countOf.
import type { Count, Habit, Point, RoundBox, WeaponView } from '@duck/contracts'
import type { Stand } from './depth.ts'
import type { AbilityInfo, HabitData, Kind } from './join.ts'
import { ANSWER_CLOSE, EARLY_MATCHES, EARLY_ROUNDS, ENOUGH, LATER_ROUNDS, METRES } from './rule.ts'
import { distance, middle } from './cluster.ts'

export type Part = RoundBox['part']
export type Extra = 'patch' | 'when' | 'weapon' | 'comp'
export type Pick4 = 'team' | 'map' | 'side' | 'ability'
export type Look = Record<Exclude<Pick4, 'side'> | Extra | 'agent', string> & {
  side: Habit['side']; later: boolean; on: Part; table: boolean
}
/** `there` = they set it in the spot. `hit` = and it also fits the round time that was picked. */
export type Box = RoundBox & { there: boolean }
export type Why = 'never' | 'few' | 'none' | 'unrecorded' | 'unsearched' | 'spread'
export type Seen =
  | { kind: 'habit'; habit: Habit; boxes: Box[]; early: Count; later: Count; narrowed: boolean }
  | { kind: 'stand'; stand: Stand }
  | { kind: 'weapon'; view: WeaponView }
  | { kind: 'empty'; why: Why; count: Count | null; habit?: Habit; boxes?: Box[] }   // A filter may leave rounds but no hits.

export const WEAPONS = ['Operator', 'Odin'] as const
export const WINDOWS = ['buy', 's0to20', 's20to40', 'after'] as const
const PICKS = ['team', 'map', 'side', 'ability'] as const
const EXTRAS = ['patch', 'when', 'weapon', 'comp'] as const
const KINDS: Kind[] = ['device', 'recon', 'smoke', 'stall', 'flash']
const FIRST_AGENTS = ['cypher', 'killjoy', 'vyse', 'chamber']

export const isWeapon = (ability: string) => (WEAPONS as readonly string[]).includes(ability)
export const compKey = (comp: string[]) => [...comp].sort().join(',')
const unique = <T>(list: T[]) => [...new Set(list)]
export const fits = (a: Record<Pick4, string>, b: Partial<Record<Pick4, string>>) => PICKS.every((k) => b[k] === undefined || a[k] === b[k])

export function countOf(boxes: RoundBox[], part?: Part): Count {
  const mine = part ? boxes.filter((b) => b.part === part) : boxes
  const days = mine.flatMap((b) => b.date ?? []).sort()
  return { hits: mine.filter((b) => b.hit).length, rounds: mine.length, series: unique(mine.map((b) => b.match)).length, from: days[0] ?? '', to: days.at(-1) ?? '' }
}

/** The low end of the range first, so many rounds beat a lucky few. */
export const strongest = (habits: Habit[]) => [...habits].sort((a, b) => b.range[0] - a.range[0] || b.early.rounds - a.early.rounds || a.id.localeCompare(b.id))

/** Patch, weapon and line-up leave whole rounds out. Round time does not: a round without a use still counts. */
export const slice = (h: Habit, look: Pick<Look, Extra>): Box[] => h.boxes
  .filter((b) => (!look.patch || b.patch === look.patch) && (!look.weapon || b.weapon === look.weapon) && (!look.comp || compKey(b.comp) === look.comp))
  .map((b) => ({ ...b, there: b.hit, hit: b.hit && (!look.when || b.window === look.when) }))

type Known = Record<Pick4, string> & { agent: string }
export const spots = (data: HabitData) => [...strongest(data.habits), ...(data.depth?.stands ?? [])]
const views = (data: HabitData, own = data.ownTeam): Known[] => [
  ...spots(data),
  // The fullest count says most. Our own team comes last, because this page is about the others.
  ...[...data.weapons].sort((a, b) => Number(a.team === own) - Number(b.team === own) || b.held.hits - a.held.hits)
    .map((w) => ({ ...w, ability: w.weapon, agent: '' })),
]

export function find(look: Look, data: HabitData): Seen {
  const here = data.tried.filter((t) => t.team === look.team && t.map === look.map && t.side === look.side)
  if (isWeapon(look.ability)) {
    const view = data.weapons.find((w) => fits({ ...w, ability: w.weapon }, look))
    return view ? { kind: 'weapon', view } : { kind: 'empty', why: here.length ? 'few' : 'none', count: null }
  }
  if (data.abilities.some((a) => a.ability === look.ability && !a.recorded)) return { kind: 'empty', why: 'unrecorded', count: null }
  const habit = data.habits.find((h) => fits(h, look))
  if (habit) {
    if (data.permissions?.singleRounds === false) {
      return { kind: 'habit', habit, boxes: [], early: habit.early, later: habit.later, narrowed: false }
    }
    const narrowed = EXTRAS.some((k) => look[k])
    const boxes = slice(habit, look)
    const [early, later] = [countOf(boxes, 'early'), countOf(boxes, 'later')]
    if (!early.rounds && (!look.later || !later.rounds)) return { kind: 'empty', why: 'none', count: null, habit }
    if (!early.hits && (!later.rounds || (!look.later && early.rounds))) return { kind: 'empty', why: early.rounds >= EARLY_ROUNDS ? 'never' : 'few', count: early, habit, boxes }
    return { kind: 'habit', habit, boxes, early, later, narrowed }
  }
  const stand = data.depth?.stands?.find(s => fits(s, look))
  if (stand) return { kind: 'stand', stand }
  const row = here.find((t) => t.ability === look.ability)
  const used = row?.used
  if (!used?.rounds) return { kind: 'empty', why: 'none', count: null }
  if (used.rounds < ENOUGH) return { kind: 'empty', why: 'few', count: used }
  if (!used.hits) return { kind: 'empty', why: 'never', count: used }
  const device = data.abilities.find((a) => a.ability === look.ability)?.kind === 'device'
  if (row!.tested && (device || data.depth?.stands && data.depth.standTries?.[look.side])) {
    return { kind: 'empty', why: 'spread', count: used }
  }
  return { kind: 'empty', why: device ? 'few' : 'unsearched', count: used }
}

/** Fewest changes first. Keep the ability on a tie, then use the usual habit order. */
export function nearest(look: Look, data: HabitData) {
  // At most four extra filters. Try dropping the fewest first.
  const drops: Extra[][] = [[]]
  for (const key of EXTRAS) if (look[key]) drops.push(...drops.map(keys => [...keys, key]))
  drops.sort((a, b) => a.length - b.length)
  let best
  let cost = Infinity
  for (const h of spots(data)) {
    if (h.team !== look.team || !h.early.hits) continue
    const changes = PICKS.filter(k => h[k] !== look[k]).map(k => h[k])
    const agent = look.agent && look.agent !== h.agent
    for (const drop of drops) {
      const clear = agent ? [...drop, 'agent' as const] : drop
      const score = 2 * (changes.length + clear.length) + Number(h.ability !== look.ability)
      if (score >= cost) break
      const next = { ...look, ...pick4(h) }
      for (const key of clear) next[key] = ''
      if ('at' in h) {
        if (EXTRAS.some(k => next[k])) continue
        next.later = false
        next.on = 'early'
        next.table = false
      } else if (find(next, data).kind !== 'habit') continue
      cost = score
      best = { look: next, changes, clear }
      break
    }
  }
  return best
}

export type Group = { kind: Kind | 'weapon'; list: Pick<AbilityInfo, 'ability' | 'agent'>[] }
export function menu(look: Pick<Look, 'map' | 'agent'>, data: HabitData) {
  const agents = new Set(data.tried.filter((t) => t.map === look.map).map((t) => t.agent))
  const rank = (a: AbilityInfo) => (FIRST_AGENTS.indexOf(a.agent) + 1 || FIRST_AGENTS.length + 1)
  const known = data.abilities.filter((a) => !agents.size || agents.has(a.agent)).sort((a, b) => rank(a) - rank(b))
  const shown = known.filter((a) => !look.agent || a.agent === look.agent)
  const ability: Group[] = KINDS.map((kind) => ({ kind, list: shown.filter((a) => a.kind === kind) }))
  if (!look.agent) ability.push({ kind: 'weapon', list: WEAPONS.map((w) => ({ ability: w, agent: '' })) })
  return {
    team: unique([...data.habits, ...data.weapons, ...data.tried].map((r) => r.team)).sort((a, b) => a.localeCompare(b)),
    map: Object.keys(data.worlds).sort((a, b) => a.localeCompare(b)), side: ['defence', 'attack'] as const,
    ability: ability.filter((g) => g.list.length), agent: unique(known.map((a) => a.agent)),
  }
}

/** Both can show all of their abilities together. */
export function theirHabits(look: Look, data: HabitData) {
  return data.habits.filter(h => h.team === look.team && h.map === look.map && h.side === look.side &&
    (!look.ability || h.ability === look.ability) && (!look.agent || h.agent === look.agent))
}

export function extras(look: Look, data: HabitData): Record<Extra, string[]> {
  const boxes = theirHabits(look, data).flatMap(h => h.boxes.filter(b => look.later || b.part === 'early'))
  const all = (get: (b: RoundBox) => string | null) => unique(boxes.flatMap((b) => get(b) || [])).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  return { patch: all((b) => b.patch), when: boxes.length ? [...WINDOWS] : [], weapon: all((b) => b.weapon), comp: all((b) => compKey(b.comp)) }
}

export function smallSample(h: Pick<Habit, 'early' | 'later'>) {
  return h.early.rounds < EARLY_ROUNDS || h.early.series < EARLY_MATCHES || h.later.rounds < LATER_ROUNDS
}

export function closeSpots(a: Habit, b: Habit) {
  return a.spotLevel === b.spotLevel && distance(middle(a.spot), middle(b.spot)) <= ANSWER_CLOSE
}

function firstPair(data: HabitData, own = data.ownTeam) {
  const shown = data.habits.filter(h => data.worlds[h.map] && h.spot.length && h.early.hits >= 2 && !smallSample(h))
  const ours = shown.filter(h => h.team === own)
  return strongest(shown).find(t => t.team !== own && ours.some(u =>
    t.map === u.map && t.side !== u.side && closeSpots(t, u)))
}

/** What a link shows. What the link does not say is filled in with the strongest view that fits. */
export function read(query: URLSearchParams, data: HabitData): Look {
  const text = (key: string) => query.get(key) ?? ''
  const asked = data.habits.find((h) => h.id === query.get('habit'))
  const said: Partial<Record<Pick4, string>> = {}
  const known: Record<Pick4, string[]> = {
    team: views(data).concat(data.tried).map((v) => v.team), map: Object.keys(data.worlds), side: ['defence', 'attack'],
    ability: [...WEAPONS, ...data.abilities.map((a) => a.ability)],
  }
  for (const key of PICKS) {
    const typed = query.get(key)
    const loose = known[key].includes(typed ?? '') ? typed : known[key].find((k) => k.toLowerCase() === typed?.toLowerCase()) ?? typed
    const value = asked?.[key] ?? loose
    if (value && (key !== 'side' || value === 'attack' || value === 'defence')) said[key] = value
  }
  const agent = text('agent')
  const all = views(data, query.get('own') ?? data.ownTeam).filter((v) => !agent || said.ability || v.agent === agent)
  let base = Object.keys(said).length ? undefined : all.find((v) => data.ready.includes((v as Partial<Habit>).id ?? ''))
  if (text('view') === 'both' && ![...PICKS, ...EXTRAS, 'habit', 'agent', 'later', 'on'].some(k => text(k))) {
    base = firstPair(data, query.get('own') ?? data.ownTeam) ?? base
  }
  // Let go of what was asked from the right, until something fits.
  const keys = PICKS.filter((k) => said[k] !== undefined)
  for (let n = keys.length; !base && n >= 0; n--) base = all.find((v) => fits(v, Object.fromEntries(keys.slice(0, n).map((k) => [k, said[k]!]))))
  base ??= { team: '', map: Object.keys(data.worlds)[0] ?? '', side: 'defence', ability: data.abilities[0]?.ability ?? '', agent: '' }
  const pick = { team: base.team, map: base.map, side: base.side, ability: base.ability, ...said } as Pick<Look, Pick4>
  if (query.get('view') === 'both' && !said.ability) pick.ability = ''
  const later = text('later') === '1'
  const totals = data.abilities.some(a => a.ability === pick.ability && a.kind !== 'device')
  const extra = totals || isWeapon(pick.ability) || data.permissions?.singleRounds === false ? () => '' : text
  return {
    ...pick, agent: data.abilities.some((a) => (!pick.ability || a.ability === pick.ability) && a.agent === agent) ? agent : '',
    patch: extra('patch'), when: WINDOWS.find(w => w === extra('when')) ?? '', weapon: extra('weapon'), comp: extra('comp'),
    later, on: later && text('on') === 'later' ? 'later' : 'early', table: text('table') === '1',
  }
}

export function write(look: Look): URLSearchParams {
  const out = new URLSearchParams()
  for (const key of [...PICKS, 'agent', ...EXTRAS] as const) if (look[key]) out.set(key, look[key])
  if (look.later) out.set('later', '1')
  if (look.on === 'later') out.set('on', 'later')
  if (look.table) out.set('table', '1')
  return out
}

/** One filter changes. Filters to its left never move. Those to its right move only when nothing fits any more. */
export function change(look: Look, key: Pick4 | Extra | 'agent', value: string, data: HabitData): Look {
  let next = { ...look, [key]: value } as Look
  if ((EXTRAS as readonly string[]).includes(key)) return next
  const all = views(data)
  const keep = { team: [3, 2, 1], map: [3, 2], side: [3] }
  if (!next.ability) {
    if (!menu(next, data).agent.includes(next.agent)) next.agent = ''
  } else if (key === 'agent' && value) {
    const mine = menu(next, data).ability.flatMap((g) => g.list)
    const best = all.find((v) => v.agent === value && fits(v, { team: look.team, map: look.map, side: look.side }))
    if (!mine.some((a) => a.ability === look.ability)) next.ability = best?.ability ?? mine[0]?.ability ?? look.ability
  } else if (key !== 'agent') {
    if (key in keep && !all.some((v) => fits(v, pick4(next)))) {
      for (const n of keep[key as keyof typeof keep]) {
        const best = all.find((v) => PICKS.slice(0, n).every((k) => v[k] === next[k]))
        if (best) { next = { ...next, ...pick4(best) }; break }
      }
      const listed = menu({ map: next.map, agent: '' }, data).ability.flatMap((g) => g.list)
      if (!listed.some((a) => a.ability === next.ability)) next.ability = listed[0]?.ability ?? next.ability
    }
    if (!data.abilities.some((a) => a.ability === next.ability && a.agent === next.agent)) next.agent = ''
  }
  const offered = extras(next, data)
  for (const k of EXTRAS) if (!offered[k].includes(next[k])) next[k] = ''
  return { ...next, later: false, on: 'early' }
}
const pick4 = (v: Record<Pick4, string>) => ({ team: v.team, map: v.map, side: v.side, ability: v.ability }) as Pick<Look, Pick4>

/** Every view a person can reach with the filters. The browser test opens all of them. */
export function everyView(data: HabitData): string[] {
  const out: string[] = []
  const blank = read(new URLSearchParams(), data)
  const { team, map, side } = menu(blank, data)
  for (const t of team) for (const m of map) for (const s of side) {
    for (const { ability, agent } of menu({ map: m, agent: '' }, data).ability.flatMap((g) => g.list)) {
      const look: Look = { ...blank, team: t, map: m, side: s, ability }
      const add = (more: Partial<Look>) => out.push(String(write({ ...look, ...more })))
      add({})
      const offered = extras({ ...look, later: true }, data)
      if (!offered.when.length) continue
      add({ agent })
      add({ later: true, on: 'later' })
      for (const patch of ['', ...offered.patch]) for (const when of ['', ...offered.when]) for (const weapon of ['', ...offered.weapon]) for (const comp of ['', ...offered.comp]) {
        add({ patch, when, weapon, comp, later: true })
      }
    }
  }
  return unique(out)
}

export type Note = Record<Exclude<Pick4, 'side'> | 'place', string> & { side: Habit['side'] }
/** Her old note against our count. A note about another place has no count, because we only count one spot. */
export function check(note: Note, data: HabitData): { word: 'true' | 'unclear' | 'gone' | 'no-count'; habit: Habit | null; elsewhere: boolean } {
  const habit = data.habits.find((h) => fits(h, { team: note.team, map: note.map, side: note.side, ability: note.ability })) ?? null
  if (!habit) return { word: 'no-count', habit, elsewhere: false }
  if (note.place && !placesNear(habit, data).includes(note.place)) return { word: 'no-count', habit, elsewhere: true }
  return { word: ({ alive: 'true', unclear: 'unclear', dead: 'gone' } as const)[habit.state], habit, elsewhere: false }
}

/** The nearest named place, and any other within 10 metres: two people may name one spot differently. */
export function placesNear(h: Pick<Habit, 'map' | 'spot'>, data: HabitData): string[] {
  const at = middle(h.spot)
  const all = [...(data.worlds[h.map]?.places ?? [])].sort((a, b) => distance(a.at, at) - distance(b.at, at))
  return all.filter((p, i) => !i || distance(p.at, at) <= 10).map((p) => p.name)
}

// Older files have one rounded position per round. Count nearby metres once per distinct position.
function fromBoxes(habit: Habit, part: 'early' | 'later') {
  const cells = new Map<string, { at: Point; hits: number }>()
  for (const b of habit.boxes) {
    if (b.part !== part || b.hit || !b.stood) continue
    const key = JSON.stringify([b.stood.x, b.stood.y])
    const cell = cells.get(key)
    if (cell) cell.hits++
    else cells.set(key, { at: b.stood, hits: 1 })
  }
  let best = null
  for (const { at } of cells.values()) {
    let hits = 0
    for (let x = -METRES; x <= METRES; x++) for (let y = -METRES; y <= METRES; y++) {
      if (x * x + y * y <= METRES ** 2) hits += cells.get(JSON.stringify([at.x + x, at.y + y]))?.hits ?? 0
    }
    if (!best || hits > best.hits) best = { at, hits }
  }
  return best
}

/** Undefined means too little evidence. Null means we looked and found no other spot. */
export function nextSpot(habit: Habit, data: HabitData, part: 'early' | 'later') {
  const count = habit[part]
  if (data.permissions?.dates === false || !count.from || !count.to) return undefined
  if (part === 'early' ? count.rounds < EARLY_ROUNDS || count.series < EARLY_MATCHES : count.rounds < LATER_ROUNDS)
    return undefined
  const row = data.depth?.next?.[habit.id]
  if (data.permissions?.singleRounds === false) {
    const spot = row?.[part]
    return spot && spot.hits > 1 ? spot : null
  }
  return row ? row[part] : fromBoxes(habit, part)
}
