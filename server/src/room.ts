// One room, one Durable Object. It takes one message at a time, saves, and only then shows anybody anything.
// It may be put to sleep between any two messages, so nothing that matters lives only in memory.
import { DurableObject } from 'cloudflare:workers'
import { createHash, randomBytes, randomInt } from 'node:crypto'
import type { ClientMsg, Draft, Fault, PublicScene, Role, RoomCreated, Seat, ServerMsg, SessionCreated } from '@duck/contracts'
import { MAX, ParseError, parseClientMsg } from '@duck/contracts/parse'
import { sealBytes } from '@duck/contracts/seal'
import type { Env } from './index.ts'
import { logFailure } from './log.ts'
import { behindWall, type Floor } from './floors.ts'
import { MATCH_ENDS, askFor, askSwitch, matchFloors, matchRounds, type Lent } from './match.ts'
import { MADE_UP, type Rounds } from './rounds.ts'
import { SEATS, again, apply, newRoom, type RoomState, type Tools } from './rules.ts'
import { keep, type Saving } from './sessions.ts'
import { viewFor } from './view.ts'

/** `proven` means the phone has used its private key, so its one-use code is spent for good. `code` is set once the coach made a new one, and then it is the only code of that seat. */
type Keys = { coach: string; screen: string; screenCode: string; seats: Record<Seat, { token: string | null; proven: boolean; code?: string }> }
/** `session` is set once this room has been saved, so saving again gives the same link and the same key. `match` is the version of the match files it plays, and `key` the fingerprint of the judge link it was opened with. The first build with match files wrote `true` there, which is no version, so its rooms stay closed. */
type Saved = { state: RoomState; keys: Keys; expires: number; session?: SessionCreated; match?: string; key?: string | null }
/** What is on disk: the room, and how many times it has been saved. Rooms from before the cap have no count. */
type Kept = Saved & { saves?: number }
/** `out` means another phone has this seat now. The line is closing, and nothing it still says counts. */
type Badge = { role: Role | null; since: number; out?: true }

const secret = () => randomBytes(16).toString('base64url')
export const LIFE = 24 * 60 * 60 * 1000
/** Room for a few people to be saying hello at once, and for one key to be open on a few pages. The oldest gives way, never the newest. */
const MAX_STRANGERS = 8
const MAX_PER_ROLE = 3
/** A phone may send 30 messages at once, then 5 a second. Past that it is told to slow down, then cut off. */
const BURST = 30
const PER_SECOND = 5
const CUT_OFF = 150
/** Our page uses its key the moment it gets it. One that has not by now never got it. Shorter than the 5 seconds a phone waits before it asks again. */
const KEY_LOST = 4000
/** While anybody is connected, a match room looks at the switch this often, even when nobody does anything. */
export const WATCH = 30_000
/** When the switch does not answer, a match room pauses, asks again this often, and closes after two minutes without an answer. */
export const ASK_AGAIN = 5000
export const GIVE_UP = 120_000
/** Every page and phone takes this code as a lost line: it says that it is reconnecting and dials again by itself. 4004 means closed for good. */
const PAUSED = 4010
/** Each save writes rows, and the free plan has only so many in a day. Past this many saves a room refuses what can be done again and again.
 *  It is more than three times what the longest honest room in server/test/cap.test.ts saves. */
export const MAX_SAVES = 1500
const FULL: Fault = { field: 'room', why: 'This room has made all the changes it can.', fix: 'Open a new room.' }

