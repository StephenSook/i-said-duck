import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- inspect the waiting screens
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { madeUp } from '../content.ts'
import { keep } from '../local/keep.ts'
import { setVisit, storeCoach, updateTicket } from '../local/liveTicket.ts'
import { openTicket } from '../local/ticket.ts'
import { InLiveRoom } from '../local/inLiveRoom.ts'
import Practice from '../table/Practice.tsx'
import { packRoom } from '../local/pack.ts'
import { connect, ELSEWHERE, LATE_REASON, OTHER_LOCK, useLink, type Heard } from '../local/link.ts'
import { SEATS, apply, newRoom, recordOf, viewFor } from '../local/room.ts'
import { seasonId } from '../source/index.ts'
import { Play, PlayScreen } from '../routes/Play.tsx'
import { Picture } from '../reveal/Picture.tsx'
import { CardDetails } from '../reveal/CardView.tsx'
import { Coach, CoachScreen } from '../routes/Coach.tsx'
import { BigScreen, Screen } from '../routes/Screen.tsx'
import { GOALS } from './words.ts'
import { lineWords, Outside } from './Join.tsx'

vi.mock('./Shell.tsx', () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('./motion.ts', () => ({ useStill: () => true, useClock: () => [3] }))
vi.mock('../local/link.ts', async original => ({ ...await original<typeof import('../local/link.ts')>(), useLink: vi.fn() }))
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

function liveTicket(roomId: string) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k), setItem: (k: string, v: string) => data.set(k, v) })
  setVisit({ address: null })
  const ticket = { madeUp: true, roomId, coachToken: 'c'.repeat(22), screenCode: 's'.repeat(22),
    seatCodes: [1, 2, 3, 4, 5].map(n => String(n).repeat(22)) }
  storeCoach(ticket)
  return ticket
}

it('the saved cards link opens the list even when a coach has a room to return to', () => {
  liveTicket('r'.repeat(22))
  const card = { id: 'one', habit: 'swans-pondside-alarm', madeUp: true, title: '', count: '', line: 'Watch the gate.', saved: '2031-04-02' }
  localStorage.setItem('duck-coach-cards', JSON.stringify([card]))
  vi.mocked(useLink).mockReturnValue({
    mismatch: null, at: 'joining', role: null, view: null, fault: null, waiting: false, held: false, saved: true, send: vi.fn(),
  })
  const coach = (path: string) => renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><Coach /></MemoryRouter>)
  const html = coach('/coach#saved-cards')
  expect(html).toMatch(/<details id="saved-cards"[^>]* open=""/)
  expect(html).toContain(card.line)
  const plain = coach('/coach')
  expect(plain).toContain('Open a new room')
  expect(plain).not.toContain(card.line)
})

it('reserves a room while joining and offers a way back after a closed room', () => {
  const outside = (at: 'joining' | 'no-room') => renderToStaticMarkup(<MemoryRouter>
    <Outside live started at={at} fault={null} onJoin={vi.fn()} />
  </MemoryRouter>)
  expect(outside('joining')).toContain('aria-busy="true"')
  expect(outside('no-room')).toContain('This room has closed.')
  expect(outside('no-room')).toContain('Take my seat')
  expect(lineWords({ at: 'no-room', saved: true, held: true }, true))
    .toBe('This room has closed. Your last step was not sent.')
})

