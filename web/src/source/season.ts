import type { Point, Seat } from '@duck/contracts'
import type { Content } from '../content.ts'
import { WINDOWS, isWeapon } from '../habits/count.ts'
import { join, type HabitData } from '../habits/join.ts'
import { readOpening, type OpeningData } from '../local/peek-opening.ts'
import { inWorld } from '../map/route.ts'
import { checkFields, requireValid as check, type Documents } from './fields.ts'

export type Season = { content: Content; data: HabitData; opening?: OpeningData }

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y
const distinct = (keys: string[]) => new Set(keys).size === keys.length

function checkRounds({ scenes, world, places: { places }, habits }: Documents) {
  const records = new Map(scenes.map(r => [r.scene.id, r]))
  check(records.size === scenes.length && Object.keys(places).length === records.size)
  for (const { scene, similarId, approvedBy, habitId, entryAt, roundEndsAt, spot, spotLevel } of scenes) {
    const pair = records.get(similarId)
    const habit = habits.habits.find(h => h.id === habitId)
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
        check(same(path[0]!, start) && same(path.at(-1)!, place.at) && path.every(p => inWorld(p, world)))
      }
    }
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
    check(h.byEye.confirmed <= h.byEye.watched && h.byEye.watched <= h.boxes.length)
    check(h.spot.every(p => inWorld(p, world)) && h.cells.every(c => inWorld(c, world) && c.count <= h.early.rounds))
    const numbered = h.boxes.filter(b => b.roundNumber !== null)
    check(distinct(numbered.map(b => b.match + '/' + b.roundNumber)))
    check(h.boxes.every(b => b.agent === h.agent && b.opponent !== h.team &&
      (!b.comp.length || b.comp.includes(b.agent)) && (!b.stood || inWorld(b.stood, world))))
    for (const key of WINDOWS) check(h.timing[key] === h.boxes.filter(b => b.hit && b.part === 'early' && b.window === key).length)
  }
  for (const a of answers) {
    check(known.has(JSON.stringify([a.agent, a.ability])))
    const habit = index.get(a.habitId)
    check(habit && inWorld(a.from, worlds[habit.map]!) && a.teams <= a.count.hits)
  }
  for (const note of oldNotes) check(index.has(note.habitId) && teams.has(note.keptBy))
  const keys = weapons.map(w => [w.team, w.map, w.side, w.weapon.toLowerCase()].join('/'))
  check(distinct(keys) && keys.length === Object.keys(mainPlayer).length)
  weapons.forEach((w, i) => {
    const main = mainPlayer[keys[i]!]
    check(distinct(w.agents.map(a => a.agent)))
    const held = w.held.hits
    const map = worlds[w.map]
    check(map && w.cells.every(c => inWorld(c, map) && c.count <= held))
    check(main && main.mainPlayerRounds + main.someoneElseRounds === held)
    check((main.missingMovement ?? 0) + w.moved <= held)
    check(w.forward + w.back <= w.moved && w.moved <= held && w.early <= held && w.late <= held)
  })
}

export function seasonOf(input: unknown): Season {
  checkFields(input)
  const { world, habits, scenes, places, maps } = input
  const floors = [world, ...maps.maps]
  check(distinct(floors.map(w => w.name)))
  for (const w of floors) {
    const inside = (p: Point) => inWorld(p, w)
    check(w.walls.every(wall => wall.every(inside)) && w.places.every(p => inside(p.at)) && distinct(w.places.map(p => p.name)))
    if (w.starts) check(inside(w.starts.attack) && inside(w.starts.defence))
  }
  check(places.madeUp === world.madeUp && habits.madeUp === world.madeUp && scenes.every(s => s.scene.madeUp === world.madeUp))
  const content: Content = { madeUp: world.madeUp, world, habits: habits.habits, scenes, places: places.places, recorded: [] }
  const data = join({ ...input, pond: content })
  checkHabits(data)
  checkRounds(input)
  if (habits.opening) return { content, data, opening: readOpening(habits.opening, habits.habits, world) }
  return { content, data }
}
