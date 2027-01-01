import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- inspect the live lobby
import { parseServerMsg } from '@duck/contracts/parse'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useEffect } from 'react'
import maps from '../../../content/made-up/maps.json'
import { sample } from '../content.ts'
import { placesFor } from '../ground.ts'
import { soloFiles } from '../habits/testing.ts'
import { hitsWall } from '../map/route.ts'
import { CoachScreen } from '../routes/Coach.tsx'
import { PlayScreen } from '../routes/Play.tsx'
import { Results } from '../routes/Saved.tsx'
import { BigScreen } from '../routes/Screen.tsx'
import { seasonOf, type Season } from '../source/season.ts'
import { RoomRound } from '../ui/Join.tsx'
import { InLiveRoom, roomFloor } from './inLiveRoom.ts'
import { recentCoach, setVisit, storeCoach } from './liveTicket.ts'
import { dialLive } from './liveRoom.ts'
import { keep } from './keep.ts'
import { connect, writingKey, type Heard } from './link.ts'
import { dialRoom } from '../net/dial.ts'
import { apply, newRoom, viewFor } from './room.ts'
import { earlyOnly, writingView } from './setup.ts'
import { sealCode, sealHash } from './seal.ts'
import { GOALS } from '../ui/words.ts'

vi.mock('react', async original => {
  const react = await original<typeof import('react')>()
  return { ...react, useEffect: vi.fn(react.useEffect) }
})
vi.mock('../net/dial.ts', () => ({ dialRoom: vi.fn(() => ({ send: vi.fn(), close: vi.fn() })) }))
const page = vi.hoisted(() => ({ selected: undefined as Season | undefined, seasonId: 'test' }))
vi.mock('../source/index.ts', () => page)
vi.mock('../ui/motion.ts', () => ({ useStill: () => true, useClock: () => [3] }))
beforeEach(() => { vi.useFakeTimers({ now: Date.UTC(2027, 0, 1), toFake: ['Date'] }) })
afterEach(() => { vi.useRealTimers() })
const pond = sample.scenes[0]!.scene
const roof = soloFiles(true).scenes.find(r => r.scene.map === 'rooftops')!.scene
const season = seasonOf(soloFiles(false))

it('shows the same code on both live screens while drawing, and the answers only to the coach', async () => {
  const room = newRoom(sample)
  const { id } = room.now
  const wording = 'Wait here.'
  const goals = [GOALS[0]!.goal]
  const salt = 'ab'.repeat(16)
  const hash = await sealHash(room.id, id, wording, goals, salt)
  const step = apply(room, 'coach', { type: 'seal', roundId: id, wording, goals }, { now: 1, salt, hash })
  if ('refused' in step) throw Error(step.refused.why)
  const props = { slot: room.id, send: vi.fn(), busy: false, fault: null }
  for (const role of ['coach', 1] as const) {
    const view = viewFor(role, step.room)
    const html = renderToStaticMarkup(<MemoryRouter><RoomRound live view={view}>
      {role === 'coach' ? <CoachScreen {...props} view={view} ticket={null} onNew={vi.fn()} />
        : <PlayScreen {...props} view={view} seat={role} />}
    </RoomRound></MemoryRouter>)
    expect(html).toContain('Code ' + sealCode(hash))
    expect(html.includes(GOALS[0]!.say)).toBe(role === 'coach')
    expect(html).not.toContain(salt)
  }
})

const matches = seasonOf(JSON.parse(JSON.stringify(soloFiles(true)).replaceAll('"madeUp":true', '"madeUp":false')))