it('keeps the last view on all three routes when a live room closes', () => {
  vi.stubGlobal('location', { origin: 'https://example.test' })
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } })
  const roomId = 'r'.repeat(22)
  liveTicket(roomId)
  const room = newRoom(madeUp, { id: roomId, revealAfter: 0 })
  const roundId = room.now.id
  const wording = 'Watch the corner.'
  const time = { now: Date.now() }
  const sealed = apply(room, 'coach', { type: 'seal', roundId, wording, goals: [GOALS[0]!.goal] }, time)
  if ('refused' in sealed) throw Error(sealed.refused.why)
  const { x, y, level } = recordOf(room).scene.players.find(p => p.seat === 1)!
  const draft = { path: [{ x, y }], hold: true as const, leaveAt: 0, stamp: null, endLevel: level }
  const locked = apply(sealed.room, 1, { type: 'lock', roundId, draft }, time)
  if ('refused' in locked) throw Error(locked.refused.why)
  const said = apply(locked.room, 1, { type: 'reason', roundId, reason: { word: 'watch', basis: 'chose-it' } }, time)
  if ('refused' in said) throw Error(said.refused.why)
  const skipped = apply(said.room, 1, { type: 'skip-guess', roundId }, time)
  if ('refused' in skipped) throw Error(skipped.refused.why)
  const shown = apply(skipped.room, 'coach', { type: 'reveal', roundId }, time)
  if ('refused' in shown) throw Error(shown.refused.why)
  const next = apply(shown.room, 'coach', { type: 'next', roundId }, time)
  if ('refused' in next) throw Error(next.refused.why)
  const again = apply(next.room, 'coach', { type: 'seal', roundId: next.room.now.id, wording: 'Wait here.', goals: [GOALS[0]!.goal] }, time)
  if ('refused' in again) throw Error(again.refused.why)
  const result = apply(again.room, 'coach', { type: 'reveal', roundId: next.room.now.id }, time)
  if ('refused' in result) throw Error(result.refused.why)
  const props = { slot: roomId, ended: true, ticket: null, busy: true, fault: null, send: vi.fn(), onNew: vi.fn() }
  for (const initialSide of ['last', 'compare'] as const) {
    const html = renderToStaticMarkup(<MemoryRouter>
      <CoachScreen {...props} view={viewFor('coach', result.room)} initialSide={initialSide} />
    </MemoryRouter>)
    expect.soft(html.match(/Make the card|Finish with these words|Write the last line|Change the words again/g)).toBeNull()
    expect.soft(html.includes(initialSide === 'compare' ? 'First words' : 'Play it back')).toBe(true)
  }
  const waiting = renderToStaticMarkup(<MemoryRouter>
    <CoachScreen {...props} view={viewFor('coach', locked.room)} />
    <BigScreen {...props} view={viewFor('screen', locked.room)} />
    <PlayScreen {...props} view={viewFor(1, sealed.room)} seat={1} />
  </MemoryRouter>)
  expect.soft(waiting.match(/Getting the five answers|Show it with|Lock my arrow|Stay here/g)).toBeNull()
  expect.soft(waiting.split(wording)).toHaveLength(4)
  for (const [role, path, Page] of [[1, '/play', Play], ['screen', '/screen', Screen], ['coach', '/coach', Coach]] as const) {
    let wire!: Heard
    const link = connect({ roomId, token: 'example', remember: false, dial: (_, events) => {
      wire = events
      return { send: vi.fn(), close: vi.fn() }
    } })
    const render = () => {
      vi.mocked(useLink).mockReturnValue({ ...link.get(), send: link.send })
      return renderToStaticMarkup(<MemoryRouter initialEntries={[path + '?room=' + roomId]}><Page /></MemoryRouter>)
    }
    wire.open()
    wire.message({ type: 'welcome', role, token: 'example' })
    wire.message({ type: 'view', view: viewFor(role, role === 1 ? skipped.room : shown.room) })
    const open = render()
    expect(open.replace(/<[^>]+>/g, '')).toContain(wording)
    if (role === 'coach') {
      expect(open.includes('Finish with these words')).toBe(true)
      expect(open.includes('New code')).toBe(true)
    }
    expect(open).toContain('data-arrow="1"')
    wire.lost('no-room')
    const html = render()
    expect(html.match(/This room has closed\./g)).toHaveLength(1)
    expect(html.replace(/<[^>]+>/g, '')).toContain(wording)
    expect(html).toContain('data-arrow="1"')
    if (role === 'coach') {
      expect(html).toContain('Open a new room')
      expect(html.match(/Finish with these words|Write the last line|Change the words|New code/g)).toBeNull()
    } else {
      expect(html).toContain('href="' + path + '"')
      expect(html).toContain('target="_blank"')
      expect.soft(html.match(/Getting the five answers|Waiting for the others/g)).toBeNull()
    }
    link.close()
  }
})

