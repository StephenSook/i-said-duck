// pnpm -s rooms:crowd --site <address>   Plays two full rounds in 20 rooms with six screens each, all at once, with made-up rounds only.
// It never prints the address, a key or what a room said. It ends every room it opened and deletes it.
// Any address but this computer, also after --beside, needs --stephen-agreed, because it uses the free limits of the live site.
// --one-at-a-time plays the same rooms one after another, each with its six joins close together, as one team would.
// --beside <address> also fetches the start page of another site once a second, to tell this computer's network from ours.
import type { ClientMsg, Draft, Goal, PublicScene, RoomCreated, Seat, ServerMsg, SessionCreated, View } from '@duck/contracts'
import { MADE_UP } from '../server/src/rounds.ts'
import { REASON, SEATS, audit, freeShare, mark, name, type Heard, type Listener, type Played, type Role, type Sent, type Spent } from './crowd_audit.ts'
import { Attempt, lookBeside, tellFailed, type Failed } from './join_watch.ts'
import { madeUpOnly } from './made_up_only.ts'
import { address } from './walk_live.ts'

const ROOMS = 20
/** Players draw at different moments. The first round takes longer, so its reveal falls inside the flood. */
const DRAWING_MS = [7000, 3000]
/** One room at a time has no crowd to spread out, so its players draw sooner and 20 rooms still end in a few minutes. */
const ALONE_MS = [1500, 800]
/** One team: the players scan their codes one after another, this far apart. */
const SCAN_MS = 50
/** Our own page hangs up after this long without an answer and tries again. */
const PAGE_WAITS = 5000
const FLOOD = { room: 4, seat: 1 as Seat, messages: 200, ms: 10_000 }
/** Who loses the line, when, and in which round. Each comes back with its own key, as our pages do. */
const DROPS: { room: number; round: number; who: Role; when: 'before the lock' | 'during the lock' | 'before the reveal' }[] = [
  { room: 2, round: 1, who: 3, when: 'before the lock' }, { room: 5, round: 1, who: 2, when: 'during the lock' },
  { room: 9, round: 1, who: 'coach', when: 'before the reveal' }, { room: 13, round: 1, who: 4, when: 'before the reveal' },
  { room: 4, round: 2, who: 5, when: 'before the lock' }, { room: 17, round: 2, who: 1, when: 'during the lock' },
]
const PATIENCE = 15_000
/** The room says this when it has closed for good. */
const GONE = 4004
const LONGEST = 180_000
const LONGEST_ALONE = 420_000

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
/** Only these fixed words are printed. */
class Fault extends Error {}
class NotMadeUp extends Error {}

export type Options = { site: string; oneByOne?: boolean; beside?: string }
export function options(args: string[]): Options | 'address' | 'agreement' {
  const rest = args.filter((a) => a !== '--' && a !== '--stephen-agreed' && a !== '--one-at-a-time')
  const at = rest.indexOf('--beside')
  const beside = at < 0 ? undefined : address(rest.splice(at, 2).slice(1))
  const site = rest[0] === '--site' ? address(rest.slice(1)) : null
  if (!site || beside === null) return 'address'
  const here = [site, beside].every((one) => !one || one.startsWith('http://127.0.0.1:'))
  if (!here && !args.includes('--stephen-agreed')) return 'agreement'
  return { site, ...(args.includes('--one-at-a-time') && { oneByOne: true }), ...(beside && { beside }) }
}

const spent: Spent = { http: 0, rooms: 0, upgrades: 0, messages: 0, saves: 0, roomSeconds: 0 }
const joins = { asked: 0, lost: 0, opening: 0, mostAtOnce: 0, took: [] as number[], failed: [] as Failed[] }
let alone = false
let stopped = false

class Screen implements Listener {
  readonly heard: Heard[] = []
  view: View | null = null
  token = ''
  private ws: WebSocket | null = null
  private meant = false
  private wake: () => void = () => {}
  constructor(readonly room: Room, readonly role: Role, private readonly key: ClientMsg) {}

  get open() { return this.ws?.readyState === WebSocket.OPEN }

