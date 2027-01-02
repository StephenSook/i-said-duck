import type { Goal, Point, Seat } from '@duck/contracts'
import { sample } from '../sample.ts'
import type { Content } from '../content.ts'
import { WINDOWS, fits, isWeapon } from '../habits/count.ts'
import { join, same as sameCount, type HabitData } from '../habits/join.ts'
import { readOpening, type OpeningData } from '../local/peek-opening.ts'
import { hitsWall, inWorld } from '../map/route.ts'
import { checkFields, requireValid as check, type Documents } from './fields.ts'
import { checkIndex, type ClipIndex, type Clips } from './clips.ts'
import { examplesFor } from './examples.ts'

type Plan = { rounds: string[]; how: Goal['how']; words: string; why: string; place?: string }
export type Season = {
  clipIndex?: ClipIndex
  loadClips?: (signal: AbortSignal) => Promise<Clips>
  content: Content; examples: Content[]; data: HabitData; pairs?: Plan[]; opening?: OpeningData; tests?: Record<string, unknown>
}

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y
const distinct = (keys: string[]) => new Set(keys).size === keys.length

function checkRounds({ scenes, world, places, habits }: Content) {
  const records = new Map(scenes.map(r => [r.scene.id, r]))
  for (const { scene, similarId, approvedBy, habitId, entryAt, roundEndsAt, spot, spotLevel } of scenes) {
    const pair = records.get(similarId)
    const habit = habits.find(h => h.id === habitId)
    check(habit && habit.map === world.name && scene.map === world.name && scene.side !== habit.side)
    check(pair && pair.approvedBy === approvedBy && pair.scene.id !== scene.id && pair.habitId === habitId && pair.similarId === scene.id)
    check(0 < entryAt && entryAt < roundEndsAt)
    check(spotLevel === habit.spotLevel && spot.length === habit.spot.length && spot.every((p, i) => same(p, habit.spot[i]!)))
    const seats = new Map<Seat, Point>()
    for (const player of scene.players) {
      check(inWorld(player, world) && player.ours === (player.seat !== null))
      if (player.seat) {
        check(!seats.has(player.seat))
        seats.set(player.seat, player)
      }
    }
    const walks = places[scene.id]
    check(seats.size === 5 && walks && walks.length === world.places.length && distinct(walks.map(p => p.name)))
    for (const place of walks) {
      const onMap = world.places.find(p => p.name === place.name)
      check(onMap && same(place.at, onMap.at) && place.level === onMap.level)
      for (const [seat, start] of seats) {
        const path = place.routeFrom[seat]
        check(same(path[0]!, start) && same(path.at(-1)!, place.at))
        check(path.every((p, i) => inWorld(p, world) && (!i || !hitsWall(path[i - 1]!, p, world.walls))))
      }
    }
  }
}

function checkLandings(data: HabitData) {
  if (!data.landings) return
  const { tests, looks, answers } = data.landings
  check(distinct(tests.map(t => t.ability)))
  for (const { passed, reason, ring, held, casts, from, to } of tests) {
    check(from <= to && from === tests[0]!.from && to === tests[0]!.to)
    check(passed === (reason === null) && (ring === null) === (held === null))
    if (held === null || ring === null) check(reason === 'few')
    else {
      check(held <= casts)
      const failure = casts < 100 ? 'few' : 4 * held < 3 * casts ? 'coverage' : ring > 15 ? 'wide' : null
      check(reason === failure || (!failure && reason === 'aim'))
    }
  }
  const passed = new Set(tests.filter(t => t.passed).map(t => t.ability))
  check(distinct(looks.map(l => JSON.stringify([l.team, l.map, l.side, l.ability, l.part]))))
  const spots = [...data.habits, ...(data.depth?.stands ?? [])]
  const used = new Map<HabitData['tried'][number], number>()
  for (const l of looks) {
    const row = data.tried.find(t => fits(t, l))
    const spot = spots.find(s => fits(s, l))
    check(row && passed.has(l.ability) && (spot || l.part === 'early'))
    check(data.abilities.some(a => a.ability === l.ability && a.recorded))
    const base = spot ? spot[l.part] : row.used
    check(distinct(l.places.map(p => JSON.stringify([p.at.x, p.at.y]))))
    let total = 0
    for (const { at, count } of l.places) {
      check(inWorld(at, data.worlds[l.map]!) && count.hits >= 3 && count.series >= 2 && count.from)
      check(sameCount(count, { ...base, hits: count.hits }))
      total += count.hits
    }
    const combined = (used.get(row) ?? 0) + total
    check(total <= base.rounds && combined <= row.used.hits)
    used.set(row, combined)
  }
  check(distinct(answers.map(a => JSON.stringify([a.habitId, a.ability, a.agent, a.window]))))
  for (const a of answers) {
    const h = data.habits.find(h => h.id === a.habitId)
    check(h && passed.has(a.ability) && a.hits <= a.throws && inWorld(a.at, data.worlds[h.map]!))
    check(data.answers.some(r => r.habitId === a.habitId && r.ability === a.ability && r.agent === a.agent && r.window === a.window))
  }
}

