import { readArrows } from '@duck/reader'
import { ourTurret } from '../us.ts'
import { apply, newRoom, viewFor } from '../local/room.ts'
import { cardText } from '../reveal/say.ts'
import { plansOf } from '../reveal/plans.ts'
import { practice } from '../local/courtyard.ts'
import { expect, it } from 'vitest'
import type { Place, SceneRecord } from '@duck/contracts'
import { readFileSync } from 'node:fs'
import { hitsWall, inWorld, insideWall, route } from '../map/route.ts'
import { shipped } from './testing.ts'
import { ourHabits } from './own.ts'

it('two close attacking starts, with a known defender and every walk on the Courtyard floor', () => {
  const data = shipped()
  const h = ourHabits(data)[0]!
  const world = data.worlds[h.map]!
  const records: SceneRecord[] = JSON.parse(readFileSync('content/made-up/season/scenes.json', 'utf8'))
  const walks: Record<string, Place[]> = JSON.parse(readFileSync('content/made-up/season/places.json', 'utf8'))
  expect(records).toHaveLength(2)
  for (const [i, r] of records.entries()) {
    const other = records[1 - i]!.scene
    expect(r).toMatchObject({ schema: 1, habitId: h.id, spot: h.spot, spotLevel: 0, similarId: other.id, approvedBy: 'us',
      scene: { madeUp: true, map: h.map, side: 'attack', freezeSecond: other.freezeSecond, floor: 'hand' } })
    expect(r.pickedBecause).toContain('AI agent')
    expect(r.entryAt).toBeGreaterThan(0)
    expect(r.roundEndsAt).toBeGreaterThan(r.entryAt)
    expect(r.scene.id).not.toBe(other.id)
    expect(r.scene.players.map(p => p.seat)).toEqual([1, 2, 3, 4, 5, null])
    const places = walks[r.scene.id]!
    expect(places.some(p => p.name === 'Our turret')).toBe(true)
    expect(places.map(({ name, at, level }) => ({ name, at, level }))).toEqual([...world.places, { name: 'Our turret', at: { x: 30, y: 25 }, level: 0 }])
    for (const [j, p] of r.scene.players.entries()) {
      expect(p.ours).toBe(!!p.seat)
      expect(p.ageSeconds).toBeLessThanOrEqual(2)
      expect(world.walls.some(w => insideWall(p, w))).toBe(false)
      const q = other.players[j]!
      expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeGreaterThan(0)
      expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeLessThanOrEqual(5)
      if (p.seat) for (const place of places) {
        const path = place.routeFrom[p.seat]
        expect(path[0]).toEqual({ x: p.x, y: p.y })
        expect(path.at(-1)).toEqual(place.at)
        expect(path).toEqual(route({ x: p.x, y: p.y }, place.at, world))
        path.forEach((at, k) => {
          expect(inWorld(at, world)).toBe(true)
          if (k) expect(hitsWall(path[k - 1]!, at, world.walls)).toBe(false)
        })
      }
    }
  }
})

it('two attackers arriving at our turret are named together, without assigning either the job', () => {
  const content = practice(ourTurret)
  const record = content.scenes[0]!
  const turret = content.places[record.scene.id]!.find(p => p.name === 'Our turret')!
  const answers = ([1, 2] as const).map(seat => ({
    seat, roundId: 'first', path: turret.routeFrom[seat], leaveAt: 0, stamp: null, endLevel: 0,
  }))
  const reading = readArrows(answers, record.spot, [], record.entryAt, { spotLevel: 0 })
  expect(reading.seats).toEqual([1, 2])
  expect(plansOf({ answers, reading }, content.world)).toMatchObject([{ place: 'Our turret', seats: [1, 2] }])
})

it('the defenders keep one change even when no attacker came, including on each seat and in chat', () => {
  const room = newRoom(practice(ourTurret), { revealAfter: 0 })
  const roundId = room.now.id
  const sealed = apply(room, 'coach', { type: 'seal', roundId, wording: 'Clear the turret.', goals: [{ grade: 'best', who: 'one', how: 'clear-with-ability' }] }, { now: 0 })
  if (!('room' in sealed)) throw Error('seal')
  const result = apply(sealed.room, 'coach', { type: 'reveal', roundId }, { now: 1 })
  if (!('room' in result)) throw Error('reveal')
  const shown = result.room.shown[0]!
  expect(shown.answers).toEqual([])
  const finish = (withWhat: string) => apply(result.room, 'coach', { type: 'finish', roundId, who: '', when: '', withWhat, skipIf: '', leftOpen: false }, { now: 2 })
  expect(finish(' ')).toHaveProperty('refused')
  const line = 'Move our turret.'
  const done = finish(line)
  if (!('room' in done)) throw Error('finish')
  expect(viewFor(2, done.room)).toMatchObject({ line, mine: line })
  const chat = cardText(line, done.room.card!, shown, true)
  expect(chat).toContain('Attackers against our turret.')
  expect(chat).toContain('Nobody answered')
  expect(chat).not.toMatch(/All five are you|Answered by you|Answers from seats/)
  expect(chat).toContain(line)
  expect(chat).not.toMatch(/checks it|job/)
})