  /** Why this try failed, or null when the screen is in. */
  private async once(): Promise<ReturnType<Attempt['failure']> | null> {
    joins.asked++
    joins.mostAtOnce = Math.max(joins.mostAtOnce, ++joins.opening)
    spent.upgrades++
    const line = new Attempt(`${this.room.site.replace(/^http/, 'ws')}/api/rooms/${this.room.made.roomId}/socket`)
    const { ws } = line
    this.ws = ws
    this.meant = false
    let views = 0
    ws.onmessage = (e) => {
      if (ws !== this.ws) return // this phone has hung up
      const at = performance.now()
      const text = String(e.data)
      if (!this.room.removing) this.heard.push({ at, reveals: this.room.reveals, text })
      try {
        const msg = JSON.parse(text) as ServerMsg
        if (!views) line.heard(msg)
        if (msg.type === 'welcome') { this.token = msg.token; this.room.keys.set(msg.token, [this.role]) }
        if (msg.type === 'view') { this.view = msg.view; views++ }
      } catch { /* the audit reports it */ }
      this.wake()
    }
    ws.onopen = () => this.say(this.token ? { type: 'hello', token: this.token } : this.key)
    ws.onclose = (e) => { if (ws === this.ws && !this.meant && views && e.code !== GONE) joins.lost++; this.wake() }
    ws.onerror = () => this.wake()
    const until = performance.now() + 10_000
    while (!views && performance.now() < until && !line.over) await this.news()
    joins.opening--
    if (views) { joins.took.push(performance.now() - line.start); return null }
    for (let i = 0; i < 4 && ws.readyState === WebSocket.CLOSING; i++) await this.news() // the code comes with the end of the line
    const why = line.failure()
    this.hangUp()
    return why
  }
  async join() {
    const start = performance.now()
    const tries: Failed[] = []
    for (let i = 0; i < 3; i++) {
      if (i) await pause(1000 * i)
      const why = await this.once()
      if (!why) {
        for (const one of tries) one.inAfter = performance.now() - start
        return
      }
      tries.push({ ...why, who: `${name(this.room.n)}, ${this.role === 'coach' ? 'coach' : `seat ${this.role}`}`, during: this.room.during, attempt: i + 1, inAfter: null })
      joins.failed.push(tries.at(-1)!)
    }
    throw new Fault('a screen could not join')
  }
  news() { return new Promise<void>((done) => { this.wake = done; setTimeout(done, 250) }) }
  say(msg: ClientMsg) {
    if (!this.open) return
    spent.messages++
    this.ws!.send(JSON.stringify(msg))
  }
  hangUp() {
    this.meant = true
    const old = this.ws
    this.ws = null
    old?.close()
  }
  /** Says it, and says it again after a lost line, until the room shows that it is done. */
  async until(done: (view: View) => boolean, what: string, msg?: ClientMsg, patience = PATIENCE, evenIfStopped = false) {
    const end = performance.now() + patience
    if (msg) this.say(msg)
    while (!this.view || !done(this.view)) {
      if (stopped && !evenIfStopped) throw new Fault('it was stopped')
      if (performance.now() > end) throw new Fault(what)
      if (this.open) await this.news()
      else {
        await this.join()
        if (msg && !done(this.view!)) this.say(msg)
      }
    }
  }
}

class Room implements Played {
  reveals = 0
  /** What this room is doing, for the list of failed joins. */
  during = 'the first join'
  readonly keys = new Map<string, Role[]>()
  readonly rounds: Sent[] = []
  readonly screens: Screen[]
  readonly waits: number[] = []
  readonly opened = performance.now()
  fault = ''
  /** From here on the coach only clears up, and the test is over. */
  removing = false
  scene: PublicScene | null = null
  constructor(readonly site: string, readonly n: number, readonly made: RoomCreated) {
    this.keys.set(made.coachToken, ['coach']).set(made.screenCode, []).set(made.roomId, [])
    for (const code of made.seatCodes) this.keys.set(code, ['coach'])
    this.screens = [new Screen(this, 'coach', { type: 'hello', token: made.coachToken }), ...SEATS.map((s) => new Screen(this, s, { type: 'hello', seatCode: made.seatCodes[s - 1]! }))]
  }
  get id() { return this.made.roomId }
  get coach() { return this.screens[0]! }
  get players() { return this.screens.slice(1) }
  get goals(): Goal[] { return [{ who: 'one', how: 'clear-with-ability', grade: this.n % 2 ? 'best' : 'fine' }] }