function checkHabits(data: HabitData) {
  const { habits, answers, weapons, worlds, mainPlayer, tried, abilities, oldNotes } = data
  const index = new Map(habits.map(h => [h.id, h]))
  check(index.size === habits.length)
  // Menus look up an ability by name alone, including the two weapon choices.
  check(distinct(abilities.map(a => a.ability)) && abilities.every(a => !isWeapon(a.ability)))
  const known = new Set(abilities.map(a => JSON.stringify([a.agent, a.ability])))
  for (const t of tried) check(Object.hasOwn(worlds, t.map) && known.has(JSON.stringify([t.agent, t.ability])))
  const uses = new Set(tried.map(t => JSON.stringify([t.team, t.map, t.side, t.agent, t.ability])))
  const teams = new Set([...tried, ...weapons].map(row => row.team))
  if (data.ownTeam !== undefined) check(teams.has(data.ownTeam))
  for (const h of habits) {
    const world = worlds[h.map]
    check(world && uses.has(JSON.stringify([h.team, h.map, h.side, h.agent, h.ability])))
    check(h.early.rounds > 0 && h.later.rounds > 0)
    check(h.range[0] <= h.range[1] && h.early.to <= h.later.from)
    check(h.byEye.confirmed <= h.byEye.watched && h.byEye.watched <= h.early.rounds + h.later.rounds)
    check(h.spot.every(p => inWorld(p, world)) && h.cells.every(c => inWorld(c, world) && c.count <= h.early.rounds))
    const numbered = h.boxes.filter(b => b.roundNumber !== null)
    check(distinct(numbered.map(b => b.match + '/' + b.roundNumber)))
    check(h.boxes.every(b => b.agent === h.agent && b.opponent !== h.team &&
      (!b.comp.length || b.comp.includes(b.agent)) && (!b.stood || inWorld(b.stood, world))))
    check(WINDOWS.reduce((sum, k) => sum + h.timing[k], 0) === h.early.hits)
    if (data.permissions?.singleRounds === false) continue
    for (const key of WINDOWS) check(h.timing[key] === h.boxes.filter(b => b.hit && b.part === 'early' && b.window === key).length)
  }
  for (const a of answers) {
    check(known.has(JSON.stringify([a.agent, a.ability])))
    const habit = index.get(a.habitId)
    check(habit && inWorld(a.from, worlds[habit.map]!) && a.teams <= a.count.hits)
  }
  for (const note of oldNotes) check(index.has(note.habitId) && teams.has(note.keptBy))
  for (const [id, row] of Object.entries(data.depth?.checks ?? {})) {
    const h = index.get(id)
    check(h)
    if (row.wider) check(row.wider.rounds <= h.others.rounds && row.wider.from >= h.others.from && row.wider.to <= h.others.to)
    for (const part of ['early', 'later', 'others'] as const) {
      const c = row.full?.[part]
      const all = h[part]
      if (c) check(c.hits <= all.hits && c.rounds - c.hits <= all.rounds - all.hits &&
        c.series <= all.series && c.from >= all.from && c.to <= all.to)
    }
    if (row.after) for (const part of ['early', 'later'] as const) {
      const all = h[part]
      const groups = [row.after.won[part], row.after.lost[part]].filter(c => c !== null)
      const sum = (k: 'hits' | 'rounds') => groups.reduce((n, c) => n + c[k], 0)
      check(sum('hits') <= all.hits && sum('rounds') - sum('hits') <= all.rounds - all.hits &&
        groups.every(c => c.series <= all.series && c.from >= all.from && c.to <= all.to))
    }
  }
  for (const [id, row] of Object.entries(data.depth?.next ?? {})) {
    const habit = index.get(id)
    check(habit)
    for (const part of ['early', 'later'] as const) {
      const spot = row[part]
      check(!spot || (inWorld(spot.at, worlds[habit.map]!) && spot.hits <= habit[part].rounds - habit[part].hits))
    }
  }
  const { common = [], newSpots = [], stands = [], standTries, picks } = data.depth ?? {}
  const calls = picks?.calls ?? []
  check(distinct(calls.map(c => JSON.stringify([c.team, c.map, c.side]))))
  if (calls.length) {
    const devices = new Set(abilities.filter(a => a.kind === 'device' && a.recorded).map(a => a.ability))
    const key = (c: typeof calls[number] | typeof tried[number]) => JSON.stringify([c.team, c.map, c.side, c.ability])
    const used = new Map(tried.map(t => [key(t), t.used]))
    for (const c of calls) {
      const all = used.get(key(c))
      check(all && devices.has(c.ability) && c.early.hits + Math.max(c.later.hits, c.plain) <= all.hits &&
        c.early.rounds + c.later.rounds <= all.rounds && c.early.series + c.later.series <= all.series &&
        c.early.from >= all.from && c.later.to <= all.to)
    }
  }
  const counted = (c: { team: string; map: string; side: string }) => tried.filter(t => t.team === c.team && t.map === c.map && t.side === c.side)
  for (const c of [...common, ...newSpots, ...stands, ...calls]) check(teams.has(c.team) && Object.hasOwn(worlds, c.map) && inWorld(c.at, worlds[c.map]!))
  check(distinct(stands.map(s => JSON.stringify([s.team, s.map, s.side, s.ability]))))
  check((data.depth?.stands === undefined) === (standTries === undefined))
  if (standTries) {
    const tools = new Set(abilities.filter(a => a.kind !== 'device').map(a => a.ability))
    for (const side of ['attack', 'defence'] as const) {
      // A restricted export can omit some of the cases used in the chance check.
      check(tried.filter(t => t.side === side && t.tested && tools.has(t.ability)).length <= standTries[side])
    }
  }
  for (const s of stands) {
    check(abilities.some(a => a.ability === s.ability && a.kind !== 'device' && a.recorded && !a.placed))
    const row = counted(s).find(t => t.ability === s.ability && t.agent === s.agent)
    check(row?.tested && s.early.hits + s.later.hits <= row.used.hits &&
      s.early.rounds + s.later.rounds <= row.used.rounds && s.early.series + s.later.series <= row.used.series &&
      s.early.from >= row.used.from && s.later.to <= row.used.to)
  }
  for (const c of common) check(counted(c).some(t => t.ability === c.ability && t.tested))
  // A new setup can be with a device that the team never used before, so there is no older row for it.
  for (const c of newSpots) check(counted(c).length > 0 && data.abilities.some(a => a.ability === c.ability))
  for (const c of data.depth?.comparisons ?? []) {
    check(answers.some(a => a.habitId === c.habitId && a.ability === c.ability && a.agent === c.agent && a.window === c.window))
  }
  const keys = weapons.map(w => [w.team, w.map, w.side, w.weapon.toLowerCase()].join('/'))
  check(distinct(keys) && keys.length === Object.keys(mainPlayer).length)
  weapons.forEach((w, i) => {
    const main = mainPlayer[keys[i]!]
    check(distinct(w.agents.map(a => a.agent)))
    const held = w.held.hits
    const map = worlds[w.map]
    check(map && w.cells.every(c => inWorld(c, map) && c.count <= held))
    check(main && main.mainPlayerRounds + main.someoneElseRounds === held)
    const { windows, change: c } = main
    if (windows) {
      check(windows.map === w.map)
      const key = (cell: typeof w.cells[number]) => JSON.stringify([cell.x, cell.y, cell.level])
      const totals = new Map(w.cells.map(cell => [key(cell), cell.count]))
      for (const cells of [windows.s0to20, windows.s20to40]) {
        check(distinct(cells.map(key)) && cells.every(cell =>
          cell.count >= windows.minCell && cell.count <= (totals.get(key(cell)) ?? 0)))
      }
      // A window leaves out counts under the limit, so each missing one can hide at most that many rounds.
      const most = (cells: typeof w.cells, k: string) => cells.find(cell => key(cell) === k)?.count ?? windows.minCell - 1
      check([...totals].every(([k, count]) => count <= most(windows.s0to20, k) + most(windows.s20to40, k)))
    }
    if (c) check(c.hits <= c.rounds && c.rounds < held &&
      c.from >= w.held.from && c.from <= c.to && c.to <= w.held.to)
    check((main.missingMovement ?? 0) + w.moved <= held)
    check(w.forward + w.back <= w.moved && w.moved <= held && w.early <= held && w.late <= held)
  })
}

