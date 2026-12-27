// Plays the steps of Room.tla on the real rules and view, and says which of the four rules broke.
import type { ClientMsg, Role, Seat } from '@duck/contracts'
import { MADE_UP } from '../server/src/rounds.ts'
import { SEATS, apply, newRoom, sceneOf, type RoomState, type Tools } from '../server/src/rules.ts'
import { viewFor } from '../server/src/view.ts'

export type Event = { step: string; seat: number; try: number; drawnFor: number }
export type Rule = 'NoEarlyLeak' | 'AnswerKeepsItsWording' | 'OneAnswerPerSeat' | 'NeverStuck'
/** The parts of a room that a fault can be planted in. */
export type Kit = { apply: typeof apply; view: typeof viewFor }
export const REAL: Kit = { apply, view: viewFor }

const SCREENS: Role[] = ['coach', 'screen', ...SEATS]
const GOALS = [{ who: 'any', how: 'ignore', grade: 'best' }] as const
const numberOf = (roundId: string) => Number(roundId.split('-')[1])
/** Each arrow says who drew it, for which words, and which try it was, all in where it ends. */
const tag = (seat: number, drawnFor: number, attempt: number) => seat * 100 + drawnFor * 10 + attempt
const drew = (x: number, startX: number) => { const n = Math.round((x - startX - 2) * 10_000); return { seat: Math.floor(n / 100), drawnFor: Math.floor(n / 10) % 10 } }

export function start(): RoomState {
  const picked = apply(newRoom('room', ['a', 'b', 'c', 'd', 'e']), 'coach', { type: 'pick', habitId: MADE_UP.habits[0]!.id }, tools(0))
  if ('refused' in picked) throw new Error(picked.refused.why)
  return picked.state
}
const tools = (now: number): Tools => ({ now, salt: () => 'salt', seal: () => 'hash', rounds: MADE_UP })

export function play(events: Event[], kit: Kit = REAL): { broken: Set<Rule>; state: RoomState; taken: number } {
  const broken = new Set<Rule>()
  let state = start()
  let clock = 0
  let taken = 0
  const send = (role: Role, msg: ClientMsg) => {
    const step = kit.apply(state, role, msg, tools(clock))
    if ('refused' in step) return
    if (msg.type === 'lock') {
      // The very same object means the room kept the first answer. An equal copy means it took the arrow twice.
      const before = state.now.answers.find((a) => a.seat === role)
      const after = step.state.now.answers.find((a) => a.seat === role)
      if (before !== after) taken++
      if (before && before !== after) broken.add('OneAnswerPerSeat')
    }
    state = step.state
  }
  let looked: RoomState | null = null
  const look = () => {
    if (state === looked) return // a view depends only on the state, so nothing new can be seen
    looked = state
    const scene = sceneOf(state, MADE_UP).scene
    const startOf = (seat: Seat) => scene.players.find((p) => p.seat === seat)!.x
    for (const a of state.now.answers) if (drew(a.path[1]!.x, startOf(a.seat)).drawnFor !== numberOf(state.now.id)) broken.add('AnswerKeepsItsWording')
    if (state.phase !== 'drawing') return
    for (const role of SCREENS) {
      const text = JSON.stringify(kit.view(role, state, MADE_UP))
      for (const a of state.now.answers) if (a.seat !== role && text.includes(`"x":${a.path[1]!.x}`)) broken.add('NoEarlyLeak')
    }
  }
  const roundId = () => state.now.id
  for (const e of events) {
    clock += 1
    if (e.step === 'Seal') send('coach', { type: 'seal', roundId: roundId(), wording: 'Go now.', goals: [...GOALS] })
    if (e.step === 'Reveal') send('coach', { type: 'reveal', roundId: roundId() })
    if (e.step === 'NextRound') send('coach', { type: 'next', roundId: roundId() })
    if (e.step === 'Finish') send('coach', { type: 'finish', roundId: roundId(), who: '', withWhat: '', when: '', skipIf: '', leftOpen: true })
    if (e.step === 'Wait') clock += 30_000
    if (e.step === 'Arrive') {
      // The phone starts from its dot in the round on screen now, so only the round's name can give a late arrow away.
      const me = sceneOf(state, MADE_UP).scene.players.find((p) => p.seat === e.seat)!
      const x = +(me.x + 2 + tag(e.seat, e.drawnFor, e.try) / 10_000).toFixed(4)
      send(e.seat as Seat, { type: 'lock', roundId: `round-${e.drawnFor}`, draft: { path: [{ x: me.x, y: me.y }, { x, y: me.y }], leaveAt: 0, stamp: null, endLevel: me.level } })
    }
    look()
  }
  // Rule 4: from here, with no player doing anything more, the coach and the clock can reach the end.
  const kept = { state, clock }
  for (let i = 0; i < 4 && state.phase !== 'finished'; i++) {
    if (state.phase === 'writing') send('coach', { type: 'seal', roundId: roundId(), wording: 'Go now.', goals: [...GOALS] })
    clock += 30_000
    send('coach', { type: 'reveal', roundId: roundId() })
    send('coach', { type: 'finish', roundId: roundId(), who: '', withWhat: '', when: '', skipIf: '', leftOpen: true })
  }
  if (state.phase !== 'finished') broken.add('NeverStuck')
  return { broken, state: kept.state, taken }
}

/** The same four faults as in Room.tla, planted in the real code. */
export const BROKEN: Record<string, Kit> = {
  'early-send': { ...REAL, view: (role, state, rounds) => {
    const view = viewFor(role, state, rounds)
    return view.phase === 'drawing' ? { ...view, mine: state.now.answers[0] ?? null } : view
  } },
  'late-answer': { ...REAL, apply: (state, role, msg, t) => apply(state, role, msg.type === 'lock' ? { ...msg, roundId: state.now.id } : msg, t) },
  'second-answer': { ...REAL, apply: (state, role, msg, t) => {
    if (msg.type !== 'lock' || state.phase !== 'drawing') return apply(state, role, msg, t)
    return apply({ ...state, now: { ...state.now, answers: state.now.answers.filter((a) => a.seat !== role) } }, role, msg, t)
  } },
  'no-timeout': { ...REAL, apply: (state, role, msg, t) => apply(state, role, msg, msg.type === 'reveal' ? { ...t, now: 0 } : t) },
}