it('shows the match floor and label only after the room supplies a scene', () => {
  const room = newRoom(matches.examples.find(c => c.world.name === roof.map)!)
  const props = { slot: 'test', send: vi.fn(), busy: false, fault: null }
  const phone = (view: ReturnType<typeof viewFor>) => renderToStaticMarkup(<MemoryRouter>
    <RoomRound live view={view}><PlayScreen {...props} view={view} seat={1} /></RoomRound>
  </MemoryRouter>)
  const drawing = viewFor(1, { ...room, phase: 'drawing' })
  if (drawing.phase !== 'drawing') throw Error('Expected drawing')
  expect(phone({ ...drawing, round: { ...drawing.round, scene: roof } })).toContain('quiet-wait')
  page.selected = matches
  try {
    expect(phone(viewFor(1, { ...room, phase: 'lobby' }))).not.toContain('Counted in')
    const writing = viewFor('coach', room)
    const html = [
      phone(drawing),
      renderToStaticMarkup(<MemoryRouter><RoomRound live view={writing}>
        <CoachScreen {...props} view={writing} ticket={null} onNew={vi.fn()} />
      </RoomRound></MemoryRouter>),
      renderToStaticMarkup(<RoomRound live view={drawing}><BigScreen slot="test" view={drawing} /></RoomRound>),
    ]
    for (const screen of html) {
      expect(screen).toContain('Roof hatch')
      expect(screen).toContain('Counted in matches')
      expect(screen).not.toContain('Counted in made-up rounds')
    }
    vi.setSystemTime(Date.UTC(2027, 2, 1))
    for (const view of [drawing, writing]) {
      const closed = renderToStaticMarkup(<RoomRound live view={view}>Old map</RoomRound>)
      expect(closed).toContain('These match rounds are over.')
      expect(closed).not.toContain('Old map')
    }
    expect(phone(viewFor(1, { ...newRoom(sample), phase: 'drawing' }))).toContain('Counted in made-up rounds')
  } finally {
    page.selected = undefined
  }
})

it('uses the saved floor for the visitor and refuses the same name with a different flag', () => {
  const content = matches.examples.find(c => c.world.name === roof.map)!
  const room = newRoom(content, { revealAfter: 0 })
  const reveal = apply({ ...room, phase: 'drawing' }, 'coach', { type: 'reveal', roundId: room.now.id }, { now: 1 })
  if ('refused' in reveal) throw Error(reveal.refused.why)
  const shown = reveal.room.shown[0]!
  const { early, later, others } = shown.habit
  const card = { early, later, others, leftOpen: true, who: '', when: '', withWhat: '', skipIf: '' }
  const path = content.places[shown.scene.id]!.find(p => p.name === 'Roof hatch')!.routeFrom[1]
  const mine = { path, endLevel: 0, leaveAt: 0, stamp: null }
  const session = { id: 'test', line: 'Check the door.', rounds: [shown], savedAt: shown.sealedAt, card }
  const render = () => renderToStaticMarkup(<MemoryRouter>
    <Results reply={{ session, mine, visitorToken: 'test' }} fault={null} />
  </MemoryRouter>)
  expect(render()).toContain('This copy of the site cannot draw this round.')
  page.selected = matches
  try {
    const html = render()
    expect(html).toContain('Seat 1 ends at Roof hatch')
    expect(html).toContain('Counted in matches')
    expect(html).not.toContain('Counted in made-up rounds')
    vi.setSystemTime(Date.UTC(2027, 1, 3, 23))
    expect(render()).toContain('These match rounds are over.')
    expect(render()).not.toContain('Roof hatch')
  } finally {
    page.selected = undefined
  }
})

it('prefers the sample, then the page floor even without a solo round, then the late maps', () => {
  expect(roomFloor(pond, season)).toBe(sample.world)
  expect(season.examples).toHaveLength(1)
  expect(roomFloor(roof, season, maps.maps)).toBe(season.data.worlds[roof.map])
  for (const world of maps.maps) {
    const scene = { ...pond, map: world.name }
    expect(roomFloor(scene, matches)).toBe('loading')
    expect(roomFloor(scene, matches, maps.maps)).toBe(world)
    expect(roomFloor(scene, matches, [])).toBeNull()
  }
})

