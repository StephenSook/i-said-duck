import { expect, test } from '@playwright/test'
import { parseClientMsg, parseServerMsg } from '@duck/contracts/parse'
import { placesFor } from '../src/ground.ts'
import { SEATS } from '../src/local/setup.ts'
import { sample } from '../src/sample.ts'

test.describe.configure({ mode: 'default' })
test.skip(!process.env.LIVE_URL, 'Part of pnpm e2e:live.')

const ROOM_COUNT = 20
const WAIT_MS = 20_000

type Ticket = { roomId: string; coachToken: string; screenCode: string; seatCodes: string[] }
type ServerMessage = ReturnType<typeof parseServerMsg>
type RoomView = Extract<ServerMessage, { type: 'view' }>['view']
type RevealedView = Extract<RoomView, { phase: 'revealed' }>
type ViewMessage = Extract<ServerMessage, { type: 'view' }>
type Arrow = { seat: number; path: unknown; endLevel: number; leaveAt: number; stamp: unknown }
/** `raw` is what came over the line. Our parser drops fields it does not know, and a leak could sit in one of those. */
type Received = { message: ServerMessage; raw: unknown; at: number }
type Screen = {
  label: string
  role: 'coach' | 'screen' | number
  socket?: WebSocket
  received: Received[]
  waiters: Set<() => void>
  failure?: Error
  revealAt?: number
  closing: boolean
}
type Room = {
  name: string
  ticket: Ticket
  screens: Screen[]
  expected: Arrow[]
  roundId?: string
  revealSentAt?: number
  durationMs?: number
}
type CollectedScreen = { label: string; role: Screen['role']; received: Received[] }
type CollectedRoom = { name: string; expected: Arrow[]; revealSentAt: number; screens: CollectedScreen[] }

function localOrigin() {
  let url: URL
  try { url = new URL(process.env.LIVE_URL!) } catch { throw Error('LIVE_URL must be a local web address.') }
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || !['http:', 'https:'].includes(url.protocol)) {
    throw Error('many-rooms only runs on localhost or 127.0.0.1.')
  }
  return url.origin
}

function send(screen: Screen, raw: unknown) {
  const message = parseClientMsg(raw)
  if (screen.socket?.readyState !== WebSocket.OPEN) throw Error(`${screen.label} is not connected.`)
  screen.socket.send(JSON.stringify(message))
}

function fail(screen: Screen, error: Error) {
  screen.failure ??= error
  for (const wake of screen.waiters) wake()
}

function connect(screen: Screen, origin: string, roomId: string, code: string, byToken = false) {
  return new Promise<void>((resolve, reject) => {
    const url = new URL(`/api/rooms/${roomId}/socket`, origin)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(url)
    screen.socket = socket
    let opened = false
    const timer = setTimeout(() => reject(Error(`${screen.label} did not connect in time.`)), WAIT_MS)
    socket.onopen = () => {
      opened = true
      clearTimeout(timer)
      try { send(screen, byToken ? { type: 'hello', token: code } : { type: 'hello', seatCode: code }); resolve() }
      catch (error) { reject(error) }
    }
    socket.onmessage = event => {
      const text = typeof event.data === 'string' ? event.data : String(event.data)
      if (text === 'pong') return
      try {
        const raw: unknown = JSON.parse(text)
        const message = parseServerMsg(raw)
        const at = performance.now()
        screen.received.push({ message, raw, at })
        if (message.type === 'refused') fail(screen, Error(`${screen.label} was refused: ${message.why}`))
        if (message.type === 'view' && message.view.phase === 'revealed' && message.view.now.answers.length === 5) {
          screen.revealAt ??= at
        }
        if (message.type === 'welcome' && typeof message.role === 'number') send(screen, { type: 'hello', token: message.token })
        for (const wake of screen.waiters) wake()
      } catch {
        fail(screen, Error(`${screen.label} got a message that did not match the contract.`))
      }
    }
    socket.onerror = () => {
      const error = Error(`${screen.label} could not connect.`)
      if (!opened) { clearTimeout(timer); reject(error) }
      fail(screen, error)
    }
    socket.onclose = () => {
      if (screen.closing) return
      const error = Error(`${screen.label} left the room.`)
      if (!opened) { clearTimeout(timer); reject(error) }
      fail(screen, error)
    }
  })
}

