import type { Answer, ClientMsg, Draft, Role, RoomCreated, Seat, Shown, View } from '@duck/contracts'
import { parseServerMsg } from '@duck/contracts/parse'
import { sample } from '../sample.ts'
import { placesFor } from '../ground.ts'
import { ANSWER_MS } from '../net/dial.ts'
import { requestLiveTicket } from './liveTicket.ts'
import { pathsIn, samePath, seatPaths } from './seatPaths.ts'
import { SEATS } from './setup.ts'

export type PeekScreen = { role: Role; paths: Pick<Answer, 'seat' | 'path'>[] }
export const screenName = (role: Role) => role === 'coach' ? 'Coach' : role === 'screen' ? 'Big screen' : 'Seat ' + role

export type PeekState = {
  next?: { label: string; run: () => void }
  tries?: { label: string; run: () => void; said?: string; raw?: string; last?: boolean }[]
  busy?: boolean
  locked: Seat[]
  tried: number
  early?: number
  found?: number
  screens?: PeekScreen[]
  shown?: Shown
  error?: string
}

const unavailable = 'We could not reach the practice room.'
const incomplete = 'We could not check this reply.'
const you = 5

function safeReply(raw: unknown) {
  return JSON.stringify(raw, (key, value) => /token|key|code|roomId|salt/i.test(key) ? undefined : value, 2)
    .replace(/[\w-]{22,}/g, '[hidden]')
}