it('checks the flag even when names match and ignores inherited names', () => {
  for (const scene of [pond, roof]) {
    const match = { ...scene, madeUp: false }
    expect(roomFloor(match, matches)).toBe(matches.data.worlds[scene.map])
    expect(roomFloor(match, season, maps.maps)).toBeNull()
  }
  for (const map of ['unknown', 'constructor', '__proto__']) {
    expect(roomFloor({ ...pond, map }, season, maps.maps)).toBeNull()
    expect(roomFloor({ ...pond, map, madeUp: false }, matches)).toBeNull()
  }
})

it('walks from every room start on the chosen floor, even when the id is a property name', () => {
  const scene = { ...roof, id: 'constructor', madeUp: false }
  const world = matches.data.worlds[roof.map]!
  const places = placesFor(scene, world)!
  expect(places.map(p => p.name)).toEqual(world.places.map(p => p.name).sort())
  for (const place of places) for (const player of scene.players) {
    if (!player.seat) continue
    const walk = place.routeFrom[player.seat]
    expect(walk[0]).toEqual({ x: player.x, y: player.y })
    expect(walk.at(-1)).toEqual(place.at)
    expect(walk.some((p, i) => i && hitsWall(walk[i - 1]!, p, world.walls))).toBe(false)
  }
})

it('keeps a place available when a different seat starts there', () => {
  const world = season.data.worlds[roof.map]!
  const place = world.places[0]!
  const scene = { ...roof, players: roof.players.map(p => p.seat === 1 ? { ...p, ...place.at } : p) }
  expect(placesFor(scene, world, 2)?.map(p => p.name)).toContain(place.name)
  expect(placesFor(scene, world, 1)?.map(p => p.name)).not.toContain(place.name)
})

it('lets a packed floor reach the page and clears the round on a permanent close', () => {
  const link = connect({ roomId: 'r'.repeat(22), token: 'test', dial: dialLive, remember: false })
  const wire = vi.mocked(dialRoom).mock.calls[0]![1]
  const view = viewFor('coach', newRoom(sample))
  if (view.phase !== 'writing') throw Error('Expected writing')
  wire.message({ type: 'welcome', role: 'coach', token: 'test' })
  wire.message({ type: 'view', view: { ...view, scene: roof } })
  expect(link.get().view?.phase).toBe('writing')
  wire.lost('left')
  expect(link.get().view?.phase).toBe('writing')
  wire.lost('no-room')
  expect(link.get()).toMatchObject({ at: 'no-room', view: null })
  link.close()
})

it('offers a switch only in an empty live lobby with match maps', () => {
  const habit = { ...earlyOnly(sample.habits[0]!), map: 'orchard' }
  const world = { ...matches.data.worlds[roof.map]!, name: habit.map }
  page.selected = { ...matches, data: { ...matches.data, worlds: { orchard: world } } }
  const lobby = (live: boolean, joined: boolean) => renderToStaticMarkup(<MemoryRouter><InLiveRoom value={live}>
    <CoachScreen view={{ phase: 'lobby', habits: [habit], seats: [{ seat: 1, joined, code: null }] }}
      slot="test" ticket={null} busy={false} fault={null} send={vi.fn()} onNew={vi.fn()} onSwitch={vi.fn()} />
  </InLiveRoom></MemoryRouter>)
  try {
    expect(lobby(true, false)).toContain('Use made-up rounds')
    expect(lobby(true, true)).not.toContain('Use made-up rounds')
    expect(lobby(false, false)).not.toContain('Use made-up rounds')
  } finally {
    page.selected = undefined
  }
})

it('labels a mixed live lobby by habit', () => {
  const habits = ['Pondside', 'orchard', 'courtyard', 'rooftops'].map(map => ({
    ...earlyOnly(sample.habits[0]!), map, id: map,
  }))
  const labels = (list = habits) => renderToStaticMarkup(<MemoryRouter><InLiveRoom value>
    <CoachScreen view={{ phase: 'lobby', habits: list, seats: [] }} slot="test" ticket={null}
      busy={false} fault={null} send={vi.fn()} onNew={vi.fn()} />
  </InLiveRoom></MemoryRouter>).match(/Counted in [^<]+/g)
  const made = 'Counted in made-up rounds'
  // Nobody loaded a floor called orchard, so the page does not say where its counts come from.
  expect(labels()).toEqual([made, made, made])
  expect(labels([habits[1]!])).toBeNull()
  const world = { ...matches.data.worlds[roof.map]!, name: 'orchard' }
  page.selected = { ...matches, data: { ...matches.data, worlds: { orchard: world } } }
  try {
    expect(labels()).toEqual([made, 'Counted in matches', made, made])
    expect(labels([habits[1]!])).toEqual(['Counted in matches'])
    // One name with two floors and two sources says nothing.
    page.selected = matches
    expect(labels([habits[3]!])).toBeNull()
  } finally {
    page.selected = undefined
  }
})

