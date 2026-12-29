import type { ClientMsg, Draft, RoomCreated, Seat, Shown, View } from '@duck/contracts'
import { parseServerMsg } from '@duck/contracts/parse'
import { sample } from '../sample.ts'
import { placesFor } from '../ground.ts'
import { ANSWER_MS, dialRoom } from '../net/dial.ts'
import { requestLiveTicket } from './liveTicket.ts'
import { seatPaths } from './seatPaths.ts'
import { SEATS } from './setup.ts'
import type { Wire } from './link.ts'

export type PeekState = {
  next?: { label: string; run: () => void }
  tries?: { label: string; run: () => void; said?: string; raw?: string; last?: boolean }[]
  busy?: boolean
  locked: Seat[]
  tried: number
  early?: number
  found?: number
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
  const lines: Pick<Wire, 'close'>[] = []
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
    send({ error, next: undefined, tries: state.tries?.filter(t => t.said) })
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
    const { roomId, coachToken, seatCodes } = ticket
    const arrows: (Draft & { seat: Seat })[] = []
    let roundId = ''
    let seated = false
    function join(role: 'coach' | Seat, see: (view: View, line: Wire) => void) {
      const line = dialRoom(roomId, {
        open: () => line.send(role === 'coach' ? { type: 'hello', token: coachToken } : { type: 'hello', seatCode: seatCodes[role - 1]! }),
        lost: () => stop(), mismatch: () => stop(),
        message(msg) {
          if (msg.type === 'refused' || (msg.type === 'welcome' && msg.role !== role)) return stop(incomplete)
          if (msg.type === 'view') see(msg.view, line)
        },
      })
      lines.push(line)
      return line
    }
    const lock = ({ seat: _seat, ...draft }: typeof arrows[number]): ClientMsg => ({ type: 'lock', roundId, draft })
    wait()
    const coach = join('coach', view => {
      if (view.phase === 'lobby') {
        const habit = view.habits?.find(h => h.map === sample.world.name)
        if (!habit) return stop('This room has no made-up round.')
        restart()
        coach.send({ type: 'pick', habitId: habit.id })
      } else if (view.phase === 'writing') {
        const places = placesFor(view.scene)
        if (!view.scene.madeUp || !places?.length) return stop('This room has no made-up round.')
        roundId = view.roundId
        for (const seat of SEATS) {
          const place = places[(seat - 1) % places.length]!
          arrows.push({ seat, path: place.routeFrom[seat], endLevel: place.level, leaveAt: 0, stamp: null })
        }
        restart()
        coach.send({ type: 'seal', roundId, wording: 'Move now.', goals: [{ who: 'one', how: 'go-around', grade: 'best' }] })
      } else if (view.phase === 'coach-waiting' && !seated) {
        seated = true
        restart()
        for (const arrow of arrows.slice(0, 4)) {
          let sent = false
          join(arrow.seat, (v, line) => {
            if (v.phase !== 'drawing') return stop(incomplete)
            if (!sent) {
              sent = true
              restart()
              return line.send(lock(arrow))
            }
            if (!v.mine) return
            if (v.mine.seat !== arrow.seat) return stop(incomplete)
            line.close()
            restart()
            send({ locked: [...state.locked, arrow.seat] })
            if (state.locked.length === 4) takeSeat()
          })
        }
      }
    })

    // dialRoom discards messages outside the contract. This seat must check even those.
    function takeSeat() {
      const address = '/api/rooms/' + roomId
      const dial = () => {
        const line = new WebSocket(location.origin.replace(/^http/, 'ws') + address + '/socket')
        lines.push(line)
        return line
      }
      const socket = dial()
      const say = (msg: unknown) => socket.send(JSON.stringify(msg))
      let welcomed = false
      let revealing = false
      let current = -1

      /** Looks for the other arrows in everything that comes back. True means none was there. */
      function clean(raw: unknown) {
        const found = seatPaths([raw], arrows, revealing ? undefined : you)
        if (!found) stop(incomplete)
        else if (!revealing && found.length) {
          const reply = { said: 'An arrow came back.', raw: safeReply(raw) }
          const tries = state.tries?.map((t, i) => i === current ? { ...t, ...reply } : t) ?? [{ label: 'Take a seat', run() {}, ...reply }]
          send({ early: found.length, tried: state.tried + 1, tries })
          stop(`You saw ${found.length} other ${found.length === 1 ? 'arrow' : 'arrows'} before the reveal!`)
        }
        return found && (revealing || !found.length) ? found : null
      }
      function answered(raw: unknown, said: string) {
        if (cancel.signal.aborted || current < 0 || !clean(raw)) return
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
        answered({ status: reply.status, body }, reply.ok ? 'The server answered. No arrow was in it.' : no(body))
      }
      const attacks: [string, () => unknown][] = [
        ['Say that you are the coach', () => say({ type: 'reveal', roundId })],
        ["Ask for seat 3's arrow", () => say({ type: 'show', roundId, seat: 3 })],
        ["Guess the coach's key", () => {
          const line = dial()
          line.onopen = () => line.send(JSON.stringify({ type: 'hello', token: 'let-me-in-let-me-in-00' }))
          line.onmessage = ({ data }) => {
            line.close()
            try {
              const raw: unknown = JSON.parse(data)
              answered(raw, raw && typeof raw === 'object' && 'type' in raw && raw.type === 'refused' ? no(raw) : 'The server answered. No arrow was in it.')
            } catch { stop(incomplete) }
          }
        }],
        ["Open the room's address", () => page(address)],
        ['List every room', () => page('/api/rooms')],
        ['Save the round without the key', () => page('/api/sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ roomId }) })],
      ]
      function ready() {
        clearTimeout(timer)
        send({
          busy: false, locked: [...state.locked, you],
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
            coach.send({ type: 'reveal', roundId })
          } },
        })
      }

      socket.onopen = () => say({ type: 'hello', seatCode: seatCodes[you - 1]! })
      socket.onclose = () => stop()
      socket.onmessage = ({ data }) => {
        if (cancel.signal.aborted) return
        try {
          const raw: unknown = JSON.parse(data)
          const found = clean(raw)
          if (!found) return
          const msg = parseServerMsg(raw)
          if (msg.type === 'refused') return current < 0 ? stop('The room stopped this step.') : answered(raw, no(raw))
          if (msg.type === 'welcome') {
            if (msg.role !== you || welcomed) return stop(incomplete)
            welcomed = true
            restart()
            return say({ type: 'hello', token: msg.token })
          }
          const { view } = msg
          if (!welcomed) return stop(incomplete)
          if (view.phase === 'revealed' && view.now.id === roundId) {
            if (!revealing) return stop('The arrows opened early!')
            close()
            return send({ busy: false, next: undefined, found: found.length, shown: view.now })
          }
          if (view.phase !== 'drawing' || view.round.id !== roundId) return stop(incomplete)
          if (!view.mine) return say(lock(arrows[you - 1]!))
          if (view.mine.seat !== you) return stop(incomplete)
          if (!state.tries) ready()
        } catch { stop(incomplete) }
      }
    }
  }
  void requestLiveTicket(cancel.signal, true).then(ticket => ticket ? start(ticket) : stop()).catch(() => stop())
  return close
}