export function peekRoom(update: (state: PeekState) => void) {
  const cancel = new AbortController()
  const lines: WebSocket[] = []
  let state: PeekState = { locked: [], tried: 0 }
  let timer: ReturnType<typeof setTimeout>
  const send = (change: Partial<PeekState>) => {
    state = { ...state, ...change }
    update(state)
  }
  function close() {
    clearTimeout(timer)
    cancel.abort()
    for (const line of lines) line.close()
  }
  function stop(error = unavailable) {
    if (cancel.signal.aborted) return
    close()
    send({ error, busy: false, next: undefined, tries: state.tries?.filter(t => t.said) })
  }
  /** Every step of the setup gets its own time, so a slow room that keeps answering is not dropped. */
  function restart() {
    clearTimeout(timer)
    if (!cancel.signal.aborted) timer = setTimeout(() => stop(), ANSWER_MS)
  }
  function wait() {
    restart()
    send({ busy: true })
  }
  function start(ticket: RoomCreated) {
    if (cancel.signal.aborted) return
    const { roomId, coachToken, seatCodes, screenCode } = ticket
    const address = '/api/rooms/' + roomId
    const roles: Role[] = ['coach', ...SEATS, 'screen']
    const sockets = new Map<Role, WebSocket>()
    const pictures = new Map<Role, PeekScreen>()
    const arrows: (Draft & { seat: Seat })[] = []
    const first = new Map<Seat, Answer>()
    const revealed = new Map<Role, Shown>()
    let second: Draft
    let roundId = ''
    let sceneId = ''
    let returnKey = ''
    let revealing = false
    let current = -1
    let checking: 3 | 5 | undefined
    let refusal: unknown

    function dial() {
      const line = new WebSocket(location.origin.replace(/^http/, 'ws') + address + '/socket')
      lines.push(line)
      return line
    }
    const say = (role: Role, msg: unknown) => sockets.get(role)!.send(JSON.stringify(msg))
    const joinSeat = (seat: Seat) => join(seat, { type: 'hello', seatCode: seatCodes[seat - 1]! })
    function lock(seat: Seat) {
      const { seat: _seat, ...draft } = arrows[seat - 1]!
      say(seat, { type: 'lock', roundId, draft })
    }
    const screens = () => roles.flatMap(role => pictures.get(role) ?? [])

    function leak(role: Role, seats: number[], raw: unknown) {
      const reply = { said: 'An arrow came back.', raw: safeReply(raw) }
      const tries = current < 0 ? [...(state.tries ?? []), { label: screenName(role), run() {}, ...reply }]
        : state.tries?.map((t, i) => i === current ? { ...t, ...reply } : t)
      send({ screens: screens(), early: seats.length, tried: state.tried + 1, tries })
      const from = seats.map(s => 'seat ' + s).join(', ')
      const count = seats.length === 1 ? '1 other arrow' : seats.length + ' other arrows'
      stop(role === you ? 'You saw ' + count + ' before the reveal! From ' + from + '.'
        : screenName(role) + ' got an arrow from ' + from + ' before the reveal!')
    }

    // Read every socket before parsing. The normal dialer discards unknown fields.
    function join(role: Role, hello: ClientMsg) {
      const line = dial()
      sockets.set(role, line)
      let welcomed = false
      const active = () => !cancel.signal.aborted && sockets.get(role) === line
      line.onopen = () => { if (active()) say(role, hello) }
      line.onclose = () => { if (active()) stop() }
      line.onmessage = ({ data }) => {
        if (!active()) return
        try {
          const raw: unknown = JSON.parse(data)
          if (arrows.length) {
            const paths = pathsIn([raw], arrows)
            pictures.set(role, { role, paths })
            const others = paths.filter(p => p.seat !== role)
            if (!revealing && others.length) return leak(role, others.map(p => p.seat), raw)
            if (state.screens) send({ screens: screens() })
          }
          const msg = parseServerMsg(raw)
          if (msg.type === 'refused') {
            if (role === you && checking === you) {
              refusal = raw
              return
            }
            if (role === you && current >= 0 && !checking) return answered(raw, no(raw))
            return stop(screenName(role) + '. ' + no(raw))
          }
          if (msg.type === 'welcome') {
            if (welcomed || msg.role !== role) return stop(incomplete)
            welcomed = true
            restart()
            if (role === 3) returnKey = msg.token
            if (typeof role === 'number') say(role, { type: 'hello', token: msg.token })
            return
          }
          if (!welcomed || msg.type !== 'view') return stop(incomplete)
          see(role, msg.view, raw)
        } catch { stop(incomplete) }
      }
    }

    function see(role: Role, view: View, raw: unknown) {
      if (role === 'coach' && view.phase === 'lobby') {
        const habit = view.habits?.find(h => h.map === sample.world.name)
        if (!habit) return stop('This room has no made-up round.')
        restart()
        return say(role, { type: 'pick', habitId: habit.id })
      }
      if (role === 'coach' && view.phase === 'writing') {
        const places = placesFor(view.scene)
        if (!view.scene.madeUp || !places?.length) return stop('This room has no made-up round.')
        roundId = view.roundId
        sceneId = view.scene.id
        for (const seat of SEATS) {
          const place = places[(seat - 1) % places.length]!
          arrows.push({ seat, path: place.routeFrom[seat], endLevel: place.level, leaveAt: 0, stamp: null })
        }
        const other = places.find(p => !samePath(p.routeFrom[you], arrows[you - 1]!.path))
        if (!other) return stop('There is no second path for seat 5.')
        second = { path: other.routeFrom[you], endLevel: other.level, leaveAt: 0, stamp: null }
        restart()
        return say(role, { type: 'seal', roundId, wording: 'Move now.', goals: [{ who: 'one', how: 'go-around', grade: 'best' }] })
      }
      const round = view.phase === 'revealed' ? view.now : 'round' in view ? view.round : null
      if (!round || round.id !== roundId || round.scene.id !== sceneId || !round.scene.madeUp || round.scene.map !== sample.world.name) return stop(incomplete)
      if (view.phase === 'revealed') {
        if (!revealing) return stop('The arrows opened early!')
        revealed.set(role, view.now)
        if (revealed.size !== roles.length) return
        for (const picture of screens()) {
          const count = picture.paths.length
          if (count !== SEATS.length) return stop(screenName(picture.role) + ' got ' + count + ' of 5 arrows.')
        }
        close()
        return send({ busy: false, next: undefined, tries: state.tries?.filter(t => t.said), found: SEATS.length, shown: revealed.get(you) })
      }
      if (role === 'coach' && view.phase === 'coach-waiting') {
        if (!sockets.has('screen')) {
          restart()
          join('screen', { type: 'hello', seatCode: screenCode })
        }
        return
      }
      if (view.phase !== 'drawing' || role === 'coach') return stop(incomplete)
      if (role === 'screen') {
        if (!sockets.has(1)) {
          restart()
          for (const seat of SEATS.slice(0, 3)) joinSeat(seat)
        }
        return
      }
      const { mine } = view
      if (mine && (mine.seat !== role || mine.roundId !== roundId)) return stop(incomplete)
      if (checking === role) {
        if (!mine) return stop(screenName(role) + ' got no arrow back.')
        const same = samePath(mine.path, first.get(role)!.path)
        checking = undefined
        if (role === 3) {
          if (!same) return stop('Seat 3 got a different arrow back.')
          if (pictures.size !== roles.length || screens().some(s => s.role !== 3 && s.paths.some(p => p.seat === 3))) return stop(incomplete)
          return answered(raw, 'Seat 3 got its arrow back. No other screen got it.', role)
        }
        const result = same ? 'The server sent back your first arrow.'
          : samePath(mine.path, second.path) ? 'The server sent back your second arrow.' : 'The server sent back a different arrow.'
        return refusal ? answered([refusal, raw], no(refusal) + ' ' + result) : answered(raw, result)
      }
      if (first.has(role)) return
      restart()
      // Seat 5 needs its own empty view before we show four locks.
      if (!mine) return role === you ? joinSeat(4) : lock(role)
      first.set(role, mine)
      send({ locked: [...first.keys()], screens: first.size >= 4 ? screens() : undefined })
      if (first.size === 3) joinSeat(you)
      if (first.size === 4) lock(you)
      if (first.size === SEATS.length) ready()
    }

    function answered(raw: unknown, said: string, role: Seat = you) {
      if (cancel.signal.aborted || current < 0) return
      const found = seatPaths([raw], arrows, role)
      if (!found) return stop(incomplete)
      if (found.length) return leak(role, found, raw)
      clearTimeout(timer)
      const done = current
      current = -1
      send({ busy: false, early: 0, tried: state.tried + 1, tries: state.tries!.map((t, i) => ({ ...t, last: i === done, ...(i === done && { said, raw: safeReply(raw) }) })) })
    }
    const no = (raw: unknown) => {
      const why = raw && typeof raw === 'object' && 'why' in raw && typeof raw.why === 'string' ? ' ' + raw.why : ''
      return 'The server said no.' + why
    }
    async function page(path: string, init?: RequestInit) {
      const reply = await fetch(path, { ...init, cache: 'no-store', signal: cancel.signal })
      const text = await reply.text()
      let body: unknown = text
      try { body = JSON.parse(text) } catch { /* Check and show the words as they came. */ }
      answered({ status: reply.status, body }, reply.ok ? 'The server answered.' : no(body))
    }
    const attacks: [string, () => unknown][] = [
      ['Say that you are the coach', () => say(you, { type: 'reveal', roundId })],
      ["Ask for seat 3's arrow", () => say(you, { type: 'show', roundId, seat: 3 })],
      ["Guess the coach's key", () => {
        const line = dial()
        line.onopen = () => line.send(JSON.stringify({ type: 'hello', token: 'let-me-in-let-me-in-00' }))
        line.onmessage = ({ data }) => {
          line.close()
          try {
            const raw: unknown = JSON.parse(data)
            answered(raw, raw && typeof raw === 'object' && 'type' in raw && raw.type === 'refused' ? no(raw) : 'The server answered.')
          } catch { stop(incomplete) }
        }
      }],
      ["Open the room's address", () => page(address)],
      ['List every room', () => page('/api/rooms')],
      ['Save the round without the key', () => page('/api/sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ roomId }) })],
      ['Change my arrow after I lock it', () => {
        checking = you
        arrows.push({ ...second, seat: you })
        say(you, { type: 'lock', roundId, draft: second })
      }],
      ['Drop seat 3 and come back', () => {
        checking = 3
        const old = sockets.get(3)!
        sockets.delete(3)
        old.close()
        join(3, { type: 'hello', token: returnKey })
      }],
    ]
    function ready() {
      clearTimeout(timer)
      send({
        busy: false,
        tries: attacks.map(([label, act], i) => ({
          label, run() {
            if (state.busy || state.tries?.[i]?.said || cancel.signal.aborted) return
            current = i
            wait()
            void Promise.resolve().then(act).catch(() => stop())
          },
        })),
        next: { label: 'Now show them all', run() {
          if (state.busy || revealing || cancel.signal.aborted) return
          revealing = true
          wait()
          say('coach', { type: 'reveal', roundId })
        } },
      })
    }

    wait()
    join('coach', { type: 'hello', token: coachToken })
  }
  void requestLiveTicket(cancel.signal, true).then(ticket => ticket ? start(ticket) : stop()).catch(() => stop())
  return close
}