function coachStorage() {
  const entries = [new Map<string, string>(), new Map<string, string>()]
  for (const [i, store] of entries.entries()) vi.stubGlobal(i ? 'localStorage' : 'sessionStorage', {
    setItem: (k: string, v: string) => store.set(k, v), getItem: (k: string) => store.get(k), removeItem: (k: string) => store.delete(k),
  })
  vi.stubGlobal('location', { origin: 'https://example.test' })
  vi.stubGlobal('window', new EventTarget())
  return entries
}

function seatPages() {
  const ticket = { madeUp: true, roomId: 'r'.repeat(22), coachToken: 'c'.repeat(22),
    seatCodes: [1, 2, 3, 4, 5].map(n => String(n).repeat(22)), screenCode: 's'.repeat(22) }
  const room = newRoom(sample, { id: ticket.roomId, codes: ticket.seatCodes })
  room.seats[1]!.joined = true
  const lobby = viewFor('coach', room)
  if (lobby.phase !== 'lobby' || !lobby.habits?.length) throw Error('Expected lobby choices')
  const writing = writingView(room)
  const habits = [...lobby.habits, { ...lobby.habits[0]!, id: 'another' }]
  const stores = coachStorage()
  setVisit({ address: null })
  expect(storeCoach(ticket)).toBe(true)
  let line!: Heard
  const link = connect({ roomId: room.id, token: ticket.coachToken, remember: false, dial: (_, heard) => {
    line = heard
    return { send: vi.fn(), close: vi.fn() }
  } })
  line.message({ type: 'welcome', role: 'coach', token: ticket.coachToken })
  const render = (view: ReturnType<typeof viewFor>, connected = true) => {
    line.message(parseServerMsg({ type: 'view', view }))
    const state = link.get()
    return renderToStaticMarkup(<MemoryRouter><InLiveRoom value>
      <CoachScreen view={view} ticket={state.ticket ?? ticket} slot={room.id} connected={connected} busy={state.waiting} pendingCode={state.pendingCode} fault={null} send={link.send} onNew={vi.fn()} />
    </InLiveRoom></MemoryRouter>)
  }
  return { lobby, writing, habits, room, render, stores, ticket, link, line }
}

it('uses seat numbers while writing and keeps the choices out of the ticket', () => {
  try {
    const { render, lobby, writing, habits, room, stores } = seatPages()
    expect(render(lobby).includes('New code')).toBe(true)
    expect(/<button[^>]*disabled[^>]*>New code/.test(render(lobby, false))).toBe(true)
    const old = render(writing)
    expect(old.includes('May be taken')).toBe(true)
    expect(/New code|Change habit/.test(old)).toBe(false)
    expect(render({ ...writing, habits: [writing.habit], seats: [2] }).includes('Change habit')).toBe(true)
    keep(`duck-words-${room.id}-${room.now.id}-${room.habitId}`, { madeUp: true, text: 'Check the gate.' })
    const html = render({ ...writing, habits, seats: [1, 2, 4] })
    expect(html.includes('Change habit') && html.includes('Check the gate.')).toBe(true)
    expect(html.includes('Seat 2 joined') && html.includes('Code for Seat 3')).toBe(true)
    expect(html.includes('Code for Seat 2') || html.includes('May be taken')).toBe(false)
    expect(recentCoach()?.joined).toEqual([1, 2, 4])
    for (const store of stores) expect([...store.values()].some(value => value.includes(habits[0]!.team))).toBe(false)
    const late = render({ ...writing, seats: [3] })
    expect(late.includes('Seat 3 joined')).toBe(true)
    expect(late.includes('Change habit')).toBe(false)
    expect(recentCoach()?.joined).toEqual([3])
  } finally { vi.unstubAllGlobals() }
})