export class Room extends DurableObject<Env> {
  private saved: Saved | null = null
  /** Kept beside the room in the same row, so that counting it costs nothing. It is no part of what the room is. */
  private saves = 0
  private rounds: Rounds = MADE_UP
  private readonly pace = new Map<WebSocket, { left: number; at: number; over: number }>()
  /** Tests plant a leak here to prove they would catch one. */
  view = viewFor
  /** Which round a new room starts on. Tests that must know it set this. */
  draw: (n: number) => number = randomInt

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    const kept = ctx.storage.kv.get<Kept>('room')
    if (kept) {
      const { saves = 0, ...room } = kept
      this.saved = room
      this.saves = saves
    }
    // A match room keeps its own copy, so an upload in the middle of a session changes nothing.
    if (this.saved?.match) this.rounds = ctx.storage.kv.get<Rounds>('rounds') ?? { habits: [], scenes: [] }
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  /** Everything that must agree is one value, so it is saved in one step or not at all. */
  private save(next: Saved) {
    this.ctx.storage.kv.put('room', { ...next, saves: this.saves + 1 } satisfies Kept)
    this.saves++
    this.saved = next
    this.setNextAlarm()
  }
  private spent() { return this.saves >= MAX_SAVES }
  private setNextAlarm() {
    const { state, expires, match } = this.saved!
    const times = [expires]
    if (state.phase === 'drawing' && state.now.revealFrom > Date.now()) times.push(state.now.revealFrom)
    if (match && this.ctx.getWebSockets().some((ws) => ws.readyState === WebSocket.OPEN)) times.push(Date.now() + WATCH)
    void this.ctx.storage.setAlarm(Math.min(...times))
  }

  /** May this room go on? Only a match room asks the switch. `off` closes the lines for good, `paused` drops them so that everybody dials again. */
  private async allowed(): Promise<'yes' | 'paused' | 'off'> {
    if (!this.saved?.match) return 'yes'
    const { mode } = await askFor(this.env.DB, { version: this.saved.match, key: this.saved.key ?? null })
    const { kv } = this.ctx.storage
    if (mode !== 'unknown') {
      if (kv.get('silent') !== undefined) kv.delete('silent')
      if (mode === 'on') return 'yes'
      this.sendAway()
      return 'off'
    }
    // Kept in storage, because the room may be put to sleep in the middle of a pause. It goes only when the switch answers.
    const since = kv.get<number>('silent') ?? Date.now()
    if (kv.get('silent') === undefined) kv.put('silent', since)
    if (Date.now() - since >= GIVE_UP) {
      this.sendAway()
      return 'off'
    }
    for (const ws of this.ctx.getWebSockets()) ws.close(PAUSED, 'Reconnecting.')
    void this.ctx.storage.setAlarm(Math.min(Date.now() + ASK_AGAIN, since + GIVE_UP, this.saved.expires))
    return 'paused'
  }
  private sendAway() {
    for (const ws of this.ctx.getWebSockets()) ws.close(4004, 'This room has closed.')
  }

  async create(id: string, pass: string | null = null, madeUp = false): Promise<RoomCreated> {
    const match = madeUp ? null : await matchRounds(this.env.DB, pass)
    if (this.saved) throw new Error('this room exists')
    if (match) {
      this.ctx.storage.kv.put('rounds', match.rounds)
      this.rounds = match.rounds
    }
    const codes = SEATS.map(secret)
    const keys: Keys = { coach: secret(), screen: secret(), screenCode: secret(), seats: Object.fromEntries(SEATS.map((s) => [s, { token: null, proven: false }])) as Keys['seats'] }
    this.save({ state: newRoom(id, codes), keys, expires: match ? Math.min(Date.now() + LIFE, MATCH_ENDS) : Date.now() + LIFE, ...(match && { match: match.version, key: match.key }) })
    return { roomId: id, coachToken: keys.coach, screenCode: keys.screenCode, seatCodes: codes }
  }

  /** The upload this room plays and the key it was opened with, while it is open. Whoever knows this room's id may see its maps. */
  lent(): Lent | null {
    return this.saved?.match && Date.now() < this.saved.expires ? { version: this.saved.match, key: this.saved.key ?? null } : null
  }

  /** Runs when the 30 seconds are up, and when the room is a day old. Running it twice changes nothing. */
  override async alarm() {
    if (!this.saved) return
    if (Date.now() >= this.saved.expires) return this.empty()
    const go = await this.allowed()
    if (go === 'off') return void this.ctx.storage.setAlarm(this.saved.expires)
    if (go === 'paused') return // it has set the next alarm
    const { phase, now } = this.saved.state
    // Most alarms of a match room only look at the switch. The coach needs a new view once, when the 30 seconds are up.
    if (this.saved.match && (phase !== 'drawing' || now.revealFrom > Date.now() || Date.now() - now.revealFrom > 2 * WATCH)) return this.setNextAlarm()
    this.show(['coach'])
    this.save(this.saved)
  }