it('shows made-up table answers for either wording and gives a habit priority over the example', () => {
  const table = (query: string) => renderToStaticMarkup(<MemoryRouter initialEntries={['/table?' + query]}><Practice /></MemoryRouter>)
  const first = table('example')
  expect(first.includes('Example. Made-up answers.')).toBe(true)
  expect(first).toContain('Somebody clear the alarm box')
  expect(first).toContain('The spot stays open for 10 s')
  expect(first).toContain('Seat 2 leaves at 0 seconds and reaches Top stairs')
  expect(first).not.toContain('<select')
  expect(table('example=bad&extra=1')).toContain('Somebody clear the alarm box')
  const again = table('example=again')
  expect(again).toContain('Seat 2, clear the alarm box')
  expect(again).toContain('The spot is covered when the first attacker goes in')
  expect(again).toContain('Seat 2 leaves at 0 seconds and reaches The corner')
  const habit = 'habit=' + madeUp.scenes[0]!.habitId
  expect(table('example&' + habit)).toBe(table(habit))
  expect(table('habit=missing&example')).toContain('No 3D round for this habit.')
})

it('restores table choices and flags an unknown destination without filling a seat', () => {
  const slot = 'duck-table-' + madeUp.scenes[0]!.scene.id
  keep(slot, { place1: 'The corner', leave1: '3', place2: 'Stay here', place3: 'Missing', madeUp: true })
  const html = renderToStaticMarkup(<MemoryRouter><Practice /></MemoryRouter>)
  expect(html.includes('selected="">The corner')).toBe(true)
  expect(html.includes('selected="">3 s')).toBe(true)
  expect(html.includes('Seat 2 leave at')).toBe(false)
  expect(html.includes('Some choices could not be read.')).toBe(true)
  expect(html.split('Seat 3 destination')[1]!.split('</select>')[0]).toContain('selected="">Choose')
  keep(slot, null)
})

it('explains a local fallback and restores joined seats only for this room', () => {
  vi.stubGlobal('location', { origin: 'https://example.test' })
  const ticket = openTicket()
  const room = newRoom(madeUp, { id: ticket.roomId, codes: ticket.seatCodes })
  const page = (invite = ticket, live = false) => renderToStaticMarkup(<MemoryRouter>
    <InLiveRoom value={live}><CoachScreen view={viewFor('coach', room)} slot={invite.roomId} ticket={invite} busy={false} fault={null} send={vi.fn()} onNew={vi.fn()} /></InLiveRoom>
  </MemoryRouter>)
  const lobby = page()
  expect.soft(lobby.includes('The live room did not open. This room works only in this browser.')).toBe(true)
  expect.soft(lobby.includes('2 patches, 0.1 to 0.2')).toBe(true)
  room.phase = 'writing'
  room.seats[0]!.joined = true
  keep('duck-room-' + room.id + '-' + seasonId, { room: packRoom(room) })
  const restored = page()
  expect.soft(restored.includes('Seat 1 joined')).toBe(true)
  expect.soft(restored.includes('Code for Seat 1')).toBe(false)
  expect(restored.includes('Code for Seat 2')).toBe(true)
  expect(page(openTicket()).includes('Code for Seat 1')).toBe(true)
  const live = liveTicket('j'.repeat(22))
  updateTicket(live.roomId, [2])
  const choices = viewFor('coach', { ...room, phase: 'lobby' })
  if (choices.phase !== 'lobby') throw Error('Expected a lobby')
  keep('duck-seen-' + live.roomId + '-choices', choices.habits)
  const after = page(live, true)
  expect(after.includes('Change habit')).toBe(false)
  expect(after.includes('Seat 2 joined')).toBe(true)
  expect(after.includes('Code for Seat 1')).toBe(false)
  expect(after.match(/May be taken/g)).toHaveLength(4)
  expect(after.includes('Code for Seat 2')).toBe(false)
  expect(after.includes('The live room did not open')).toBe(false)
})

