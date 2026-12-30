// Reads everything the screens of many rooms heard and says what went wrong. `room_crowd.ts` plays the rooms.
// Every fault is a fixed sentence with a room number, so no key, code or address can reach the terminal.
import { createHash } from 'node:crypto'
import type { Draft, Goal, Reason, Seat, ServerMsg, Shown } from '@duck/contracts'
import { parseServerMsg } from '@duck/contracts/parse'
import { sealBytes } from '@duck/contracts/seal'

export type Role = 'coach' | Seat
/** `reveals` is how many reveals the coach of this room had asked for when the message arrived. */
export type Heard = { at: number; reveals: number; text: string }
export type Listener = { role: Role; heard: Heard[] }
/** One round as it was sent: the words, the marked answers and the first arrow of each seat. */
export type Sent = { wording: string; goals: Goal[]; drafts: Partial<Record<Seat, Draft>> }
export type Played = {
  n: number; id: string; screens: Listener[]; rounds: Sent[]
  /** Each key, and the only screens that may ever hear it. */
  keys: Map<string, Role[]>
  /** Why this room stopped half way, or empty. What its screens saw until then must still keep every secret. */
  fault: string
}

export const SEATS: Seat[] = [1, 2, 3, 4, 5]
export const REASON: Reason = { word: 'clear', basis: 'chose-it' }
const two = (n: number) => String(n).padStart(2, '0')
export const name = (room: number) => `Room ${two(room)}`

/** Every arrow ends on its own number, which says the room, the seat, the round and whether it is the first arrow or a repeat. So a leaked one is known in plain text. */
export const mark = (room: number, seat: Seat, round: number, repeat = false) => Number(`0.${two(room)}${seat}${round}${repeat ? 9 : 7}`)
const MARKS = /"x":\d+\.(\d\d)([1-5])(\d)([79])(?!\d)/g

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/** One order of fields, because the room adds the seat and the round to what was sent. */
const drawn = ({ path, leaveAt, stamp, endLevel }: Draft) => ({ path, leaveAt, stamp, endLevel })

function checkRound(room: Played, n: number, shown: Shown): string[] {
  const sent = room.rounds[n - 1]
  if (!sent) return ['showed a round that nobody played']
  const faults: string[] = []
  const seats = shown.answers.map((a) => a.seat)
  if (!same(seats, SEATS) || !shown.seats.every((s) => s.state === 'answered')) faults.push('did not count each of the five answers once')
  else if (!shown.answers.every((a) => a.roundId === shown.id && same(drawn(a), sent.drafts[a.seat]))) faults.push('did not keep the first arrow of every seat')
  if (!same(shown.reasons, SEATS.map((seat) => ({ seat, reason: REASON })))) faults.push('did not count each reason once')
  const seal = createHash('sha256').update(sealBytes(room.id, shown.id, sent.wording, sent.goals, shown.salt)).digest('hex')
  if (shown.wording !== sent.wording || !same(shown.goals, sent.goals) || shown.sealHash !== seal) faults.push('changed the words or the answers the coach marked')
  return faults
}

const roundNumber = (id: string) => Number(/^round-(\d)$/.exec(id)?.[1] ?? NaN)

export function audit(rooms: Played[]): string[] {
  const faults = new Set<string>()
  const owner = new Map<string, { room: Played; who: Role[] }>()
  for (const room of rooms) for (const [key, who] of room.keys) owner.set(key, { room, who })

  for (const room of rooms) {
    const say = (what: string) => faults.add(`${name(room.n)} ${what}`)
    const salts = new Map<string, number>()
    const reveals = new Map<number, string>()
    for (const { role, heard } of room.screens) {
      const seen = new Set<number>()
      for (const { text, reveals: asked } of heard) {
        // Plain text first, so a leak is found wherever it hides.
        for (const [, n, seat, round, kind] of text.matchAll(MARKS)) {
          if (Number(n) !== room.n) say('saw an arrow from another room')
          else if (kind === '9') say('showed an arrow that came second')
          else if (Number(round) > asked && Number(seat) !== role) say('showed an arrow before the reveal')
        }
        for (const [, n] of text.matchAll(/Room (\d\d)/g)) if (Number(n) !== room.n) say('saw words from another room')
        for (const [key] of text.matchAll(/[\w-]{22,}/g)) {
          const own = owner.get(key)
          if (own && own.room !== room) say('saw a key from another room')
          else if (own && !own.who.includes(role)) say('showed a key to the wrong screen')
        }

        let msg: ServerMsg
        try { msg = parseServerMsg(JSON.parse(text)) } catch { say('sent a message that breaks the contract'); continue }
        if (msg.type === 'welcome' && msg.role !== role) say('gave a screen the wrong seat')
        if (msg.type !== 'view') continue
        const { view } = msg
        if (view.phase === 'lobby' && role !== 'coach' && (view.habits || view.seats.some((s) => s.code))) say('showed a player the lobby of the coach')
        if ((view.phase === 'coach-waiting' || view.phase === 'writing') && role !== 'coach') say('showed a player the page of the coach')
        if (view.phase === 'drawing' && view.mine && view.mine.seat !== role) say('showed an arrow before the reveal')
        if (view.phase === 'finished' && !room.fault && asked < room.rounds.length) say('ended before the last reveal')
        if (view.phase !== 'revealed') continue
        const n = roundNumber(view.now.id)
        if (!(n <= asked)) say('revealed a round before the coach asked')
        seen.add(n)
        salts.set(view.now.salt, n)
        if (room.fault) continue
        for (const fault of checkRound(room, n, view.now)) say(fault)
        if (n > 1 && (!view.before || checkRound(room, n - 1, view.before).length)) say('changed the round before')
        const first = reveals.get(n) ?? JSON.stringify(view)
        reveals.set(n, first)
        if (first !== JSON.stringify(view)) say('showed two screens a different reveal')
      }
      if (!room.fault && seen.size !== room.rounds.length) say('left a screen without a reveal')
    }
    if (room.screens.length !== 6) say('did not have six screens')
    // The secret of the seal is only known once it was shown, so this looks back.
    for (const { heard } of room.screens) for (const { text, reveals: asked } of heard) {
      for (const [salt, n] of salts) if (n > asked && text.includes(salt)) say('showed the secret of the seal before the reveal')
    }
  }
  return [...faults].sort()
}

/** What everybody sent. `messages` leaves out nothing, so every number below is the most it can have been. */
export type Spent = { http: number; rooms: number; upgrades: number; messages: number; saves: number; roomSeconds: number }
/** Cloudflare's free plan for one day, read on December 29, 2026. Each share is the most this run can have used. */
export function freeShare({ http, rooms, upgrades, messages, saves, roomSeconds }: Spent) {
  const share = (label: string, used: number, limit: number) => ({ label, used: Math.ceil(used), limit, percent: Math.round((used / limit) * 1000) / 10 })
  return [
    share('requests to our code', http + upgrades, 100_000),
    // Opening, each line, each message, one save and one delete, and two alarms a room. Cloudflare bills 20 messages as one, but does not say if the free limit does too.
    share('requests to the rooms', rooms * 3 + upgrades + messages + saves * 2, 100_000),
    // One row for the room and one for its alarm, each time it saves.
    share('rows the rooms wrote', (rooms + messages + saves * 2) * 2, 100_000),
    // A session, two rounds and the note of its delete, with their indexes, written and deleted.
    share('rows the database wrote', saves * 20, 100_000),
    share('room time in GB-seconds', roomSeconds * 0.128, 13_000),
  ].sort((a, b) => b.percent - a.percent)
}
