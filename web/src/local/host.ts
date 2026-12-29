// Holds one practice room and answers its screens. Each screen gets its own view and nothing else.
// The rules for joining are the live room's rules, word for word.
import type { ClientMsg, Fault, Role, RoomCreated, Seat, ServerMsg } from '@duck/contracts'
import { ParseError, parseClientMsg } from '@duck/contracts/parse'
import type { Content } from '../content.ts'
import { pageTime } from './clock.ts'
import { packRoom, unpackRoom, type PackedRoom } from './pack.ts'
import { reviseSentence } from './library.ts'
import { SEATS, apply, newRoom, readRound, viewFor, type ReadRound, type Room } from './room.ts'
import { sealHash, secret } from './seal.ts'

type Keys = { screen: string; seats: { token: string | null; proven: boolean }[] }   // seat 1 first
export type SavedRoom = { room: PackedRoom; keys: Keys }
export type LocalRoom = { room: Room; save: (room: Room) => void }
export type Host = { read: ReadRound; hear: (client: string, raw: unknown) => Promise<void>; leave: (client: string) => void }

export function createHost({ ticket, content, lobby = true, revealAfter, saved, local, tell, save, view = viewFor, clock = pageTime }: {
  ticket: RoomCreated; content: Content; lobby?: boolean; revealAfter?: number; saved?: SavedRoom | null
  local?: LocalRoom
  tell: (client: string, msg: ServerMsg, localView?: { roundId?: string; redo?: Room['redo']; joined?: Seat[] }) => void; save?: (room: SavedRoom) => void
  view?: typeof viewFor; clock?: () => number   // tests plant a leak in `view` to prove they would catch one
}): Host {
  if (saved && (saved.room?.id !== ticket.roomId || typeof saved.keys?.screen !== 'string' ||
    !Array.isArray(saved.keys.seats) || saved.keys.seats.length !== SEATS.length ||
    saved.keys.seats.some(k => typeof k.proven !== 'boolean' || (k.token !== null && typeof k.token !== 'string')))) {
    throw Error('Invalid saved room')
  }
  // On one device all the screens open together with fresh keys, even after a reload.
  let room = saved ? unpackRoom(saved.room, content) : local?.room ?? newRoom(content, { id: ticket.roomId, ...(lobby ? { codes: ticket.seatCodes } : {}), ...(revealAfter === undefined ? {} : { revealAfter }) })
  // A reload gets a new time origin. Keep any elapsed wall time, but never add
  // time to the original wait when the device clock has gone backwards.
  if (saved && room.phase === 'drawing') {
    const revealFrom = Math.min(room.now.revealFrom, clock() + room.revealAfter)
    room = { ...room, now: { ...room.now, revealFrom } }
  }
  let keys: Keys = saved?.keys ?? { screen: secret(), seats: SEATS.map(() => ({ token: null, proven: false })) }
  const clients = new Map<string, { role: Role; seen: string }>()

  const put = (nextRoom: Room, nextKeys = keys) => { room = nextRoom; keys = nextKeys; save?.({ room: packRoom(room), keys }) }
  if (saved && room.shown.length) put(room)
  const show = (client: string, always = false) => {
    const c = clients.get(client)
    if (!c) return
    const mine = view(c.role, room)
    const localView = mine.phase === 'finished' ? { roundId: room.now.id }
      : c.role === 'coach' && (mine.phase === 'writing' || mine.phase === 'coach-waiting')
        ? { joined: room.seats.filter(s => s.joined).map(s => s.seat) }
      : c.role === 'coach' && room.redo ? { redo: room.redo } : undefined
    const text = JSON.stringify([mine, localView])
    if (!always && text === c.seen) return // nothing changed for this screen, so it is not even told that something happened
    c.seen = text
    tell(client, { type: 'view', view: mine }, localView)
  }
  const showAll = (first: string) => { show(first, true); for (const client of clients.keys()) if (client !== first) show(client) }
  const refuse = (client: string, fault: Fault) => tell(client, { type: 'refused', ...fault })

  function enter(client: string, role: Role, token: string) {
    clients.set(client, { role, seen: '' })
    tell(client, { type: 'welcome', role, token })
  }
  const prove = (seat: Seat) => { if (!keys.seats[seat - 1]!.proven) put(room, { ...keys, seats: keys.seats.map((k, i) => (i === seat - 1 ? { ...k, proven: true } : k)) }) }

  function hello(client: string, msg: Extract<ClientMsg, { type: 'hello' }>) {
    if ('token' in msg) {
      const seat = SEATS.find((s) => keys.seats[s - 1]!.token === msg.token)
      const role: Role | undefined = msg.token === ticket.coachToken ? 'coach' : msg.token === keys.screen ? 'screen' : seat
      if (!role) return refuse(client, { field: 'token', why: 'This key does not open this room.', fix: 'Scan the code again.' })
      if (seat) prove(seat)
      enter(client, role, msg.token)
      return show(client)
    }
    if (msg.seatCode === ticket.screenCode) { enter(client, 'screen', keys.screen); return show(client) }
    const seat = SEATS.find((s) => ticket.seatCodes[s - 1] === msg.seatCode)
    if (!seat) return refuse(client, { field: 'seatCode', why: 'This code does not open this room.', fix: 'Scan the code again.' })
    const { token: had, proven } = keys.seats[seat - 1]!
    // If the page went away before it got its key, the same code works again. After that it never does.
    if (had && (proven || [...clients.values()].some((c) => c.role === seat))) return refuse(client, { field: 'seatCode', why: 'This seat is taken.', fix: 'Ask the coach for another code.' })
    const token = secret()
    put(
      { ...room, seats: room.seats.map((s) => (s.seat === seat ? { ...s, joined: true } : s)) },
      { ...keys, seats: keys.seats.map((k, i) => (i === seat - 1 ? { token, proven: false } : k)) },
    )
    enter(client, seat, token)
    showAll(client)
  }

  async function handle(client: string, raw: unknown) {
    let msg: ClientMsg
    try { msg = parseClientMsg(raw) } catch (e) {
      const fault = e instanceof ParseError ? { field: e.field, why: `This field ${e.why}.` } : { field: 'message', why: 'This is not a message we can read.' }
      return refuse(client, { ...fault, fix: 'Reload the page and try again.' })
    }
    const role = clients.get(client)?.role
    if (role === undefined) return msg.type === 'hello' ? hello(client, msg) : refuse(client, { field: 'type', why: 'Say hello first.', fix: 'Scan the code again.' })
    if (typeof role === 'number') prove(role)
    const salt = msg.type === 'seal' ? secret() : ''
    const hash = msg.type === 'seal' ? await sealHash(room.id, room.now.id, msg.wording.trim(), msg.goals, salt) : ''
    const step = apply(room, role, msg, { now: clock(), salt, hash })
    if ('refused' in step) { refuse(client, step.refused); return show(client, true) }
    if (step.room !== room) {
      put(step.room)
      local?.save(room) // saved before anybody is told
    }
    showAll(client)
  }

  // One message at a time, in the order they came.
  let line = Promise.resolve()
  return {
    read: (roundId, choice) => {
      line = line.then(() => {
        const next = readRound(room, roundId, choice)
        if (next === room) return
        put(next)
        local?.save(next)
        reviseSentence(next.shown.at(-1)!)
        for (const client of clients.keys()) show(client)
      })
    },
    hear: (client, raw) => (line = line.then(() => handle(client, raw))),
    leave: (client) => { clients.delete(client) },
  }
}