it('offers a fresh code when a lobby seat has no usable invite on this device', () => {
  try {
    const { render, lobby, ticket } = seatPages()
    const seats = lobby.seats.map(s => s.seat === 2 ? { ...s, joined: false, code: null } : s).reverse()
    const row = render({ ...lobby, seats }).split('<b>Seat 2</b>')[1]!.split('</li>')[0]!
    expect(row.includes('New code')).toBe(true)
    expect(row.includes(ticket.seatCodes[1]!) || /Joined|<svg|href=/.test(row)).toBe(false)
  } finally { vi.unstubAllGlobals() }
})

it('changes the invite on every coach page and retires it as soon as the seat joins', () => {
  try {
    const { render, room, writing, lobby, link, line } = seatPages()
    const seats = lobby.seats.map(s => s.seat === 2 ? { ...s, joined: false, code: null } : s)
    const drawing = { ...room, phase: 'drawing' as const, now: { ...room.now, wording: 'Watch the corner.' } }
    const shown = apply(drawing, 'coach', { type: 'reveal', roundId: room.now.id }, { now: 1 })
    if ('refused' in shown) throw Error('Expected a reveal')
    const views = [{ ...lobby, seats }, { ...writing, seats: [] }, viewFor('coach', drawing), viewFor('coach', shown.room)]
    let previous = ''
    for (const [i, view] of views.entries()) {
      render(view)
      link.send({ type: 'new-code', seat: 2 })
      expect(/<button[^>]*disabled[^>]*>Waiting for code/.test(render(view))).toBe(true)
      const code = 'klmn'[i]!.repeat(22)
      line.message(parseServerMsg({ type: 'new-code', seat: 2, code }))
      expect(JSON.stringify(link.get().view).includes(code)).toBe(false)
      const html = render(view)
      const row = html.split('<b>Seat 2</b>')[1]!.split('</li>')[0]!
      const qr = row.match(/<path d="([^"]+)"/)?.[1]
      // Only these two pages hear who joins. On the others a code may be used by now.
      const sure = view.phase === 'lobby' || view.phase === 'writing'
      expect(row.includes('May be taken')).toBe(!sure)
      expect(sure ? !!qr && qr !== previous : !qr).toBe(true)
      previous = qr ?? ''
      expect(row.split(room.id + '.' + code).length).toBe(sure ? 2 : 1) // only in the link: nobody types it
      expect(recentCoach()?.seatCodes[1] === code).toBe(true)
    }
    render({ ...writing, seats: [2] })
    expect(render({ ...lobby, seats }).includes('Code for Seat 2')).toBe(false)
  } finally { vi.unstubAllGlobals() }
})

it('keeps the last seat list on waiting and reveal without claiming it is current', () => {
  try {
    const { render, room, writing } = seatPages()
    render({ ...writing, seats: [3] })
    const drawing = { ...room, phase: 'drawing' as const, now: { ...room.now, wording: 'Watch the corner.' } }
    const shown = apply(drawing, 'coach', { type: 'reveal', roundId: room.now.id }, { now: 1 })
    if ('refused' in shown) throw Error('Expected a reveal')
    for (const state of [drawing, shown.room]) {
      const html = render(viewFor('coach', state))
      expect(html.includes('Seat codes') && html.includes('New code')).toBe(true)
      expect(html.includes('Joined before') && html.includes('May be taken')).toBe(true)
      expect(html.includes('>Joined<') || html.includes('Code for Seat 3')).toBe(false)
    }
  } finally { vi.unstubAllGlobals() }
})