it('keeps the ability choice still while Stay here waits for the line', () => {
  const room = newRoom(madeUp, { id: 'pad01' })
  const view = viewFor(1, { ...room, phase: 'drawing' })
  const slot = `duck-draft-${room.id}-${room.now.id}-1-${seasonId}`
  keep(slot, { madeUp: true, path: [], strokes: [], hold: true, place: '', leaveAt: 0, ability: '', at: null, level: 0 })
  const pad = (busy: boolean) => renderToStaticMarkup(<PlayScreen view={view} seat={1} slot={room.id} busy={busy} fault={null} send={vi.fn()} />)
  const frozen = /<fieldset disabled=""[^>]*>.*?Use an ability.*?Drone.*?Add point.*?<\/fieldset>/
  expect(pad(false)).toContain('You stay on your dot.')
  expect(frozen.test(pad(false))).toBe(false)
  expect(frozen.test(pad(true))).toBe(true)
  expect(pad(true).match(/<button [^>]*>Lock my arrow/)?.[0]).toContain('aria-disabled="true"')
  keep(slot, null)
})

it('keeps When and Go back still while the card waits for the line', () => {
  const room = newRoom(madeUp, { revealAfter: 0 })
  room.phase = 'drawing'
  room.now.goals = [GOALS[0]!.goal]
  const { x, y, level } = recordOf(room).scene.players.find(p => p.seat === 2)!
  room.now.answers.push({ seat: 2, roundId: room.now.id, hold: true, path: [{ x, y }], leaveAt: 0, stamp: null, endLevel: level })
  const result = apply(room, 'coach', { type: 'reveal', roundId: room.now.id }, { now: room.now.revealFrom })
  if ('refused' in result) throw Error(result.refused.why)
  const view = viewFor('coach', result.room)
  if (view.phase !== 'revealed') throw Error(view.phase)
  view.now.coachReading = [2]
  const card = (busy: boolean) => renderToStaticMarkup(<MemoryRouter>
    <CoachScreen view={view} slot={room.id} initialSide="last" ticket={null} busy={busy} fault={null} send={vi.fn()} onNew={vi.fn()} />
  </MemoryRouter>)
  for (const busy of [false, true]) {
    const html = card(busy)
    const when = html.match(/When\?<\/b><input [^>]+>/)?.[0]
    expect(when).toBeDefined()
    expect.soft(when!.includes('readOnly')).toBe(busy)
    expect.soft(/<button [^>]*disabled=""[^>]*>Go back/.test(html)).toBe(busy)
    expect.soft(/<button [^>]*aria-disabled="true"[^>]*>Make the card/.test(html)).toBe(busy)
  }
})

it('locks both the sentence and the goals during a send', () => {
  const room = newRoom(madeUp)
  const html = renderToStaticMarkup(<MemoryRouter>
    <CoachScreen view={viewFor('coach', room)} slot={room.id} ticket={null} busy fault={null} send={vi.fn()} onNew={vi.fn()} />
  </MemoryRouter>)
  expect(/<textarea[^>]*disabled/.test(html)).toBe(true)
  expect(/<fieldset[^>]*disabled/.test(html)).toBe(true)
})

it('an empty lobby has one working way to open a playable practice', () => {
  const room = newRoom({ ...madeUp, habits: [] }, { codes: [] })
  const html = renderToStaticMarkup(<MemoryRouter>
    <CoachScreen view={viewFor('coach', room)} slot={room.id} ticket={null} busy={false} fault={null} send={vi.fn()} onNew={vi.fn()} />
  </MemoryRouter>)
  expect(html).toContain('No habit has a round ready')
  expect(html).toContain('href="/together"')
  expect(html).not.toContain('disabled')
})