  private async empty() {
    await this.ctx.storage.deleteAll() // first, so a failure here leaves the room as it was and it can be done again
    this.saved = null
    this.saves = 0
    this.rounds = MADE_UP
    this.sendAway()
  }

  /** Copies this finished room into the database. The arrows come from here and nowhere else. */
  saveSession(key: string): Promise<Saving> {
    // One at a time, so a save can never finish after the delete that should have removed it.
    return this.ctx.blockConcurrencyWhile(async (): Promise<Saving> => {
      const no = (status: number, field: string, why: string, fix: string) => ({ status, fault: { field, why, fix } })
      if (!this.saved) return no(404, 'roomId', 'This room does not exist.', 'Open a new room.')
      if (key !== this.saved.keys.coach) return no(403, 'authorization', 'Only the coach can save this session.', "Use the coach's own page.")
      const go = await this.allowed()
      if (go === 'off') return no(410, 'session', 'The match files are closed now.', 'Open a new room.')
      if (go === 'paused') return no(503, 'session', 'The session was not saved.', 'Wait a minute and press save again.')
      if (this.saved.state.phase !== 'finished') return no(409, 'phase', 'This session is not finished.', 'Write the last line first.')
      const made = this.saved.session ?? { id: secret(), deleteKey: secret() }
      if (!this.saved.session) this.save({ ...this.saved, session: made })
      try {
        if (!(await keep(this.env.DB, this.saved.state, made, { version: this.saved.match ?? null, key: this.saved.key ?? null }))) return no(410, 'session', 'This session was deleted.', 'Open a new room.')
      } catch (e) {
        logFailure('save, write the rows', e)
        return no(503, 'session', 'The session was not saved.', 'Wait a minute and press save again.')
      }
      return { made }
    })
  }

  /** The coach deleted the session, so the room it came from goes too. */
  async forgetSession(id: string): Promise<void> {
    // An error that leaves this block would break the whole room, so it is carried out first.
    const failed = await this.ctx.blockConcurrencyWhile(async () => {
      try { if (this.saved?.session?.id === id) await this.empty() } catch (e) { return { e } }
      return null
    })
    if (failed) throw failed.e
  }