  /** The switch can move after we asked it, so each room is looked at too, before anybody draws. */
  onlyMadeUp() {
    const { view } = this.coach
    const known = new Set(MADE_UP.habits.map((h) => h.id))
    const habits = view?.phase === 'lobby' ? view.habits ?? [] : view?.phase === 'writing' ? [view.habit] : []
    if (!habits.length || !habits.every((h) => known.has(h.id)) || (view?.phase === 'writing' && view.scene.madeUp !== true)) throw new NotMadeUp()
  }

  async write(round: number) {
    const roundId = `round-${round}`
    this.during = `round ${round}`
    if (round === 1) await this.coach.until((v) => v.phase === 'writing', 'the coach could not pick a habit', { type: 'pick', habitId: MADE_UP.habits[0]!.id })
    else await this.coach.until((v) => v.phase === 'writing' && v.roundId === roundId, 'the next round did not open', { type: 'next', roundId: `round-${round - 1}` })
    this.onlyMadeUp()
    if (this.coach.view?.phase === 'writing') this.scene = this.coach.view.scene
    const wording = `${name(this.n)}, words ${round}. Somebody clear the low road first.`
    this.rounds.push({ wording, goals: this.goals, drafts: {} })
    await this.coach.until((v) => v.phase === 'coach-waiting' && v.round.id === roundId, 'the words were not sent', { type: 'seal', roundId, wording, goals: this.goals })
  }

  private arrow(seat: Seat, round: number, repeat = false): Draft {
    const me = this.scene!.players.find((p) => p.seat === seat)!
    return { path: [{ x: me.x, y: me.y }, { x: Number((me.x + 2 + mark(this.n, seat, round, repeat)).toFixed(5)), y: me.y }], leaveAt: 1, stamp: null, endLevel: me.level }
  }
  private drop(who: Role, round: number, when: string) { return DROPS.some((d) => d.room === this.n && d.round === round && d.who === who && d.when === when) }

  async draw(round: number, flooding: { over: Promise<void> | null }) {
    const roundId = `round-${round}`
    await Promise.all(this.players.map(async (phone, i) => {
      const seat = SEATS[i]!
      const flooder = this.n === FLOOD.room && seat === FLOOD.seat
      await phone.until((v) => v.phase === 'drawing' && v.round.id === roundId, 'a player did not get the words')
      if (flooder && flooding.over) { await flooding.over; await pause(2000) } // the room lets five messages a second through again
      else if (!flooder) await pause((alone ? ALONE_MS : DRAWING_MS)[round - 1]! * (((this.n * 7 + i * 5) % 16) / 16))
      if (this.drop(seat, round, 'before the lock')) { phone.hangUp(); await pause(1500) }
      const draft = this.arrow(seat, round)
      this.rounds[round - 1]!.drafts[seat] = draft
      const lock: ClientMsg = { type: 'lock', roundId, draft }
      if (this.drop(seat, round, 'during the lock')) { await phone.until(() => phone.open, 'a player could not come back'); phone.say(lock); phone.hangUp(); await pause(1000) }
      await phone.until((v) => (v.phase === 'drawing' && v.mine !== null) || v.phase === 'guessing', 'an arrow was not taken', lock)
      // One seat in every room sends a second arrow. The first must stay.
      if (seat === 5) phone.say({ type: 'lock', roundId, draft: this.arrow(seat, round, true) })
      await phone.until((v) => (v.phase === 'drawing' && v.myReason !== null) || v.phase === 'guessing', 'a reason was not taken', { type: 'reason', roundId, reason: REASON })
      if (phone.view?.phase === 'guessing') await phone.until((v) => v.phase === 'drawing', 'the guess could not be skipped', { type: 'skip-guess', roundId })
      if (flooder && !flooding.over) flooding.over = this.flood(phone, roundId)
    }))
    if (this.drop('coach', round, 'before the reveal')) { this.coach.hangUp(); await pause(500) }
    await this.coach.until((v) => v.phase === 'coach-waiting' && v.lockedCount === 5 && v.reasonCount === 5, 'the coach did not see five answers')
  }