export function checkWorlds(floors: Documents['world'][]) {
  check(distinct(floors.map(w => w.name)))
  for (const w of floors) {
    const inside = (p: Point) => inWorld(p, w)
    check(w.walls.every(wall => wall.every(inside)) && w.places.every(p => inside(p.at)) && distinct(w.places.map(p => p.name)))
    if (w.starts) check(inside(w.starts.attack) && inside(w.starts.defence))
  }
  return floors
}

export function seasonOf(input: unknown, strict = false): Season {
  checkFields(input)
  const { world, habits, scenes, places, maps } = input
  const floors = checkWorlds([world, ...maps.maps])
  check(places.madeUp === world.madeUp && habits.madeUp === world.madeUp && scenes.every(s => s.scene.madeUp === world.madeUp))
  const ordered = floors.flatMap(w => scenes.filter(r => r.scene.map === w.name))
  const data = join({ ...input, pond: { ...habits, world, scenes: ordered } })
  checkHabits(data)
  checkLandings(data)
  const { clipIndex } = input.season
  if (clipIndex) checkIndex(clipIndex, data)
  if (strict) examplesFor(input.season, data.habits, data.ready, true)
  check(habits.habits.every(h => h.map === world.name))
  check(distinct(scenes.map(r => r.scene.id)) && Object.keys(places.places).length === scenes.length)
  const { tests } = input.season
  if (tests) check(tests.madeUp === world.madeUp)
  if (data.permissions?.roundPairs === false) {
    check(!maps.examples)
    return { content: sample, examples: [sample], pairs: [], data, tests, clipIndex }
  }
  const playable = new Set(scenes.map(r => r.scene.map))
  check(playable.has(world.name) && [...playable].every(name => Object.hasOwn(data.worlds, name)))
  // Only an explicit index can promote a habit-map floor to a playable one.
  const index = maps.examples
  if (index) {
    check(playable.size > 1 && index.length === data.ready.length && distinct(index.map(e => e.habitId)))
    for (const e of index) {
      const h = data.habits.find(h => h.id === e.habitId)
      check(h && h.map === e.map && data.ready.includes(h.id))
      check(sameCount(e.early, h.early) && sameCount(e.later, h.later) && sameCount(e.others, h.others))
    }
  } else check(playable.size === 1)

  const examples = floors.filter(w => playable.has(w.name)).map((floor): Content => {
    const rounds = scenes.filter(r => r.scene.map === floor.name)
    const example: Content = {
      madeUp: floor.madeUp, world: floor, scenes: rounds, recorded: [],
      habits: floor === world ? habits.habits : data.habits.filter(h => h.map === floor.name && data.ready.includes(h.id)),
      places: Object.fromEntries(rounds.map(({ scene }) => [scene.id, places.places[scene.id]!])),
    }
    checkRounds(example)
    return example
  })
  // Use the same lookup as bundled pairs, but each uploaded round can have its own plan.
  const pairs = scenes.flatMap(({ goal, scene, habitId }): Plan[] => {
    if (!goal || goal === 'clear-with-ability') return []
    const thing = data.habits.find(h => h.id === habitId)!.ability.toLowerCase()
    const words = goal === 'ignore' ? `Leave the ${thing} alone.` : `Go around the ${thing}.`
    return [{ rounds: [scene.id], how: goal, words, why: '' }]
  })
  const season = { content: examples[0]!, examples, pairs, data, tests, clipIndex }
  if (habits.opening) return { ...season, opening: readOpening(habits.opening, habits.habits, world) }
  return season
}