it('keeps the words and hides answers and counts from the shared screen while waiting', () => {
  const room = newRoom(madeUp)
  const wording = 'Watch the corner.'
  const next = apply(room, 'coach', { type: 'seal', roundId: room.now.id, wording, goals: [GOALS[0]!.goal] }, { now: Date.now() })
  if ('refused' in next) throw Error(next.refused.why)
  let drawing = next.room
  const demo = renderToStaticMarkup(<BigScreen demo view={viewFor('screen', drawing)} slot={room.id} />)
  expect(demo).toContain('Waiting for your arrows')
  expect(demo).not.toContain('five answers')
  const roundId = room.now.id
  const scene = madeUp.scenes.find(s => s.scene.id === room.now.sceneId)!.scene
  for (const seat of SEATS) {
    const { x, y, level } = scene.players.find(p => p.seat === seat)!
    const draft = { path: [{ x, y }], leaveAt: 0, stamp: null, endLevel: level, hold: true as const }
    const locked = apply(drawing, seat, { type: 'lock', roundId, draft }, { now: Date.now() })
    if ('refused' in locked) throw Error(locked.refused.why)
    drawing = locked.room
    const html = renderToStaticMarkup(<BigScreen view={viewFor('screen', drawing)} slot={room.id} />)
    expect(html).toContain(wording)
    expect(html).not.toMatch(/data-arrow|of 5 locked/)
    expect(html).toContain('Getting the five answers')
  }
  const own = viewFor(1, drawing)
  if (own.phase !== 'drawing' || !own.mine) throw Error('Expected a locked arrow')
  const guessing = renderToStaticMarkup(<PlayScreen view={{ phase: 'guessing', round: own.round, aboutSeat: 2, myGuess: null }}
    seat={1} slot={room.id} send={vi.fn()} fault={ELSEWHERE} busy={false} />)
  expect(guessing.split(ELSEWHERE)).toHaveLength(2)
  expect(guessing.match(/role="alert"/g)).toHaveLength(1)
  for (const fault of [OTHER_LOCK, null]) {
    const html = renderToStaticMarkup(<PlayScreen view={{ ...own, myReason: { word: 'stay', basis: 'chose-it' } }} seat={1} slot={room.id} send={vi.fn()} fault={fault} busy={false} />)
    expect(html.includes(OTHER_LOCK)).toBe(!!fault)
  }
  const result = apply(drawing, 'coach', { type: 'reveal', roundId }, { now: Date.now() })
  if ('refused' in result) throw Error(result.refused.why)
  const view = viewFor(1, result.room)
  if (view.phase !== 'revealed') throw Error(view.phase)
  const shown = view.now
  const late = renderToStaticMarkup(<PlayScreen view={view} seat={1} slot={room.id} send={vi.fn()} fault={LATE_REASON} busy={false} />)
  expect(late.split(LATE_REASON)).toHaveLength(2)
  expect(late.match(/role="alert"/g)).toHaveLength(1)
  const card = { ...shown.habit, who: '', withWhat: '', when: '', skipIf: '', leftOpen: true }
  const details = (id: string) => renderToStaticMarkup(<CardDetails world={madeUp.world} shown={{ ...shown, habit: { ...shown.habit, id } }} card={card} />)
  expect(details(shown.habit.id).includes('See this habit on the map')).toBe(true)
  expect(details('drill-puffins').includes('Browse other habits')).toBe(true)
  const phone = renderToStaticMarkup(<PlayScreen view={view} seat={1} slot={room.id} send={vi.fn()} fault={null} busy={false} />)
  expect(phone).toContain('Look at the big screen if you have one.')
  expect(phone).toContain('Show it on this phone')
  for (const drawn of [0.1, 0.5, 1]) {
    const html = renderToStaticMarkup(<Picture world={madeUp.world} shown={view.now} drawn={drawn} />)
    expect(html.match(/data-arrow=/g)).toHaveLength(SEATS.length)
  }
})
