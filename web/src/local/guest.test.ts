import type { World } from '../map/route.ts'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { sample } from '../content.ts'
import { soloFiles } from '../habits/testing.ts'
import { dialRoom } from '../net/dial.ts'
import { names } from '../source/read.ts'
import { roomFloor } from './inLiveRoom.ts'
import { borrowFloors, giveBackFloors } from './borrow.ts'
import { forgetMatching, keep, kept } from './keep.ts'
import { lentTo, lentWorlds, showsMatch } from './lent.ts'
import { connect } from './link.ts'
import { dialLive } from './liveRoom.ts'

vi.mock('../source/index.ts', () => ({ seasonId: 'sample', selected: undefined }))
vi.mock('../net/dial.ts', () => ({ dialRoom: vi.fn(() => ({ send: vi.fn(), close: vi.fn() })) }))

const ROOM = 'r'.repeat(22)
const files = JSON.parse(JSON.stringify(soloFiles(false)).replaceAll('"madeUp":true', '"madeUp":false')) as ReturnType<typeof soloFiles>
const roof = soloFiles(true).scenes.find(r => r.scene.map === 'rooftops')!.scene
const scene = { ...roof, madeUp: false }
const asked: string[] = []
/** The server's part: the floors of this one room, and 404 for everything else. */
function serve(change: (name: string, body: unknown) => unknown = (_, body) => body, wait?: Promise<void>) {
  vi.stubGlobal('location', { origin: 'https://duck.test' })
  vi.stubGlobal('fetch', async (url: string | URL) => {
    const { pathname, search } = new URL(String(url), 'https://duck.test')
    asked.push(pathname + search)
    await wait
    if (pathname === '/solo/now') return Response.json({ address: search === '?room=' + ROOM ? `/solo/room-${ROOM}/` : null })
    const name = pathname.replace(`/solo/room-${ROOM}/`, '').replace('.json', '')
    const body = change(name, name === 'world' ? files.world : name === 'maps' ? { madeUp: files.maps.madeUp, maps: files.maps.maps } : null)
    return body ? Response.json(body, { headers: { 'x-season-version': 'room-' + ROOM } }) : new Response(null, { status: 404 })
  })
}
function sit(roomId = ROOM) {
  vi.mocked(dialRoom).mockClear()
  const link = connect({ roomId, seatCode: 'code', remember: false, dial: dialLive })
  const heard = vi.mocked(dialRoom).mock.calls[0]![1]
  const view = (view: object) => heard.message({ type: 'view', view } as Parameters<typeof heard.message>[0])
  return { link, heard, view }
}
const drawing = (id: string, on: object = scene) => ({ phase: 'drawing', round: { id, scene: on }, mine: null, myReason: null })
const phase = (link: ReturnType<typeof sit>['link']) => { const { view } = link.get(); return view && ('round' in view ? view.round.id : view.phase) }