function waitView(screen: Screen, matches: (view: RoomView) => boolean, what: string) {
  return new Promise<RoomView>((resolve, reject) => {
    const finish = (error?: Error, view?: RoomView) => {
      clearTimeout(timer)
      screen.waiters.delete(check)
      if (error) reject(error)
      else resolve(view!)
    }
    const check = () => {
      if (screen.failure) return finish(screen.failure)
      const view = screen.received.find(({ message }) => message.type === 'view' && matches(message.view))
      if (view?.message.type === 'view') finish(undefined, view.message.view)
    }
    const timer = setTimeout(() => finish(Error(`${screen.label} did not reach ${what}.`)), WAIT_MS)
    screen.waiters.add(check)
    check()
  })
}

function arrowObjects(value: unknown, found: Arrow[] = []): Arrow[] {
  if (Array.isArray(value)) {
    for (const item of value) arrowObjects(item, found)
    return found
  }
  if (!value || typeof value !== 'object') return found
  const row = value as Record<string, unknown>
  if (typeof row.seat === 'number' && Array.isArray(row.path) && typeof row.endLevel === 'number' &&
      typeof row.leaveAt === 'number' && 'stamp' in row) found.push(row as Arrow)
  for (const item of Object.values(row)) arrowObjects(item, found)
  return found
}

/** Every list of points, also when nothing around it says that it is an arrow. */
function paths(value: unknown, found = new Set<string>()): Set<string> {
  if (!value || typeof value !== 'object') return found
  if (Array.isArray(value)) found.add(JSON.stringify(value))
  for (const item of Object.values(value)) paths(item, found)
  return found
}

function arrowKey(arrow: Arrow) {
  return JSON.stringify([arrow.seat, arrow.path, arrow.endLevel, arrow.leaveAt, arrow.stamp])
}

function revealed(screen: CollectedScreen) {
  return screen.received.find((item): item is Received & { message: ViewMessage & { view: RevealedView } } =>
    item.message.type === 'view' && item.message.view.phase === 'revealed' && item.message.view.now.answers.length === 5)
}

function checkCollected(rooms: CollectedRoom[]) {
  const ownerOf = (arrow: Arrow) => rooms.flatMap(room => room.expected.map(expected => ({ room, expected })))
    .find(({ expected }) => arrowKey(expected) === arrowKey(arrow))

  for (const room of rooms) {
    for (const screen of room.screens) {
      for (const { raw, at } of screen.received) {
        if (at >= room.revealSentAt) continue
        const found = arrowObjects(raw)
        if (found.length && (screen.role === 'coach' || screen.role === 'screen')) {
          throw Error(`${room.name}: ${screen.label} got an arrow before reveal.`)
        }
        for (const arrow of found) {
          const owner = ownerOf(arrow)
          if (!owner || owner.room.name !== room.name || owner.expected.seat !== screen.role) {
            throw Error(`${room.name}: ${screen.label} got an arrow from ${owner?.room.name ?? 'an unknown room'}.`)
          }
        }
        const lists = paths(raw)
        const own = room.expected.find(arrow => arrow.seat === screen.role)
        const loose = room.expected.find(arrow => arrow !== own && JSON.stringify(arrow.path) !== JSON.stringify(own?.path) && lists.has(JSON.stringify(arrow.path)))
        if (loose) throw Error(`${room.name}: ${screen.label} got the path of seat ${loose.seat} before reveal.`)
      }

      const reply = revealed(screen)
      if (!reply) throw Error(`${room.name}: ${screen.label} did not get five arrows after reveal.`)
      const answers = reply.message.view.now.answers as Arrow[]
      const actual = answers.map(arrowKey).toSorted()
      const expected = room.expected.map(arrowKey).toSorted()
      if (answers.length !== 5 || new Set(actual).size !== 5 || JSON.stringify(actual) !== JSON.stringify(expected)) {
        const foreign = answers.map(ownerOf).find(owner => owner && owner.room.name !== room.name)
        if (foreign) throw Error(`${room.name}: ${screen.label} got an arrow from ${foreign.room.name}.`)
        throw Error(`${room.name}: ${screen.label} did not get its own five arrows.`)
      }
    }
  }
}