  /** Every one is a new arrow for a seat that has locked, so none of them may ever count. */
  private async flood(phone: Screen, roundId: string) {
    const from = phone.heard.length
    const start = performance.now()
    for (let i = 0; i < FLOOD.messages; i++) {
      await pause(Math.max(0, start + (i * FLOOD.ms) / FLOOD.messages - performance.now()))
      if (stopped || !phone.open) break
      phone.say({ type: 'lock', roundId, draft: this.arrow(FLOOD.seat, 1, true) })
      flood.sent++
    }
    flood.ended = performance.now()
    await pause(1000)
    const pages = new Set<string>([`drawing ${roundId}`])
    for (const { text } of phone.heard.slice(from)) {
      const msg = JSON.parse(text) as ServerMsg
      if (msg.type === 'refused') { if (msg.field === 'message') flood.warned++; continue } // after any other refusal comes a page
      // A page that is new to this phone is the round going on, not an answer to the flood.
      const page = msg.type === 'view' ? `${msg.view.phase} ${'round' in msg.view ? msg.view.round.id : ''}` : ''
      if (page && !pages.has(page)) pages.add(page)
      else flood.answered++
    }
  }

  async reveal(round: number) {
    const roundId = `round-${round}`
    const away = this.players.filter((p) => this.drop(p.role, round, 'before the reveal'))
    for (const phone of away) phone.hangUp()
    this.reveals++
    this.during = `the reveal of round ${round}`
    const asked = performance.now()
    const shown = (v: View) => v.phase === 'revealed' && v.now.id === roundId
    await Promise.all(this.screens.map(async (screen) => {
      if (away.includes(screen)) await pause(1000)
      await screen.until(shown, 'a screen did not get the reveal', screen.role === 'coach' ? { type: 'reveal', roundId } : undefined)
      const first = screen.heard.find((h) => h.at >= asked && h.text.includes('"phase":"revealed"'))!
      if (!away.includes(screen)) this.waits.push(first.at - asked)
    }))
  }
  private last(): ClientMsg { return { type: 'finish', roundId: `round-${Math.max(1, this.rounds.length)}`, who: name(this.n), withWhat: 'a drone', when: 'first', skipIf: 'it is gone', leftOpen: true } }
  async finish() {
    await Promise.all(this.screens.map((s) => s.until((v) => v.phase === 'finished', 'a screen did not get the last line', s.role === 'coach' ? this.last() : undefined)))
  }

  /** Plays the coach to the end of whatever is left, then saves the room and deletes it, which is the only way to close one early. */
  async remove(): Promise<boolean> {
    this.removing = true
    this.during = 'clearing up'
    try {
      const end = performance.now() + 60_000
      const { coach } = this
      while (coach.view?.phase !== 'finished' && performance.now() < end) {
        if (!coach.open) await coach.join()
        const { view } = coach
        const step = (msg: ClientMsg) => coach.until((v) => v !== view, 'no answer', msg, 5000, true)
        if (view?.phase === 'lobby') await step({ type: 'pick', habitId: MADE_UP.habits[0]!.id })
        else if (view?.phase === 'writing') await step({ type: 'seal', roundId: view.roundId, wording: 'Clearing up.', goals: this.goals })
        else if (view?.phase === 'coach-waiting') {
          await pause(view.lockedCount === 5 ? 0 : Math.min(31_000, Math.max(0, Date.parse(view.revealFrom) - Date.now() + 500)))
          await step({ type: 'reveal', roundId: view.round.id })
        } else if (view?.phase === 'revealed') await step({ ...this.last(), roundId: view.now.id } as ClientMsg)
        else return false
      }
      const send = (path: string, method: string, key: string, body?: unknown) => {
        spent.http++
        return fetch(this.site + path, { method, headers: { authorization: `Bearer ${key}` }, redirect: 'error', signal: AbortSignal.timeout(PATIENCE), ...(body !== undefined && { body: JSON.stringify(body) }) })
      }
      const twice = async (work: () => Promise<Response>, good: number[]) => {
        for (let i = 0; ; i++) {
          const reply = await work().catch(() => null)
          if (reply && good.includes(reply.status)) return reply
          if (i) return null
          await pause(1000)
        }
      }
      const saved = await twice(() => send('/api/sessions', 'POST', this.made.coachToken, { roomId: this.made.roomId }), [201])
      if (!saved) return false
      spent.saves++
      const { id, deleteKey } = await saved.json() as SessionCreated
      if (!await twice(() => send(`/api/sessions/${id}`, 'DELETE', deleteKey), [204, 404])) return false
      // The room itself must be gone too, not only what was saved.
      const [link, line] = await Promise.all([send(`/api/sessions/${id}`, 'GET', deleteKey), closedForGood(this)])
      return link.status === 404 && line
    } catch { return false } finally {
      for (const screen of this.screens) screen.hangUp()
      spent.roomSeconds += (performance.now() - this.opened) / 1000
    }
  }
}