const end = Date.UTC(2027, 1, 3, 23)
/** The page tries the floors three times in a row before it gives up. */
async function everyTry() {
  await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(1))
  await vi.advanceTimersByTimeAsync(1000)
  await vi.waitFor(() => expect(asked.filter(path => path.startsWith('/solo/now'))).toHaveLength(2))
  await vi.advanceTimersByTimeAsync(4000)
}
beforeEach(() => { vi.useFakeTimers({ now: end - 1000, toFake: ['Date', 'setTimeout', 'clearTimeout'] }); asked.length = 0; forgetMatching(/^duck-/) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it.each([
  ['the server says no', undefined, 'x'.repeat(22)],
  ['a file is missing', (name: string, body: unknown) => name === 'maps' ? null : body, ROOM],
  ['a file has a wrong shape', (name: string, body: unknown) => name === 'world' ? { ...body as World, walls: [[1]] } : body, ROOM],
  ['a file has a field that should not leave the server', (name: string, body: unknown) => name === 'world' ? { ...body as World, habits: [] } : body, ROOM],
])('says that it cannot open the round when %s', async (_, change, roomId) => {
  vi.setSystemTime(end - 60_000)
  serve(change)
  const { link, view } = sit(roomId)
  view(drawing('one'))
  await everyTry()
  await vi.waitFor(() => expect(link.get().mismatch).toBe('sample'))
  expect(link.get().view).toBeNull()
  link.close()
})

it('asks for nothing while every round is made up', () => {
  serve()
  const { link, view } = sit()
  view(drawing('one', sample.scenes[0]!.scene))
  view({ phase: 'lobby', seats: [] })
  expect([phase(link), asked]).toEqual(['lobby', []])
  link.close()
})

it('keeps what the room says in order while the floors load, and drops it when the line does', async () => {
  let go = () => {}
  serve(undefined, new Promise<void>(done => { go = done }))
  const { link, heard, view } = sit()
  view(drawing('old'))
  heard.lost('left')
  heard.open()
  view(drawing('one'))
  view(drawing('two'))
  expect(phase(link)).toBeNull()
  const seen: unknown[] = []
  link.subscribe(() => seen.push(phase(link)))
  go()
  await vi.waitFor(() => expect(phase(link)).toBe('two'))
  expect(seen.filter((id, i) => id && id !== seen[i - 1])).toEqual(['one', 'two'])
  expect(roomFloor(scene)).toMatchObject({ name: 'rooftops', madeUp: false })
  // The floors and nothing else of the season.
  expect(asked.toSorted()).toEqual([`/solo/now?room=${ROOM}`, `/solo/room-${ROOM}/maps.json`, `/solo/room-${ROOM}/world.json`])
  for (const name of Object.values(names)) if (name !== 'world' && name !== 'maps') expect(asked.join()).not.toContain(`/${name}.json`)
  link.close()
})

it('a short gap while the floors load does not cost the round', async () => {
  vi.setSystemTime(end - 60_000)
  let down = true
  serve((_, body) => down ? null : body)
  const { link, view } = sit()
  view(drawing('one'))
  await vi.waitFor(() => expect(asked).toHaveLength(3))
  down = false
  await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(1))
  await vi.advanceTimersByTimeAsync(1000)
  await vi.waitFor(() => expect(phase(link)).toBe('one'))
  expect(link.get().mismatch).toBeNull()
  link.close()
})

it.each([true, false])('asks again at the next view when the floors did not come, after a new connection = %s', async again => {
  vi.setSystemTime(end - 60_000)
  let down = true
  serve((_, body) => down ? null : body)
  const { link, heard, view } = sit()
  heard.open()
  heard.message({ type: 'welcome', role: 3, token: 't' } as Parameters<typeof heard.message>[0])
  view(drawing('one'))
  await everyTry()
  await vi.waitFor(() => expect(link.get().mismatch).toBe('sample'))
  down = false
  if (again) {
    heard.lost('left')
    heard.open()
    heard.message({ type: 'welcome', role: 3, token: 't' } as Parameters<typeof heard.message>[0])
  }
  view(drawing('two'))
  await vi.waitFor(() => expect(phase(link)).toBe('two'))
  expect(link.get()).toMatchObject({ at: 'open', role: 3, mismatch: null })
  link.close()
})

it('gets the floors for the end of a room, whose view names no round, after the page loads again', async () => {
  serve()
  const first = sit()
  first.view(drawing('one'))
  await vi.waitFor(() => expect(phase(first.link)).toBe('one'))
  first.link.close()
  expect([lentTo(), showsMatch()]).toEqual(['', false])
  asked.length = 0
  const { link, view } = sit()
  view({ phase: 'finished', line: 'Look twice.', card: {} })
  expect(phase(link)).toBeNull()
  await vi.waitFor(() => expect(phase(link)).toBe('finished'))
  expect([lentTo(), showsMatch(), roomFloor(scene)]).toMatchObject(['room' + ROOM, true, { madeUp: false }])
  link.close()
})

it('the end of a made-up room needs no floors', () => {
  serve()
  const { link, view } = sit()
  view(drawing('one', sample.scenes[0]!.scene))
  view({ phase: 'finished', line: 'Look twice.', card: {} })
  expect([phase(link), asked]).toEqual(['finished', []])
  link.close()
})

it('uses the floors of this room before those of a newer season on the same page', async () => {
  const moved = { ...files.maps.maps.find(m => m.name === scene.map)!, size: 1 }
  const season = { data: { worlds: { [scene.map]: moved } } } as unknown as Parameters<typeof roomFloor>[1]
  expect(roomFloor(scene, season)).toBe(moved)
  serve()
  const { link, view } = sit()
  view(drawing('one'))
  await vi.waitFor(() => expect(phase(link)).toBe('one'))
  expect(roomFloor(scene, season)).toBe(lentWorlds().find(w => w.name === scene.map))
  link.close()
  expect(roomFloor(scene, season)).toBe(moved)
})

it.each(['timer', 'pageshow', 'visibilitychange', 'focus', 'server'])('drops the offline round, floor and only its drafts on %s', async trigger => {
  serve()
  const page = new EventTarget()
  vi.stubGlobal('window', page)
  vi.stubGlobal('document', page)
  const { link, heard, view } = sit()
  view(drawing('one'))
  await vi.waitFor(() => expect(phase(link)).toBe('one'))
  const pad = 'duck-draft-' + ROOM + '-one-1-sample'
  const other = 'duck-draft-alone-toy-1'
  for (const key of [pad, other, 'duck-loops-paused']) keep(key, true)
  heard.lost('left')
  expect(showsMatch()).toBe(true)
  if (trigger === 'server') heard.lost('no-room')
  else if (trigger === 'timer') vi.advanceTimersByTime(end - Date.now())
  else {
    vi.setSystemTime(end)
    page.dispatchEvent(new Event(trigger))
  }
  expect([phase(link), showsMatch(), kept(pad), kept(other), kept('duck-loops-paused')]).toEqual([null, false, null, true, true])
  // A room that closes before the end is only closed. Its players need a new link, not the news that all of it is over.
  expect([link.get().at, !!link.get().matchEnded]).toEqual(['no-room', trigger !== 'server'])
  vi.setSystemTime(end - 1)
  view(drawing('late'))
  expect(phase(link)).toBeNull()
  link.close()
})

it('rejects an arriving match in March and still opens a made-up room', async () => {
  serve()
  vi.setSystemTime(Date.UTC(2027, 2, 1))
  const first = sit()
  first.view(drawing('one'))
  expect(first.link.get().at).toBe('no-room')
  first.link.close()
  const next = sit('s'.repeat(22))
  next.view(drawing('practice', sample.scenes[0]!.scene))
  expect(phase(next.link)).toBe('practice')
  expect(asked).toEqual([])
  next.link.close()
})

/** Every match answers, each only when its turn is called. */
function inTurn() {
  const waits: (() => void)[] = []
  vi.stubGlobal('location', { origin: 'https://duck.test' })
  vi.stubGlobal('fetch', async (url: string | URL) => {
    const { pathname, searchParams } = new URL(String(url), 'https://duck.test')
    if (pathname === '/solo/now') {
      await new Promise<void>(done => { waits.push(done) })
      return Response.json({ address: `/solo/saved-${searchParams.get('saved')}/` })
    }
    const folder = pathname.split('/')[2]!
    const body = pathname.endsWith('/world.json') ? files.world : { madeUp: files.maps.madeUp, maps: files.maps.maps }
    return Response.json(body, { headers: { 'x-season-version': folder } })
  })
  return waits
}

it.each([['another match', 'b'.repeat(22)], ['the same match again', 'a'.repeat(22)]])('a page that was left cannot change the floors of %s', async (_, next) => {
  const waits = inTurn()
  const first = 'a'.repeat(22)
  const old = borrowFloors('saved', first)
  await vi.waitFor(() => expect(waits).toHaveLength(1))
  giveBackFloors('saved', first)
  const now = borrowFloors('saved', next)
  await vi.waitFor(() => expect(waits).toHaveLength(2))
  waits[1]!()
  await now
  expect(lentTo()).toBe('saved' + next)
  const floors = lentWorlds()
  waits[0]!()
  await old
  expect(lentWorlds()).toBe(floors)
  expect([floors.length > 0, lentTo()]).toEqual([true, 'saved' + next])
  giveBackFloors('saved', next)
  expect([lentTo(), lentWorlds()]).toEqual(['', []])
})

it('a page that was left keeps no floors when they come late', async () => {
  const waits = inTurn()
  const id = 'c'.repeat(22)
  const late = borrowFloors('saved', id)
  await vi.waitFor(() => expect(waits).toHaveLength(1))
  giveBackFloors('saved', id)
  waits[0]!()
  await late
  expect([lentTo(), lentWorlds()]).toEqual(['', []])
})
