// Plays rooms in memory with the real rules and the real views, then breaks what one screen heard. The audit must find each fault.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import type { ClientMsg, Seat } from '@duck/contracts'
import { sealBytes } from '@duck/contracts/seal'
import { expect, it } from 'vitest'
import { MADE_UP } from '../server/src/rounds.ts'
import { apply, newRoom, type RoomState } from '../server/src/rules.ts'
import { viewFor } from '../server/src/view.ts'
import { REASON, SEATS, audit, freeShare, mark, name, type Heard, type Played, type Role } from './crowd_audit.ts'
import { madeUpOnly } from './made_up_only.ts'
import { options } from './room_crowd.ts'
import { address } from './walk_live.ts'

const key = (room: number, what: string) => `${room}${what}`.padEnd(22, 'x')

function play(n: number): Played {
  const id = key(n, 'id')
  let state: RoomState = newRoom(id, SEATS.map((s) => key(n, `code${s}`)))
  let clock = Date.UTC(2030, 0, 1)
  let reveals = 0
  let salts = 0
  const screens = (['coach', ...SEATS] as Role[]).map((role) => ({ role, heard: [] as Heard[] }))
  const keys = new Map<string, Role[]>([[id, []], ...screens.map(({ role }): [string, Role[]] => [key(n, `token${role}`), [role]]), ...SEATS.map((s): [string, Role[]] => [key(n, `code${s}`), ['coach']])])
  const rounds: Played['rounds'] = []
  const show = () => { for (const { role, heard } of screens) heard.push({ at: clock, reveals, text: JSON.stringify({ type: 'view', view: viewFor(role, state, MADE_UP) }) }) }
  const say = (role: Role, msg: ClientMsg) => {
    if (msg.type === 'reveal') reveals++
    const step = apply(state, role, msg, {
      now: clock += 1000, salt: () => key(n, `salt${++salts}`), rounds: MADE_UP,
      seal: (...parts) => createHash('sha256').update(sealBytes(...parts)).digest('hex'),
    })
    if ('refused' in step) throw new Error(step.refused.why)
    state = step.state
    show()
  }
  for (const { role, heard } of screens) heard.push({ at: clock, reveals, text: JSON.stringify({ type: 'welcome', role, token: key(n, `token${role}`) }) })
  show()
  for (const round of [1, 2]) {
    const roundId = `round-${round}`
    say('coach', round === 1 ? { type: 'pick', habitId: MADE_UP.habits[0]!.id } : { type: 'next', roundId: 'round-1' })
    const wording = `${name(n)}, words ${round}. Somebody clear the low road first.`
    const goals = [{ who: 'one', how: 'clear-with-ability', grade: 'best' } as const]
    const drafts: Played['rounds'][number]['drafts'] = {}
    rounds.push({ wording, goals, drafts })
    say('coach', { type: 'seal', roundId, wording, goals })
    for (const seat of SEATS) {
      const me = state.now.record!.scene.players.find((p) => p.seat === seat)!
      const arrow = (again: boolean) => ({ path: [{ x: me.x, y: me.y }, { x: Number((me.x + 2 + mark(n, seat, round, again)).toFixed(5)), y: me.y }], leaveAt: 1, stamp: null, endLevel: me.level })
      drafts[seat] = arrow(false)
      for (const again of [false, true]) say(seat, { type: 'lock', roundId, draft: arrow(again) })
      say(seat, { type: 'reason', roundId, reason: REASON })
      say(seat, { type: 'skip-guess', roundId })
    }
    say('coach', { type: 'reveal', roundId })
  }
  say('coach', { type: 'finish', roundId: 'round-2', who: name(n), withWhat: 'a drone', when: 'first', skipIf: 'it is gone', leftOpen: true })
  return { n, id, screens, rounds, keys, fault: '' }
}
const tables = () => [play(3), play(12)]
/** The first thing this screen of room 3 heard that fits, changed. */
function change(rooms: Played[], role: Role, fits: (text: string) => boolean, to: (text: string) => string) {
  const one = rooms[0]!.screens.find((s) => s.role === role)!.heard.find((h) => fits(h.text))!
  const text = to(one.text)
  expect(text).not.toBe(one.text)
  one.text = text
}
const has = (phase: string) => (text: string) => text.includes(`"phase":"${phase}"`)
const edit = (work: (view: never) => void) => (text: string) => { const msg = JSON.parse(text); work(msg.view as never); return JSON.stringify(msg) }
type Now = { now: { answers: { seat: Seat; path: { x: number }[] }[]; reasons: unknown[]; goals: unknown[]; salt: string } }

