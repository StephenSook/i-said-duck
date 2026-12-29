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
  locked: Seat[]
  tried: number
  early?: number
  found?: number
  shown?: Shown
  error?: string
  replies: { text: string; raw: string }[]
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
  let state: PeekState = { locked: [], tried: 0, replies: [] }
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
    send({ error, next: undefined })
  }
  function wait() {
    clearTimeout(timer)
    timer = setTimeout(() => stop(), ANSWER_MS)
    send({ next: undefined })
  }
  function offer(label: string, act: () => void) {
    clearTimeout(timer)
    const run = () => {
      if (state.next?.run !== run || cancel.signal.aborted) return
      wait()
      try { act() } catch { stop() }
    }
    send({ next: { label, run } })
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
        coach.send({ type: 'pick', habitId: habit.id })
      } else if (view.phase === 'writing') {
        const places = placesFor(view.scene)
        if (!view.scene.madeUp || !places?.length) return stop('This room has no made-up round.')
        roundId = view.roundId
        for (const seat of SEATS) {
          const place = places[(seat - 1) % places.length]!
          arrows.push({ seat, path: place.routeFrom[seat], endLevel: place.level, leaveAt: 0, stamp: null })
        }
        coach.send({ type: 'seal', roundId, wording: 'Move now.', goals: [{ who: 'one', how: 'go-around', grade: 'best' }] })
      } else if (view.phase === 'coach-waiting' && !seated) {
        seated = true
        for (const arrow of arrows.slice(0, 4)) {
          let sent = false
          join(arrow.seat, (v, line) => {
            if (v.phase !== 'drawing') return stop(incomplete)
            if (!sent) {
              sent = true
              return line.send(lock(arrow))
            }
            if (!v.mine) return
            if (v.mine.seat !== arrow.seat) return stop(incomplete)
            line.close()
            send({ locked: [...state.locked, arrow.seat] })
            if (state.locked.length === 4) offer('Take seat 5', takeSeat)
          })
        }
      }
    })

    // dialRoom discards messages outside the contract. This seat must check even those.
    function takeSeat() {
      const socket = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/rooms/' + roomId + '/socket')
      lines.push(socket)
      const say = (msg: ClientMsg) => socket.send(JSON.stringify(msg))
      let welcomed = false
      let revealing = false
      socket.onopen = () => say({ type: 'hello', seatCode: seatCodes[you - 1]! })
      socket.onclose = () => stop()
      socket.onmessage = ({ data }) => {
        if (cancel.signal.aborted) return
        try {
          const raw: unknown = JSON.parse(data)
          const found = seatPaths([raw], arrows, revealing ? undefined : you)
          if (!found) return stop(incomplete)
          const reply = (text: string) => send({ replies: [...state.replies, { text, raw: safeReply(raw) }] })
          if (!revealing && found.length) {
            send({ early: found.length, tried: state.tried + (state.next ? 0 : 1) })
            reply('Early reply from the room.')
            return stop(`You saw ${found.length} other ${found.length === 1 ? 'arrow' : 'arrows'} before the reveal!`)
          }
          const msg = parseServerMsg(raw)
          if (msg.type === 'welcome') {
            if (msg.role !== you || welcomed) return stop(incomplete)
            welcomed = true
            return say({ type: 'hello', token: msg.token })
          }
          if (msg.type === 'refused') {
            reply('The room said no.')
            return stop('The room stopped this step.')
          }
          const { view } = msg
          if (!welcomed) return stop(incomplete)
          if (revealing && view.phase === 'revealed' && view.now.id === roundId) {
            close()
            reply('The coach showed the answers.')
            send({ found: found.length, shown: view.now })
            return
          }
          if (view.phase !== 'drawing' || view.round.id !== roundId || revealing || state.next) return stop(incomplete)
          send({ tried: state.tried + 1, early: found.length })
          if (!view.mine && state.tried === 1) {
            reply('You joined as seat 5.')
            offer('Lock my arrow', () => say(lock(arrows[you - 1]!)))
          } else if (view.mine?.seat === you && state.tried === 2) {
            reply('The room sent your arrow back.')
            send({ locked: [...state.locked, you] })
            offer('Send my reason', () => say({ type: 'reason', roundId, reason: { word: 'move', basis: 'chose-it' } }))
          } else if (view.mine?.seat === you && view.myReason?.word === 'move' && state.tried === 3) {
            reply('The room saved your reason.')
            offer('Now show them all', () => {
              revealing = true
              coach.send({ type: 'reveal', roundId })
            })
          } else stop(incomplete)
        } catch { stop(incomplete) }
      }
    }
  }
  void requestLiveTicket(cancel.signal).then(ticket => ticket ? start(ticket) : stop()).catch(() => stop())
  return close
}