test('20 made-up rooms reveal only their own five arrows', async () => {
  test.setTimeout(120_000)
  const origin = localOrigin()
  const tickets = await Promise.all(Array.from({ length: ROOM_COUNT }, async () => {
    const response = await fetch(`${origin}/api/rooms?made-up`, { method: 'POST', signal: AbortSignal.timeout(10_000) })
    if (response.status !== 201) throw Error('A made-up room did not open.')
    const ticket = await response.json() as Ticket
    if (!ticket.roomId || !ticket.coachToken || !ticket.screenCode || ticket.seatCodes?.length !== 5) {
      throw Error('A room did not return all seven connection codes.')
    }
    return ticket
  }))
  const rooms: Room[] = tickets.map((ticket, index) => {
    const name = `room ${index + 1} (${ticket.roomId})`
    const screen = (label: string, role: Screen['role']): Screen => ({ label, role, received: [], waiters: new Set(), closing: false })
    return { name, ticket, expected: [], screens: [screen(`${name} coach`, 'coach'), ...
      [1, 2, 3, 4, 5].map(seat => screen(`${name} seat ${seat}`, seat)), screen(`${name} big screen`, 'screen')] }
  })

  try {
    await Promise.all(rooms.flatMap(room => room.screens.map((screen, index) => {
      const code = index === 0 ? room.ticket.coachToken : index === 6 ? room.ticket.screenCode : room.ticket.seatCodes[index - 1]!
      return connect(screen, origin, room.ticket.roomId, code, index === 0)
    })))

    for (const room of rooms) {
      const lobby = await waitView(room.screens[0]!, view => view.phase === 'lobby' && !!view.habits?.length, 'the lobby')
      if (lobby.phase !== 'lobby') throw Error(`${room.name} did not open in the lobby.`)
      const habit = lobby.habits?.find(item => item.map === sample.world.name)
      if (!habit) throw Error(`${room.name} has no made-up habit for this map.`)
      send(room.screens[0]!, { type: 'pick', habitId: habit.id })
    }

    for (const room of rooms) {
      const writing = await waitView(room.screens[0]!, view => view.phase === 'writing', 'a picked habit')
      if (writing.phase !== 'writing' || !writing.scene.madeUp) throw Error(`${room.name} did not choose a made-up round.`)
      room.roundId = writing.roundId
      const places = placesFor(writing.scene)
      if (!places?.length) throw Error(`${room.name} has no made-up arrows for its scene.`)
      const place = places[0]!
      room.expected = SEATS.map(seat => {
        const path = place.routeFrom[seat]
        if (!path) throw Error(`${room.name} has no path for seat ${seat}.`)
        return { seat, path, endLevel: place.level, leaveAt: (rooms.indexOf(room)) / 100, stamp: null }
      })
      send(room.screens[0]!, {
        type: 'seal', roundId: writing.roundId, wording: 'Move now.',
        goals: [{ who: 'one', how: 'go-around', grade: 'best' }],
      })
    }

    await Promise.all(rooms.flatMap(room => room.screens.slice(1, 6).map(screen =>
      waitView(screen, view => view.phase === 'drawing', 'the drawing round'))))
    for (const room of rooms) {
      const round = await waitView(room.screens[0]!, view => view.phase === 'coach-waiting', 'the drawing round')
      if (round.phase !== 'coach-waiting') throw Error(`${room.name} did not seal its round.`)
      for (const screen of room.screens.slice(1, 6)) {
        const seat = screen.role as number
        const arrow = room.expected.find(item => item.seat === seat)!
        const draft = { path: arrow.path, endLevel: arrow.endLevel, leaveAt: arrow.leaveAt, stamp: arrow.stamp }
        send(screen, { type: 'lock', roundId: round.round.id, draft })
        send(screen, { type: 'reason', roundId: round.round.id, reason: { word: 'move', basis: 'chose-it' } })
      }
    }

    // Wait for the reasons too. One that is still on its way when the arrows open is refused.
    await Promise.all(rooms.map(room => waitView(room.screens[0]!,
      view => view.phase === 'coach-waiting' && view.lockedCount === 5 && view.reasonCount === 5, 'five locked arrows')))
    for (const room of rooms) {
      const waiting = await waitView(room.screens[0]!, view => view.phase === 'coach-waiting' && view.lockedCount === 5 && view.reasonCount === 5, 'five locked arrows')
      if (waiting.phase !== 'coach-waiting') throw Error(`${room.name} is not ready to reveal.`)
      room.roundId = waiting.round.id
      room.revealSentAt = performance.now()
      send(room.screens[0]!, { type: 'reveal', roundId: waiting.round.id })
    }

    await Promise.all(rooms.map(async room => {
      await Promise.all(room.screens.map(screen => waitView(screen,
        view => view.phase === 'revealed' && view.now.id === room.roundId && view.now.answers.length === 5,
        'five revealed arrows')))
      const last = Math.max(...room.screens.map(screen => screen.revealAt ?? 0))
      room.durationMs = last - room.revealSentAt!
    }))

    const collected: CollectedRoom[] = rooms.map(room => ({
      name: room.name, expected: room.expected, revealSentAt: room.revealSentAt!,
      screens: room.screens.map(({ label, role, received }) => ({ label, role, received })),
    }))
    checkCollected(collected)

    const mixed = structuredClone(collected)
    const first = revealed(mixed[0]!.screens[1]!)!
    const second = revealed(mixed[1]!.screens[1]!)!
    first.message.view.now.answers[0] = structuredClone(second.message.view.now.answers[0]!)
    let mixedError = ''
    try { checkCollected(mixed) } catch (error) { mixedError = error instanceof Error ? error.message : String(error) }
    expect(mixedError).toContain(mixed[0]!.name)
    expect(mixedError).toContain(mixed[1]!.name)

    // An early arrow in a field that nobody knows must be found too.
    const early = structuredClone(collected)
    early[2]!.screens[6]!.received.unshift({ ...early[2]!.screens[6]!.received[0]!, raw: { extra: { note: early[2]!.expected[3] } } })
    expect(() => checkCollected(early)).toThrow(`${early[2]!.name}: ${early[2]!.screens[6]!.label} got an arrow before reveal.`)

    // So must the bare points, without a seat or a time beside them.
    const bare = structuredClone(collected)
    bare[3]!.screens[1]!.received.unshift({ ...bare[3]!.screens[1]!.received[0]!, raw: { note: { points: bare[3]!.expected[2]!.path } } })
    expect(() => checkCollected(bare)).toThrow(`${bare[3]!.name}: ${bare[3]!.screens[1]!.label} got the path of seat 3 before reveal.`)

    for (const room of rooms) send(room.screens[0]!, {
      type: 'finish', roundId: room.roundId!,
      who: 'Our made-up group', withWhat: 'a made-up plan', when: 'before the round', skipIf: 'practice ends', leftOpen: true,
    })
    await Promise.all(rooms.flatMap(room => room.screens.map(screen =>
      waitView(screen, view => view.phase === 'finished', 'the last line'))))

    const times = rooms.map(room => room.durationMs!).toSorted((a, b) => a - b)
    const middle = (times[9]! + times[10]!) / 2
    const slowest = times.at(-1)!
    console.log(`rooms ${ROOM_COUNT}, connections ${ROOM_COUNT * 7}, middle ${middle.toFixed(1)} ms, slowest ${slowest.toFixed(1)} ms`)
    for (const room of rooms) expect(room.durationMs, `${room.name} took more than 5 seconds`).toBeLessThanOrEqual(5000)
  } finally {
    for (const room of rooms) for (const screen of room.screens) {
      screen.closing = true
      screen.socket?.close()
    }
  }
})