function closedForGood(room: Room): Promise<boolean> {
  spent.upgrades++
  return new Promise((done) => {
    const ws = new WebSocket(`${room.site.replace(/^http/, 'ws')}/api/rooms/${room.made.roomId}/socket`)
    const late = setTimeout(() => { done(false); ws.close() }, 5000)
    ws.onclose = (e) => { clearTimeout(late); done(e.code === GONE) }
  })
}

const flood = { sent: 0, warned: 0, answered: 0, ended: 0 }

async function open(site: string, n: number): Promise<Room> {
  spent.http++
  const reply = await fetch(site + '/api/rooms', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(PATIENCE) }).catch(() => null)
  if (reply?.status !== 201) throw new Fault('a room did not open')
  spent.rooms++
  return new Room(site, n, await reply.json() as RoomCreated)
}

async function main({ site, oneByOne = false, beside }: Options, say: (line: string) => void): Promise<number> {
  alone = oneByOne
  spent.http++
  const madeUp = await madeUpOnly(site).catch(() => null)
  if (!madeUp) { say(madeUp === null ? 'Refused to start: the site did not say which rounds it gives.' : 'Refused to start: match files are on for everyone.'); return 1 }
  const start = performance.now()
  const rooms: Room[] = []
  let missing = 0
  let other = false
  // Everybody does each step at once, and a room that fails leaves the others alone.
  const all = async (work: (room: Room) => Promise<void>, which = rooms) => {
    await Promise.all(which.filter((r) => !r.fault).map(async (room) => {
      try { await work(room) } catch (e) {
        if (e instanceof NotMadeUp) { other = true; stopped = true }
        room.fault = e instanceof Fault ? e.message : e instanceof NotMadeUp ? 'plays something that is not made up' : 'broke in a way this test does not know'
      }
    }))
  }
  const enter = async (room: Room) => {
    await room.coach.join()
    room.onlyMadeUp()
    await Promise.all(room.players.map(async (p, i) => { if (alone) await pause(i * SCAN_MS); await p.join() }))
  }
  const gone = new Map<Room, boolean>()
  /** One room from its first join to its delete, before the next one opens. */
  const wholeRoom = async (n: number) => {
    const room = await open(site, n).catch(() => null)
    if (!room) { missing++; return }
    rooms.push(room)
    const flooding: { over: Promise<void> | null } = { over: null }
    await all(async () => {
      await enter(room)
      for (const round of [1, 2]) { await room.write(round); await room.draw(round, flooding); await room.reveal(round) }
      await room.finish()
    }, [room])
    await flooding.over
    if (!other) gone.set(room, await room.remove())
  }
  const besides = lookBeside([{ label: 'a plain file of this site', url: `${site}/duck.svg` }, ...(beside ? [{ label: 'the other site', url: `${beside}/` }] : [])])
  const cap = setTimeout(() => { stopped = true }, alone ? LONGEST_ALONE : LONGEST)
  const interrupt = () => { stopped = true }
  process.on('SIGINT', interrupt)
  let duringFlood = 0
  try {
    // One room first. If it is not made up, no other room is opened.
    if (alone) for (let n = 1; n <= ROOMS && !stopped; n++) await wholeRoom(n)
    else {
      rooms.push(await open(site, 1).catch(() => { throw new Fault('the first room did not open') }))
      await all(enter)
    }
    if (!alone && !stopped && !rooms[0]!.fault) {
      const more = await Promise.allSettled(Array.from({ length: ROOMS - 1 }, (_, i) => open(site, i + 2)))
      for (const one of more) if (one.status === 'fulfilled') rooms.push(one.value); else missing++
      await all((room) => (room.n === 1 ? Promise.resolve() : enter(room)))
      const flooding: { over: Promise<void> | null } = { over: null }
      for (const round of [1, 2]) {
        await all((room) => room.write(round))
        await all((room) => room.draw(round, flooding))
        await all((room) => room.reveal(round))
        if (round === 1 && !flood.ended) duringFlood = rooms.filter((r) => !r.fault).length
      }
      await flooding.over
      await all((room) => room.finish())
    }
  } catch (e) {
    say(e instanceof Fault ? `Stopped: ${e.message}.` : 'Stopped: the test itself broke.')
    stopped = true
  }
  const took = performance.now() - start
  const network = besides() // asks nothing new from here on, and nobody waits for it until the rooms are gone
  const done = rooms.filter((r) => !r.fault)
  if (!other) await Promise.all(rooms.filter((room) => !gone.has(room)).map(async (room) => { gone.set(room, await room.remove()) }))
  if (other) for (const room of rooms) for (const screen of room.screens) screen.hangUp()
  const left = rooms.length - [...gone.values()].filter(Boolean).length
  clearTimeout(cap)
  process.off('SIGINT', interrupt)

  const faults = audit(rooms)
  const refusedTo = (screen: Screen) => screen.heard.filter((h) => h.text.startsWith('{"type":"refused"')).length
  const flooder = rooms.find((r) => r.n === FLOOD.room)?.players[FLOOD.seat - 1]
  const refused = rooms.flatMap((r) => r.screens).reduce((sum, s) => sum + refusedTo(s), 0)
  const byFlood = flooder ? refusedTo(flooder) : 0
  const waits = done.flatMap((r) => r.waits).sort((a, b) => a - b)
  const ms = (n: number | undefined) => (n === undefined ? 'not measured' : `${Math.round(n)} ms`)

  for (const room of rooms) if (room.fault) say(`${name(room.n)} stopped: ${room.fault}.`)
  for (const fault of faults) say(`${fault}.`)
  say(`Rooms that finished two rounds: ${done.length} of ${ROOMS}, in ${(took / 1000).toFixed(0)} seconds.`)
  say(`Slowest reveal: ${ms(waits.at(-1))}. Half took ${ms(waits[Math.floor(waits.length / 2)])} or less. ${waits.length} measured, ${alone ? 'one room at a time' : `all ${done.length} rooms at the same moment`}.`)
  say(`Failed joins: ${joins.failed.length} of ${joins.asked}, with ${DROPS.length} planned drops. Other lines lost: ${joins.lost}. Rooms that did not open: ${missing}.`)
  for (const line of tellFailed(joins.failed)) say(line)
  const worked = joins.took.sort((a, b) => a - b)
  say(`Joins that worked: half took ${ms(worked[Math.floor(worked.length / 2)])} or less, the slowest ${ms(worked.at(-1))}. ${worked.filter((t) => t > PAGE_WAITS).length} took over ${PAGE_WAITS / 1000} s, when our page would hang up and try again. At most ${joins.mostAtOnce} were opening at once.`)
  const { seen, stalled } = await network
  for (const one of seen) say(`Meanwhile, ${one.label}, once a second on a new connection: ${one.failed} of ${one.asked} failed${one.why.length ? ` (${one.why.join(', ')})` : ''}, slowest ${ms(one.slowest)}.`)
  say(`The longest this script itself stood still: ${ms(stalled)}.`)
  say(`Refused messages: ${refused}, of which ${byFlood} to the player who sent too many.`)
  say(`That player sent ${flood.sent} in ${FLOOD.ms / 1000} seconds: ${flood.answered} were answered, ${flood.warned} were told to wait, and ${flood.sent - flood.answered - flood.warned} got no answer.${alone ? '' : ` ${duringFlood} rooms showed round 1 before it ended.`}`)
  say('Most it can have used of one free day:')
  for (const { label, used, limit, percent } of freeShare(spent)) say(`  ${percent}% of ${label} (${used} of ${limit})`)
  say(left ? `Not cleaned up: ${left} rooms. Each empties itself a day after it opened.` : `Cleaned up: all ${rooms.length} rooms are gone.`)
  const good = done.length === ROOMS && !faults.length && !joins.failed.length && !joins.lost && refused === byFlood && !left && flood.sent === FLOOD.messages && flood.warned > 0 && (alone || duringFlood === ROOMS)
  say(good ? 'room crowd ok' : 'room crowd failed')
  return good ? 0 : 1
}

if (import.meta.main) {
  const asked = options(process.argv.slice(2))
  if (typeof asked === 'string') {
    console.log(asked === 'address' ? 'Refused to start: give one address after --site.' : 'Refused to start: an address is not on this computer. Ask Stephen first, then add --stephen-agreed.')
    process.exitCode = 1
  } else {
    try { process.exitCode = await main(asked, console.log) } catch { console.log('room crowd failed'); process.exitCode = 1 }
    await pause(300) // Node on Windows can crash when it leaves while lines are closing
    process.exit()
  }
}
