// The page, solo and the room server must say the same about walls. Only here, because no other folder may load both the page and the server.
// Every arrow is random and made up, and drawn with the page's own code: the finger, a tap, the list of places and the coordinate editor.
import { readFileSync } from 'node:fs'
import type { Draft, Point, SceneRecord } from '@duck/contracts'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { parseClientMsg } from '@duck/contracts/parse'
import { expect, it } from 'vitest'
import { MADE_UP } from '../server/src/rounds.ts'
import { apply as serverApply, newRoom as serverRoom, type RoomState } from '../server/src/rules.ts'
import { sample } from '../web/src/content.ts'
import { apply as soloApply, newRoom as soloRoom, type Room } from '../web/src/local/room.ts'
import { follow } from '../web/src/map/follow.ts'
import { hitsWall, inWorld, insideWall, route, type World } from '../web/src/map/route.ts'

const read = (name: string) => JSON.parse(readFileSync(`content/made-up/${name}.json`, 'utf8')) as unknown
const known = [read('world') as World, ...(read('maps') as { maps: World[] }).maps]
/** The same walls, smaller and turned, so that none is straight and no corner is on a whole metre. */
const turned = known.map((world): World => {
  const { w, h } = world.size
  const turn = ({ x, y }: Point) => ({ x: w / 2 + (x - w / 2) * 0.65 - (y - h / 2) * 0.25, y: h / 2 + (x - w / 2) * 0.25 + (y - h / 2) * 0.65 })
  return { ...world, madeUp: false, name: `${world.name} turned`, walls: world.walls.map((wall) => wall.map(turn)) }
})

const record = MADE_UP.scenes[0]!
/** What each side answers to one lock on this map, from this dot. `fine`, or the words of the refusal. */
function verdicts(world: World, dot: Point, draft: Draft) {
  const scene = { ...record.scene, map: world.name, madeUp: world.madeUp, players: record.scene.players.map((p) => p.seat === 1 ? { ...p, ...dot } : p) }
  const here: SceneRecord = { ...record, scene, roundEndsAt: 200 }
  // As it travels: through JSON and the parser.
  const msg = parseClientMsg(JSON.parse(JSON.stringify({ type: 'lock', roundId: 'round-1', draft })))
  const room = soloRoom({ ...sample, world, scenes: [here] }, { id: 'solo' })
  const solo = soloApply({ ...room, phase: 'drawing' } satisfies Room, 1, msg, { now: 0 })
  const open = serverRoom('room', ['a', 'b', 'c', 'd', 'e'])
  const state: RoomState = { ...open, phase: 'drawing', now: { ...open.now, record: here } }
  const server = serverApply(state, 1, msg, { now: 0, salt: () => '', seal: () => '', rounds: MADE_UP, floors: world.madeUp ? [] : [world] })
  const said = (step: object) => 'refused' in step ? Object.values(step.refused as object).join(' | ') : 'fine'
  // Solo and the server have always used other words for a path that is too long.
  return { solo: said(solo).replace('That takes more than the usual top speed.', 'Nobody runs that far in this time.'), server: said(server) }
}
const BEHIND = 'path | That is behind a wall. | Drag from your dot and go around it.'

function dice(seed: number) {
  let s = seed
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const from = <T>(list: T[]) => list[Math.floor(rnd() * list.length)]!
  const around = (p: Point, wide: number) => ({ x: p.x + (rnd() - 0.5) * wide, y: p.y + (rnd() - 0.5) * wide })
  const spots = (world: World) => {
    const any = () => ({ x: rnd() * world.size.w, y: rnd() * world.size.h })
    /** On a wall's face, and one time in five right on its corner. */
    const face = () => {
      const wall = from(world.walls), i = Math.floor(rnd() * wall.length)
      const a = wall[i]!, b = wall[(i + 1) % wall.length]!, t = rnd() < 0.2 ? 0 : rnd()
      return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }
    }
    const until = (make: () => Point) => { for (;;) { const p = make(); if (inWorld(p, world)) return p } }
    return { any, face: () => until(face), near: () => until(() => around(face(), 1.4)) }
  }
  return { rnd, from, around, spots }
}
const strokes = (path: Point[]) => ({ path, strokes: path.map(() => 0) })
const straight = (path: Point[]): Draft => ({ path, leaveAt: 0, stamp: null, endLevel: 0 })