it('keeps match lobby choices out of every browser entry', () => {
  const ticket = { madeUp: true, roomId: 'r'.repeat(22), coachToken: 'c'.repeat(22),
    seatCodes: [1, 2, 3, 4, 5].map(n => String(n).repeat(22)), screenCode: 's'.repeat(22) }
  const room = newRoom(matches.examples[0]!, { id: ticket.roomId, codes: ticket.seatCodes })
  const view = viewFor('coach', room)
  if (view.phase !== 'lobby' || !view.habits?.length) throw Error('Expected lobby choices')
  const entries = coachStorage()
  page.selected = matches
  try {
    setVisit({ address: '/solo/test/', judge: true })
    expect(storeCoach(ticket)).toBe(true)
    // Static rendering skips effects. Run the lobby's writes before reading both stores.
    vi.mocked(useEffect).mockClear()
    const html = renderToStaticMarkup(<MemoryRouter><RoomRound live view={view}>
      <CoachScreen view={view} ticket={ticket} slot={room.id} busy={false} fault={null} send={vi.fn()} onNew={vi.fn()} />
    </RoomRound></MemoryRouter>)
    expect(html).toContain(view.habits[0]!.team)
    expect(vi.mocked(useEffect).mock.calls.length).toBeGreaterThan(0)
    for (const [effect] of vi.mocked(useEffect).mock.calls) effect()?.()
    expect(entries[1]!.has('duck-live-coach')).toBe(true)
    for (const store of entries) for (const entry of store) {
      const text = JSON.stringify(entry)
      expect(text.includes(view.habits[0]!.team)).toBe(false)
      expect(text).not.toMatch(/hits|rounds|count|team|stood|spot|cells|boxes|\d{4}-\d{2}-\d{2}/)
    }
  } finally {
    page.selected = undefined
    vi.unstubAllGlobals()
  }
})

it('distinguishes a changed habit, scene or round under the same open form', () => {
  const view = viewFor('coach', newRoom(sample))
  if (view.phase !== 'writing') throw Error('Expected writing')
  const key = writingKey(view)
  expect(writingKey(structuredClone(view))).toBe(key)
  expect(writingKey({ ...view, habit: { ...view.habit, id: 'another' } })).not.toBe(key)
  expect(writingKey({ ...view, scene: { ...view.scene, id: 'another' } })).not.toBe(key)
  expect(writingKey({ ...view, roundId: 'round-2' })).not.toBe(key)
})

it('restores a rewrite and its goals only on the next round, even after the same words', () => {
  const room = newRoom(sample, { revealAfter: 0 })
  const reveal = apply({ ...room, phase: 'drawing' }, 'coach', { type: 'reveal', roundId: room.now.id }, { now: 1 })
  if ('refused' in reveal) throw Error(reveal.refused.why)
  const view = viewFor('coach', { ...reveal.room, phase: 'writing' })
  if (view.phase !== 'writing' || !view.before) throw Error('Expected a baseline')
  const slot = 'w'.repeat(22)
  const draft = 'duck-words-' + slot
  keep(draft + '-rewrite', { madeUp: true, from: 'round-2', before: view.before.id })
  keep(draft + '-after-round-2', 'Wait by the gate.')
  keep(draft + '-after-round-2-goals', [1])
  const render = (roundId: string) => renderToStaticMarkup(<MemoryRouter><InLiveRoom value>
    <CoachScreen view={{ ...view, roundId }} ticket={null} slot={slot} busy={false} fault={null} send={vi.fn()} onNew={vi.fn()} />
  </InLiveRoom></MemoryRouter>)
  const recovered = render('round-3')
  expect(recovered.includes('Wait by the gate.')).toBe(true)
  expect(recovered.match(/<input type="checkbox"[^>]*>/g)?.map(tag => tag.includes('checked')).slice(0, 2)).toEqual([false, true])
  expect(render('round-4').includes('Wait by the gate.')).toBe(false)
  keep(draft + '-rewrite', { madeUp: true, from: 'round-2', before: 'different' })
  expect(render('round-3').includes('Wait by the gate.')).toBe(false)
})