it('rooms that keep every rule have no faults', () => { expect(audit(tables())).toEqual([]) })

it.each<[string, (rooms: Played[]) => void, string]>([
  ['another room\'s arrow', (r) => change(r, 2, has('drawing'), (t) => t.replace('"mine":null', `"mine":{"path":[{"x":${22 + mark(12, 2, 1)},"y":47}],"leaveAt":1,"stamp":null,"endLevel":0,"seat":2,"roundId":"round-1"}`)), 'Room 03 saw an arrow from another room'],
  ['another room\'s words', (r) => change(r, 2, has('drawing'), (t) => t.replace('Room 03', 'Room 12')), 'Room 03 saw words from another room'],
  ['another room\'s key', (r) => change(r, 2, () => true, (t) => t.replace(key(3, 'token2'), key(12, 'token2'))), 'Room 03 saw a key from another room'],
  ['another seat\'s key', (r) => change(r, 2, () => true, (t) => t.replace(key(3, 'token2'), key(3, 'token4'))), 'Room 03 showed a key to the wrong screen'],
  ['another seat\'s arrow, early', (r) => change(r, 2, has('drawing'), (t) => t.replace('"mine":null', `"mine":{"path":[{"x":${22 + mark(3, 1, 1)},"y":47}],"leaveAt":1,"stamp":null,"endLevel":0,"seat":2,"roundId":"round-1"}`)), 'Room 03 showed an arrow before the reveal'],
  ['a reveal nobody asked for', (r) => { r[0]!.screens[2]!.heard.find((h) => has('revealed')(h.text))!.reveals = 0 }, 'Room 03 revealed a round before the coach asked'],
  ['the secret of the seal, early', (r) => change(r, 4, has('drawing'), (t) => t.replace(/"sealHash":"\w+"/, `"sealHash":"${key(3, 'salt1')}"`)), 'Room 03 showed the secret of the seal before the reveal'],
  ['the coach\'s page on a phone', (r) => { const [coach, one] = r[0]!.screens; one!.heard.push(coach!.heard.find((h) => has('coach-waiting')(h.text))!) }, 'Room 03 showed a player the page of the coach'],
  ['a field nobody agreed on', (r) => change(r, 1, has('waiting-for-coach'), edit((v: { locked?: number }) => { v.locked = 3 })), 'Room 03 sent a message that breaks the contract'],
  ['the second arrow counted', (r) => change(r, 5, has('revealed'), edit((v: Now) => { v.now.answers[4]!.path[1]!.x += 0.00002 })), 'Room 03 showed an arrow that came second'],
  ['an answer missing', (r) => change(r, 5, has('revealed'), edit((v: Now) => { v.now.answers.pop() })), 'Room 03 did not count each of the five answers once'],
  ['an answer twice', (r) => change(r, 5, has('revealed'), edit((v: Now) => { v.now.answers[4] = v.now.answers[3]! })), 'Room 03 did not count each of the five answers once'],
  ['a reason missing', (r) => change(r, 5, has('revealed'), edit((v: Now) => { v.now.reasons.pop() })), 'Room 03 did not count each reason once'],
  ['another marked answer', (r) => change(r, 5, has('revealed'), edit((v: Now) => { v.now.goals = [{ who: 'any', how: 'ignore', grade: 'fine' }] })), 'Room 03 changed the words or the answers the coach marked'],
  ['a different reveal on one screen', (r) => change(r, 5, has('revealed'), (t) => t.replace('"kind":"first"', '"kind":"new-words"')), 'Room 03 showed two screens a different reveal'],
  ['a screen that never got a reveal', (r) => { const one = r[0]!.screens[3]!; one.heard.splice(0, one.heard.length, ...one.heard.filter((h) => !has('revealed')(h.text))) }, 'Room 03 left a screen without a reveal'],
  ['a screen missing', (r) => { (r[0]!.screens as unknown[]).pop() }, 'Room 03 did not have six screens'],
])('finds %s', (_, plant, fault) => {
  const rooms = tables()
  plant(rooms)
  const found = audit(rooms)
  expect(found).toContain(fault)
  expect(found.every((f) => f.startsWith('Room 03 '))).toBe(true)
})

it('a room that stopped half way is not blamed for what is missing, and still may not leak', () => {
  const rooms = tables()
  rooms[0]!.fault = 'an arrow was not taken'
  for (const screen of rooms[0]!.screens) screen.heard.splice(9)
  expect(audit(rooms)).toEqual([])
  const [coach, one] = rooms[0]!.screens
  one!.heard.push(coach!.heard.find((h) => has('coach-waiting')(h.text))!, { ...rooms[1]!.screens[1]!.heard.find((h) => has('revealed')(h.text))!, reveals: 0 })
  expect(audit(rooms)).toEqual(expect.arrayContaining(['Room 03 showed a player the page of the coach', 'Room 03 saw an arrow from another room', 'Room 03 revealed a round before the coach asked']))
})