  override async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair()
    const go = await this.allowed()
    if (!this.saved || go !== 'yes') {
      // A browser cannot read a 404 here, so a phone would try for ever. It can read why an open line was closed.
      server.accept()
      if (go === 'paused') server.close(PAUSED, 'Reconnecting.')
      else server.close(4004, 'This room has closed.')
      return new Response(null, { status: 101, webSocket: client })
    }
    this.makeWay(null, MAX_STRANGERS)
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ role: null, since: Date.now() } satisfies Badge)
    if (this.saved.match) this.setNextAlarm()
    return new Response(null, { status: 101, webSocket: client })
  }

  override webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): void | Promise<void> {
    if (!this.saved?.match) return this.hear(ws, raw)
    // The next message waits until this one is done, so asking for the switch never changes their order.
    return this.ctx.blockConcurrencyWhile(async () => { if (await this.allowed() === 'yes') await this.hear(ws, raw) })
  }
  private hear(ws: WebSocket, raw: string | ArrayBuffer): void | Promise<void> {
    if (!this.saved) return ws.close(4004, 'This room has closed.')
    const { role, out } = ws.deserializeAttachment() as Badge
    if (out) return
    const speed = this.tooFast(ws)
    if (speed === 'cut') return ws.close(4008, 'Too many messages.')
    if (speed === 'drop') return
    if (speed === 'warn') return this.refuse(ws, { field: 'message', why: 'Too many messages at once.', fix: 'Wait a few seconds.' })
    if (typeof raw !== 'string' || raw.length > MAX.bytes) return ws.close(1009, 'That message is too big.')
    let msg: ClientMsg
    try {
      msg = parseClientMsg(JSON.parse(raw))
    } catch (e) {
      const fault = e instanceof ParseError ? { field: e.field, why: `This field ${e.why}.` } : { field: 'message', why: 'This is not a message we can read.' }
      return this.refuse(ws, { ...fault, fix: 'Reload the page and try again.' })
    }
    if (msg.type === 'hello' && role === null) return this.hello(ws, msg)
    if (role === null) return this.refuse(ws, { field: 'type', why: 'Say hello first.', fix: 'Scan the code again.' })
    if (typeof role === 'number') {
      this.prove(role)
      if (msg.type === 'hello' && 'token' in msg && msg.token === this.saved.keys.seats[role].token) return // only to say the key arrived
    }

    const { phase, now } = this.saved.state
    // Only a new arrow in a match room needs the uploaded walls. The next message still waits, see webSocketMessage.
    if (this.saved.match && msg.type === 'lock' && phase === 'drawing' && !now.answers.some((a) => a.seat === role)) {
      return this.floorsFor(msg.draft.path, now.record!.scene).then((floors) => this.act(ws, role, msg, floors))
    }
    this.act(ws, role, msg)
  }
  /** The maps of this room's own upload, read once and then kept with the room. */
  private async floorsFor(path: Draft['path'], scene: PublicScene): Promise<Floor[]> {
    const { kv } = this.ctx.storage
    const version = this.saved!.match!
    let floors = kv.get<Floor[]>('floors')
    if (!floors) {
      floors = await matchFloors(this.env.DB, version) ?? undefined
      if (!floors) return [] // not kept, so the next arrow asks again
      kv.put('floors', floors)
    }
    // After a newer upload a page can have other walls than this room. Then a wall here says nothing about what the player saw.
    if (behindWall(path, scene, floors) && (await askSwitch(this.env.DB)).version !== version) return []
    return floors
  }
  private act(ws: WebSocket, role: Role, msg: ClientMsg, floors: Floor[] = []) {
    if (!this.saved) return
    const step = apply(this.saved.state, role, msg, { ...this.tools(), floors })
    if ('refused' in step) {
      this.refuse(ws, step.refused)
      return this.show([role], ws)
    }
    if (step.state !== this.saved.state && this.spent() && again(this.saved.state, role, msg)) {
      this.refuse(ws, FULL)
      return this.show([role], ws)
    }
    if (msg.type === 'new-code') return this.newCode(ws, msg.seat, step.state)
    if (step.state !== this.saved.state) this.save({ ...this.saved, state: step.state })
    // Other players learn nothing when somebody locks, not even that it happened.
    if (msg.type === 'lock' || msg.type === 'reason') this.show([role, 'coach'])
    // A guess about a teammate is for one player only. Not even the coach learns that it was made.
    else if (msg.type === 'guess' || msg.type === 'skip-guess') this.show([role])
    else this.show(['coach', 'screen', ...SEATS])
  }

  /** One save makes the new code and ends the old code and key. The code goes to the line that asked and nowhere else. */
  private newCode(ws: WebSocket, seat: Seat, state: RoomState) {
    const { keys } = this.saved!
    const code = secret()
    this.save({ ...this.saved!, state, keys: { ...keys, seats: { ...keys.seats, [seat]: { token: null, proven: false, code } } } })
    this.sendOut(seat)
    this.send(ws, { type: 'new-code', seat, code })
    // The lobby shows every screen who is in. After it only the coach knows.
    this.show(state.phase === 'lobby' ? ['coach', 'screen', ...SEATS] : ['coach'])
  }
  /** Closes every line of this seat. A message that is already on its way from the old phone must not count, so the line loses its seat first. */
  private sendOut(seat: Seat) {
    for (const old of this.sockets([seat])) {
      old.serializeAttachment({ role: null, since: Date.now(), out: true } satisfies Badge)
      old.close(4009, 'Another page took this place.')
    }
  }

  override webSocketClose(ws: WebSocket) { this.pace.delete(ws) }
  override webSocketError(ws: WebSocket) { this.pace.delete(ws) }

  private tools(): Tools {
    return {
      now: Date.now(), draw: this.draw, salt: secret, rounds: this.rounds,
      seal: (...parts) => createHash('sha256').update(sealBytes(...parts)).digest('hex'),
    }
  }

  private hello(ws: WebSocket, msg: Extract<ClientMsg, { type: 'hello' }>) {
    const { state, keys } = this.saved!
    const enter = (role: Role, token: string) => {
      this.makeWay(role, MAX_PER_ROLE)
      ws.serializeAttachment({ role, since: Date.now() } satisfies Badge)
      this.send(ws, { type: 'welcome', role, token })
    }
    if ('token' in msg) {
      if (msg.token === keys.coach) enter('coach', keys.coach)
      else if (msg.token === keys.screen) enter('screen', keys.screen)
      else {
        const seat = SEATS.find((s) => keys.seats[s].token === msg.token)
        if (!seat) return this.refuse(ws, { field: 'token', why: 'This key does not open this room.', fix: 'Scan the code again.' })
        this.prove(seat)
        enter(seat, msg.token)
      }
      return this.show([(ws.deserializeAttachment() as Badge).role!], ws)
    }
    if (msg.seatCode === keys.screenCode) {
      enter('screen', keys.screen)
      return this.show(['screen'], ws)
    }
    const seat = SEATS.find((s) => (keys.seats[s].code ?? state.seats.find((p) => p.seat === s)!.code) === msg.seatCode) ?? null
    if (seat === null) return this.refuse(ws, { field: 'seatCode', why: 'This code does not open this room.', fix: 'Scan the code again.' })
    // If the connection dropped or went silent before the phone got its key, the same code works again. After that it never does.
    const before = this.sockets([seat])
    const alive = before.some((old) => Date.now() - (old.deserializeAttachment() as Badge).since < KEY_LOST)
    if (keys.seats[seat].token && (keys.seats[seat].proven || alive)) {
      return this.refuse(ws, { field: 'seatCode', why: 'This seat is taken.', fix: 'Ask the coach for another code.' })
    }
    // A seat that never used its key can be taken again with the same code, and that is a change that can be made for ever.
    if (keys.seats[seat].token && this.spent()) return this.refuse(ws, FULL)
    this.sendOut(seat)
    const token = secret()
    this.save({
      ...this.saved!, keys: { ...keys, seats: { ...keys.seats, [seat]: { ...keys.seats[seat], token, proven: false } } },
      state: { ...state, seats: state.seats.map((s) => (s.seat === seat ? { ...s, joined: true } : s)) },
    })
    enter(seat, token)
    if (state.phase === 'lobby') return this.show(['coach', 'screen', ...SEATS])
    this.show([seat], ws)
    if (state.phase === 'writing') this.show(['coach']) // her page says who is in
  }

  private prove(seat: Seat) {
    const { keys } = this.saved!
    if (!keys.seats[seat].proven) this.save({ ...this.saved!, keys: { ...keys, seats: { ...keys.seats, [seat]: { ...keys.seats[seat], proven: true } } } })
  }

  private tooFast(ws: WebSocket): 'ok' | 'warn' | 'drop' | 'cut' {
    const now = Date.now()
    const p = this.pace.get(ws) ?? { left: BURST, at: now, over: 0 }
    p.left = Math.min(BURST, p.left + ((now - p.at) / 1000) * PER_SECOND)
    p.at = now
    this.pace.set(ws, p)
    if (p.left >= 1) { p.left--; p.over = 0; return 'ok' }
    p.over++
    return p.over === 1 ? 'warn' : p.over > CUT_OFF ? 'cut' : 'drop'
  }

  /** Closes the oldest connections of this kind until there is a place for one more. */
  private makeWay(role: Role | null, most: number) {
    const badge = (ws: WebSocket) => ws.deserializeAttachment() as Badge
    const same = this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN && badge(ws).role === role).sort((a, b) => badge(a).since - badge(b).since)
    for (const ws of same.slice(0, Math.max(0, same.length - most + 1))) ws.close(4009, 'Another page took this place.')
  }
  private sockets(roles: Role[]) {
    return this.ctx.getWebSockets().filter((ws) => { const { role } = ws.deserializeAttachment() as Badge; return role !== null && roles.includes(role) })
  }
  private show(roles: Role[], only?: WebSocket) {
    for (const ws of only ? [only] : this.sockets(roles)) {
      const { role } = ws.deserializeAttachment() as Badge
      this.send(ws, { type: 'view', view: this.view(role!, this.saved!.state, this.rounds) })
    }
  }
  private refuse(ws: WebSocket, fault: Fault) { this.send(ws, { type: 'refused', ...fault }) }
  private send(ws: WebSocket, msg: ServerMsg) {
    try { ws.send(JSON.stringify(msg)) } catch { /* the phone has gone. It gets the view again when it comes back */ }
  }
}