it.each([...known, ...turned].map((world, i) => [world.name, world, i + 1] as const))('neither side stops an arrow the page let somebody draw for a wall: %s', (_, world, seed) => {
  const { from, around, spots } = dice(seed)
  const { any, face, near } = spots(world)
  const wrong: string[] = []
  let drawn = 0, clipped = 0
  for (let n = 0; n < 2000; n++) {
    const dot = from([any, face, near])()
    let path = [dot]
    let floor = world
    for (let part = 0; part < 3; part++) {
      const last = path.at(-1)!
      const how = !part && n % 3 === 0 ? 'list' : from(['drag', 'tap', 'type'])
      if (how === 'list') {
        const own = from(world.places)
        const place = from([own, { ...own, at: any() }, { ...own, at: near() }])
        // A place of our own invention is on an uploaded map, because the maps in the build have only their own places.
        floor = place === own ? world : { ...world, madeUp: false, places: [...world.places, place] }
        const walk = route(dot, place.at, world)
        if (walk.length > 1) path = walk
      } else if (how === 'tap') path = follow(strokes(path), any(), 0, world, 0).path
      else if (how === 'drag') for (let k = 0, finger = last; k < 6; k++) path = follow(strokes(path), finger = around(finger, 9), 0.2, world, k).path
      else {
        const point = from([face(), around(last, 20)]) // the checks of RouteEditor.tsx
        if (inWorld(point, world) && !hitsWall(last, point, world.walls) && Math.hypot(point.x - last.x, point.y - last.y) >= 0.6) path = [...path, point]
      }
    }
    if (path.length < 2 || path.length > constants.maxPoints) continue
    drawn++
    if (path.some((p, i) => i && hitsWall(path[i - 1]!, p, world.walls))) clipped++
    const { solo, server } = verdicts(floor, dot, straight(path))
    if (solo !== server || server === BEHIND) wrong.push(`${JSON.stringify(path)} solo: ${solo}, server: ${server}`)
  }
  expect(drawn).toBeGreaterThan(1500)
  expect(clipped, 'arrows that touch a wall or cut its corner').toBeGreaterThan(20)
  expect(wrong.length + ' wrong, such as ' + wrong[0]).toBe('0 wrong, such as undefined')
}, 60_000)

it.each([...known, ...turned].map((world, i) => [world.name, world, i + 1] as const))('both sides stop the same arrows that nobody could draw: %s', (_, world, seed) => {
  const { rnd, around, spots } = dice(seed + 100)
  const { any, near } = spots(world)
  const wrong: string[] = []
  let through = 0, clear = 0
  for (let n = 0; n < 2000; n++) {
    const dot = n % 2 ? any() : near()
    const path = [dot]
    while (path.length < 2 + n % 3) {
      const next = around(path.at(-1)!, 2 + rnd() * 20)
      if (inWorld(next, world)) path.push(next)
    }
    const { solo, server } = verdicts(world, dot, straight(path))
    if (solo !== server) wrong.push(`${JSON.stringify(path)} solo: ${solo}, server: ${server}`)
    // Measured another way: how many metres of one step are inside walls.
    const deep = Math.max(...path.slice(1).map((b, i) => {
      const a = path[i]!, inside = Array.from({ length: 200 }, (_, k) => (k + 0.5) / 200)
        .filter((t) => world.walls.some((wall) => insideWall({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }, wall)))
      return inside.length / 200 * Math.hypot(b.x - a.x, b.y - a.y)
    }))
    if (deep > 0.05) { through++; if (server === 'fine') wrong.push(`${JSON.stringify(path)} goes ${deep.toFixed(1)} metres through walls`) }
    if (!deep && server !== BEHIND) clear++
  }
  expect(Math.min(through, clear)).toBeGreaterThan(150)
  expect(wrong.length + ' wrong, such as ' + wrong[0]).toBe('0 wrong, such as undefined')
}, 60_000)
