import { readArrows } from '@duck/reader'
import { ourTurret } from '../us.ts'
import { apply, newRoom, viewFor } from '../local/room.ts'
import { cardText } from '../reveal/say.ts'
import { CardView } from '../reveal/CardView.tsx'
import { plansOf } from '../reveal/plans.ts'
import { practice } from '../local/courtyard.ts'
import { expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- React renders the page for this test
import { MemoryRouter } from 'react-router'
import type { PracticeRecord } from '../content.ts'
import type { Draft, Place } from '@duck/contracts'
import { readFileSync } from 'node:fs'
import { hitsWall, inWorld, insideWall, route } from '../map/route.ts'
import { files, habit, shipped } from './testing.ts'
import { join } from './join.ts'
import { ourHabits, ourNow, smallSample } from './own.ts'
import { OwnPage } from './Page.tsx'

it('shows only the attacking practice for the exact habit on the link', () => {
  const raw = files()
  raw.season.habits.push(habit([[2, 3]], [[1, 2]], { team: 'Thimbles', id: 'small' }))
  const data = join(raw)
  data.ready.push('small')
  const page = (query: string) => renderToStaticMarkup(createElement(MemoryRouter,
    { initialEntries: ['/habits?view=us' + query] }, createElement(OwnPage, { data })))
  expect(page('')).toContain('teapots-courtyard-defence-turret')
  expect(page('')).toContain('An AI agent judged these rounds alike enough to compare. No person has checked them.')
  const swans = page('&own=The+Swans')
  expect(swans).toContain('href="/?habit=swans-pondside-alarm"')
  expect(swans).toContain('We rarely do now: 1 of 20 rounds, May 10 to Jun 10, 2030.')
  expect(page('&own=Mugs')).toContain('No practice round')
  expect(page('&own=Acorns')).toContain('No habits for this team yet.')
  expect(page('&own=Missing')).toContain('Choose your team')
  expect(page('&own=The+Geese&habit=geese-pondside-turret&on=later')).toContain('data-ring="4"')
  expect(page('&own=The+Geese&habit=geese-pondside-turret')).not.toContain('Play as the attackers')
  const small = page('&own=Thimbles')
  expect(small).toContain('Too few rounds to say.')
  expect(small).toContain('2 of 3 rounds, Mar 1, 2031')
  expect(small).toContain('1 of 2 rounds, Mar 2, 2031')
  expect(small).not.toMatch(/Play as the attackers|We still do/)
  delete data.ownTeam
  expect(page('&habit=swans-pondside-alarm')).toContain('Choose your team')
})

it('only an explicit team selects habits, even when the season includes Teapots', () => {
  const raw = files()
  delete raw.season.ownTeam
  expect(ourHabits(join(raw)).map(h => h.id)).toEqual([])
  raw.season.ownTeam = 'The Swans'
  const data = join(raw)
  expect(ourHabits(data).map(h => h.id)).toEqual(['swans-pondside-alarm'])
  expect(ourHabits(data, 'Mugs').map(h => h.team)).toEqual(['Mugs'])
  expect(ourHabits(data, 'Missing')).toEqual([])
})

it('keeps small samples only when our team has no larger one', () => {
  const team = 'Thimbles'
  const few = habit([[20, 30]], [[5, 10]], { team, id: 'one-match' })
  const short = habit([[9, 15], [8, 15]], [[5, 9]], { team, id: 'short' })
  const enough = habit([[9, 15], [8, 15]], [[5, 10]], { team, id: 'enough' })
  const data = { ...shipped(), ownTeam: team, habits: [few, short] }
  expect(ourHabits(data)).toHaveLength(2)
  expect(ourHabits(data).every(smallSample)).toBe(true)
  expect(ourHabits({ ...data, habits: [...data.habits, enough] })).toEqual([enough])
})

it('two close pairs of attacking starts, with a known defender and every walk on the Courtyard floor', () => {
  const data = shipped()
  const h = ourHabits(data)[0]!
  const world = data.worlds[h.map]!
  const records: PracticeRecord[] = JSON.parse(readFileSync('content/made-up/season/scenes.json', 'utf8'))
  const walks: Record<string, Place[]> = JSON.parse(readFileSync('content/made-up/season/places.json', 'utf8'))
  expect(records).toHaveLength(4)
  for (const r of records) {
    const other = records.find(p => p.similarId === r.scene.id)!.scene
    expect(r).toMatchObject({ schema: 1, habitId: h.id, spot: h.spot, spotLevel: 0, similarId: other.id, approvedBy: 'agent',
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
  expect(plansOf({ answers, reading, notes: { spot: record.spot } as never }, content.world)).toMatchObject([{ place: 'Our turret', seats: [1, 2] }])
})

it.each([false, true])('the defence change belongs to the coach, with an attacker present: %s', (answered) => {
  const room = newRoom(practice(ourTurret), { revealAfter: 0 })
  const roundId = room.now.id
  const sealed = apply(room, 'coach', { type: 'seal', roundId, wording: 'Clear the turret.', goals: [{ grade: 'best', who: 'one', how: 'clear-with-ability' }] }, { now: 0 })
  if (!('room' in sealed)) throw Error('seal')
  let drawing = sealed.room
  if (answered) {
    const { x, y } = room.content.scenes[0]!.scene.players.find(p => p.seat === 1)!
    const draft: Draft = { path: [{ x, y }], hold: true, leaveAt: 0, endLevel: 0, stamp: null }
    const locked = apply(drawing, 1, { type: 'lock', roundId, draft }, { now: 1 })
    if (!('room' in locked)) throw Error('lock')
    drawing = locked.room
  }
  const result = apply(drawing, 'coach', { type: 'reveal', roundId }, { now: 1 })
  if (!('room' in result)) throw Error('reveal')
  const shown = result.room.shown[0]!
  expect(shown.answers).toHaveLength(answered ? 1 : 0)
  const finish = (withWhat: string) => apply(result.room, 'coach', { type: 'finish', roundId, who: '', when: '', withWhat, skipIf: '', leftOpen: false }, { now: 2 })
  expect(finish(' ')).toHaveProperty('refused')
  const line = 'Move our turret.'
  const done = finish(line)
  if (!('room' in done)) throw Error('finish')
  expect(viewFor(2, done.room)).toMatchObject({ line, mine: line })
  const card = done.room.card!
  const shared = cardText(line, card, shown)
  const tag = answered ? 'Written by the coach' : 'Nobody answered'
  expect(shared).toContain(tag + '\n' + line)
  expect(shared).not.toContain('Answers from seats')
  const page = renderToStaticMarkup(createElement(CardView, { world: room.content.world, roomId: room.id, line, card, shown }))
  expect(page).toContain(`<span class="source-tag">${tag}</span>`)
  const chat = cardText(line, card, shown, true)
  expect(chat).toContain('Attackers against our turret.')
  expect(chat).toContain(answered ? 'Answered by you' : 'Nobody answered')
  expect(chat).not.toMatch(/All five are you|Answers from seats/)
  if (!answered) expect(chat).not.toContain('Answered by you')
  expect(chat).toContain(line)
  expect(chat).not.toMatch(/checks it|job/)
})

it('our own habit says so when our name or our five changed', () => {
  const h = habit([[30, 60]], [[15, 30]], { state: 'alive' })
  expect(ourNow({ ...h, roster: 'same-five' })).toMatch(/^We still do: /)
  expect(ourNow({ ...h, roster: 'changed' })).toMatch(/^It was still there, but our name or our five changed: /)
  expect(ourNow({ ...h, boxes: [], roster: 'changed' })).toMatch(/^Our name or our five changed\. Later matches, /)
  expect(ourNow({ ...h, boxes: [], roster: 'same-five' })).toMatch(/^Later matches, /)
})
