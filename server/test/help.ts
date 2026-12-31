// A small phone for tests. It checks every message the room sends against the contract.
import { env, exports } from 'cloudflare:workers'
import { runInDurableObject } from 'cloudflare:test'
import type { ClientMsg, Draft, Goal, Role, RoomCreated, Seat, ServerMsg, View } from '@duck/contracts'
import { parseServerMsg } from '@duck/contracts/parse'
import type { Room } from '../src/room.ts'
import { MADE_UP } from '../src/rounds.ts'
import type { RoomState } from '../src/rules.ts'

export const SEATS: Seat[] = [1, 2, 3, 4, 5]
/** The habit these tests play. Its early hits are rarely seen later, so its last line says to skip the check. */
export const HABIT = MADE_UP.habits.find((h) => h.state === 'dead')!
/** Its rounds, each followed by the one it leads to. A test room starts on the first. */
export const ROUNDS = MADE_UP.scenes.filter((s) => s.habitId === HABIT.id)
/** The habit on Low road, for the tests where somebody has to walk to the spot and clear it, and its rounds. */
export const LOW = MADE_UP.habits.find((h) => h.id === 'drill-finches')!
export const LOW_ROUNDS = MADE_UP.scenes.filter((s) => s.habitId === LOW.id)
export const WORDS = 'Somebody clear the low road first.'
export const GOALS: Goal[] = [{ who: 'one', how: 'clear-with-ability', grade: 'best' }]
export const web = (path: string, init?: RequestInit) => exports.default.fetch(new Request(`https://duck.test${path}`, init))

/** Each seat ends on its own number, so a leaked arrow can be told apart in plain text. */
export const mark = (seat: Seat, scene = 0, rounds = ROUNDS) => {
  const me = rounds[scene]!.scene.players.find((p) => p.seat === seat)!
  return +(me.x + 2 + seat / 1000 + 0.0004).toFixed(4)
}
export const arrow = (seat: Seat, more: Partial<Draft> = {}, scene = 0, rounds = ROUNDS): Draft => {
  const me = rounds[scene]!.scene.players.find((p) => p.seat === seat)!
  return { path: [{ x: me.x, y: me.y }, { x: mark(seat, scene, rounds), y: me.y }], leaveAt: 1, stamp: null, endLevel: 0, ...more }
}

export class Phone {
  readonly heard: string[] = []
  closed: number | null = null
  role: Role | null = null
  token = ''
  private read = 0
  private wake: () => void = () => {}
  private constructor(readonly ws: WebSocket) {
    ws.addEventListener('message', (e) => { this.heard.push(e.data as string); this.wake() })
    ws.addEventListener('close', (e) => { this.closed = e.code; this.wake() })
    ws.accept()
  }
  static async open(roomId: string): Promise<Phone> {
    const reply = await web(`/api/rooms/${roomId}/socket`, { headers: { upgrade: 'websocket' } })
    if (!reply.webSocket) throw new Error(`no socket: ${reply.status}`)
    return new Phone(reply.webSocket)
  }
  static async join(roomId: string, key: { seatCode: string } | { token: string }): Promise<Phone> {
    const phone = await Phone.open(roomId)
    phone.send({ type: 'hello', ...key })
    const welcome = await phone.next()
    if (welcome.type !== 'welcome') throw new Error(`not welcome: ${JSON.stringify(welcome)}`)
    phone.role = welcome.role
    phone.token = welcome.token
    await phone.next()
    return phone
  }
  raw(text: string) { this.ws.send(text) }
  send(msg: ClientMsg) { this.raw(JSON.stringify(msg)) }
  async next(): Promise<ServerMsg> {
    const until = Date.now() + 5000
    while (this.read >= this.heard.length) {
      if (this.closed !== null) throw new Error(`socket closed with ${this.closed}`)
      if (Date.now() > until) throw new Error('nothing arrived')
      await new Promise<void>((done) => { this.wake = done; setTimeout(done, 200) })
    }
    return parseServerMsg(JSON.parse(this.heard[this.read++]!))
  }
  /** Reads everything the room has sent so far. The room answers in order, so the refusal of a broken message marks the end. */
  async sync(): Promise<ServerMsg[]> {
    this.raw('{')
    const said: ServerMsg[] = []
    for (;;) {
      const msg = await this.next()
      if (msg.type === 'refused' && msg.field === 'message') return said
      said.push(msg)
    }
  }
  /** Sends one message and gives back what this phone was told: the refusal if there was one, and the view after it. */
  async ask(msg: ClientMsg): Promise<{ refused: string | null; why: string; view: View }> {
    await this.sync()
    this.send(msg)
    const said = await this.sync()
    const refusal = said.find((m) => m.type === 'refused')
    const view = said.findLast((m) => m.type === 'view')
    if (!view) throw new Error('the room sent no view back')
    return { refused: refusal?.field ?? null, why: refusal?.why ?? '', view: view.view }
  }
  async now(): Promise<View> { await this.sync(); return this.latest() }
  latest(): View {
    const views = this.heard.map((h) => parseServerMsg(JSON.parse(h))).filter((m) => m.type === 'view')
    return views.at(-1)!.view
  }
}

/** Asks for a new code and gives back the one that came. */
export async function newCode(coach: Phone, seat: Seat): Promise<string> {
  await coach.sync()
  coach.send({ type: 'new-code', seat })
  const came = (await coach.sync()).filter((m) => m.type === 'new-code')
  if (came.length !== 1 || came[0]!.seat !== seat) throw new Error(`no new code: ${JSON.stringify(came)}`)
  return came[0]!.code
}
export type Table = { room: RoomCreated; stub: DurableObjectStub<Room>; coach: Phone; screen: Phone; players: Phone[] }
export const makeRoom = async () => (await (await web('/api/rooms', { method: 'POST' })).json()) as RoomCreated
export async function sitDown(): Promise<Table> {
  const room = await makeRoom()
  const coach = await Phone.join(room.roomId, { token: room.coachToken })
  const screen = await Phone.join(room.roomId, { seatCode: room.screenCode })
  const players: Phone[] = []
  for (const code of room.seatCodes) players.push(await Phone.join(room.roomId, { seatCode: code }))
  const stub = env.ROOMS.getByName(room.roomId)
  // A room starts on a round drawn by chance. A test must know where its players stand, so this one starts on the first.
  await runInDurableObject(stub, (instance) => { (instance as Room).draw = () => 0 })
  return { room, stub, coach, screen, players }
}
export async function startRound(t: Table, wording = WORDS) {
  await t.coach.ask({ type: 'pick', habitId: HABIT.id })
  await t.coach.ask({ type: 'seal', roundId: 'round-1', wording, goals: GOALS })
}
export const lock = (t: Table, seat: Seat, more: Partial<Draft> = {}, roundId = 'round-1', scene = 0) =>
  t.players[seat - 1]!.ask({ type: 'lock', roundId, draft: arrow(seat, more, scene) })
export async function inside<R>(t: Table, look: (room: { saved: { state: RoomState; expires: number } } & Record<string, unknown>, ctx: DurableObjectState) => R | Promise<R>): Promise<R> {
  return runInDurableObject(t.stub, (instance, ctx) => look(instance as never, ctx))
}
/** Moves the saved deadline back, which is the same as time passing. */
export const waitThirtySeconds = (t: Table) => inside(t, (room, ctx) => {
  room.saved = { ...room.saved, state: { ...room.saved.state, now: { ...room.saved.state.now, revealFrom: Date.now() - 1 } } }
  ctx.storage.kv.put('room', room.saved)
})