it('counts the most it can have used of a free day', () => {
  const shares = freeShare({ http: 100, rooms: 20, upgrades: 120, messages: 1000, saves: 20, roomSeconds: 400 })
  expect(shares.map((s) => [s.label, s.used, s.percent])).toEqual([
    ['rows the rooms wrote', 2120, 2.1], ['requests to the rooms', 1220, 1.2], ['rows the database wrote', 400, 0.4],
    ['room time in GB-seconds', 52, 0.4], ['requests to our code', 220, 0.2],
  ])
})

it('plays when a normal visitor gets made-up rounds, skips when everyone gets match files, and fails when the site does not say', async () => {
  const site = (reply: () => Response) => madeUpOnly('https://duck.example', async () => reply())
  expect(await site(() => Response.json({ address: null }))).toBe(true) // the switch on made-up, and on judges
  expect(await site(() => Response.json({ address: '/solo/v1/' }))).toBe(false)
  for (const reply of [
    () => Response.json({}), () => Response.json(null), () => Response.json({ address: null }, { status: 503 }), () => Response.json({ address: '/solo/v1/' }, { status: 503 }),
    () => Response.json({ address: '' }), () => Response.json({ address: 'https://other.example/' }), () => Response.json({ address: '/solo/v1/', judge: true }),
    () => new Response('<!doctype html>'), () => { throw new Error('silence') },
  ]) await expect(site(reply)).rejects.toThrow()
})

it('asks as a normal visitor, without a key or a cookie, and neither script takes the judge link', async () => {
  const asked: [unknown, RequestInit | undefined][] = []
  await madeUpOnly('https://duck.example', async (url, init) => { asked.push([url, init]); return Response.json({ address: null }) })
  expect(asked).toHaveLength(1)
  expect(asked[0]![0]).toBe('https://duck.example/solo/now')
  expect(asked[0]![1]).toMatchObject({ credentials: 'omit', redirect: 'error' })
  expect(asked[0]![1]).not.toHaveProperty('headers')
  const link = 'https://duck.example/solo/judge/' + 'a'.repeat(22)
  expect([options(['--site', link, '--stephen-agreed']), address([link])]).toEqual(['address', null])
})

it('takes one address, and asks for agreement before it leaves this computer', () => {
  expect(options(['--site', 'http://127.0.0.1:4391'])).toEqual({ site: 'http://127.0.0.1:4391' })
  expect(options(['--', '--site', 'https://duck.example', '--stephen-agreed'])).toEqual({ site: 'https://duck.example' })
  expect(options(['--site', 'https://duck.example'])).toBe('agreement')
  expect(options(['--site', 'https://duck.example', '--one-at-a-time', '--beside', 'https://other.example'])).toBe('agreement')
  expect(options(['--one-at-a-time', '--site', 'https://duck.example', '--beside', 'https://other.example', '--stephen-agreed'])).toEqual({ site: 'https://duck.example', oneByOne: true, beside: 'https://other.example' })
  // The other site needs the same agreement, also when the rooms are on this computer.
  const local = ['--site', 'http://127.0.0.1:4391', '--beside']
  expect(options([...local, 'https://other.example'])).toBe('agreement')
  expect(options([...local, 'https://other.example', '--stephen-agreed'])).toEqual({ site: 'http://127.0.0.1:4391', beside: 'https://other.example' })
  expect(options([...local, 'http://127.0.0.1:4392'])).toEqual({ site: 'http://127.0.0.1:4391', beside: 'http://127.0.0.1:4392' })
  for (const beside of [[], ['nonsense'], ['https://other.example/x#KEY']]) expect(options(['--site', 'https://duck.example', '--stephen-agreed', '--beside', ...beside])).toBe('address')
  for (const args of [[], ['--site'], ['https://duck.example'], ['--site', 'https://duck.example/room#KEY', '--stephen-agreed']]) expect(options(args)).toBe('address')
  for (const address of ['https://duck.example/room#PRIVATE', 'https://private.example']) {
    const run = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/room_crowd.ts', '--site', address], { encoding: 'utf8' })
    expect([run.status, /private/i.test(run.stdout + run.stderr)]).toEqual([1, false])
    expect(run.stdout).toMatch(/^Refused to start: /)
  }
})
