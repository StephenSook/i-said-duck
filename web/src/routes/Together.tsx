import { SharedCoach } from '../coach/WhatIf.tsx'
import type { RoomCreated, Seat, Shown } from '@duck/contracts'
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router'
import { madeUp } from '../content.ts'
import { connect, useLink, type LinkState, type Send } from '../local/link.ts'
import { recordingFor } from '../local/recorded.ts'
import { linkOf, readLink, saveStep } from '../local/useSteps.ts'
import { Practice } from './Solo.tsx'
import { endVisit } from '../local/library.ts'
import { SEATS, type Room } from '../local/room.ts'
import { openRoom, type OpenRoom } from '../local/tabs.ts'
import { openTicket } from '../local/ticket.ts'
import { demoReveal, firstTurn, prepareTogether, readTogether, saveTogether, type Turn } from '../local/together.ts'
import { YourArrow } from '../reveal/Picture.tsx'
import { CoachRead } from '../reveal/CoachRead.tsx'
import { Retrying } from '../ui/Broken.tsx'
import { useRoomFocus } from '../ui/focus.ts'
import { RoomWait } from '../ui/Join.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { CoachScreen } from './Coach.tsx'
import { PlayScreen } from './Play.tsx'
import { BigScreen } from './Screen.tsx'

let openedBefore = false // on this document, so Back inside the site is not taken for a typed address
const typed = () => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'navigate'

/** The coach, the phones and the big screen on one page, for somebody with one laptop. Each still gets only its own view, over the same kind of line. */
export function Together() {
  const { hash, state } = useLocation()
  // A copied link opens an empty pad. Only this tab can resume its shared table.
  if (readLink(hash) && !state?.table) {
    return <Practice choose={() => madeUp} together />
  }
  return <SharedRoom />
}

function SharedRoom() {
  const action = useNavigationType()
  // Try again remounts this page without changing the original link's navigation type.
  const retry = useContext(Retrying)
  const [start, setStart] = useState(() => readTogether(retry || (action === 'POP' && (openedBefore || !typed()))))
  useEffect(() => { openedBefore = true }, [])
  return <Table key={start.room.id} start={start} again={() => { endVisit(); setStart(readTogether(false)) }} />
}

function SeatButton({ n, taken, current, preview, disabled, take }: {
  n: Seat; taken: boolean; current?: boolean; preview?: boolean; disabled?: boolean; take: (seat: Seat) => void
}) {
  return <button className="toggle px-2 data-[done=true]:line-through" aria-pressed={current} data-done={taken}
    disabled={taken || disabled} onClick={() => take(n)}>
    {taken ? `Seat ${n} taken` : current || preview ? `Seat ${n}` : `Take seat ${n}`}
  </button>
}

function Table({ start, again }: { start: ReturnType<typeof readTogether>; again: () => void }) {
  const navigate = useNavigate()
  const slot = start.room.id
  const [ticket] = useState(() => ({ ...openTicket(), roomId: slot }))
  const [room, setRoom] = useState<OpenRoom | 'failed' | null>(null)
  const [saved, setSaved] = useState(true)
  const [step, setStep] = useState({ room: start.room, turn: start.turn })
  // Host messages and seat changes can arrive before the next render.
  const latest = useRef(step)
  const move = useCallback((change: Partial<Turn>, next: Room = latest.current.room) => {
    const turn = { ...latest.current.turn, ...change }
    latest.current = { room: next, turn }
    setSaved(saveTogether(next, turn))
    setStep(latest.current)
  }, [])
  useEffect(() => {
    let open: OpenRoom | null = null
    let on = true
    setSaved(prepareTogether(start))
    const save = (next: Room) => {
      if (!on) return
      const changed = next.phase !== latest.current.room.phase
      const { demo, seat } = latest.current.turn
      if (demo && changed && recordingFor(next)) {
        // Hand the sealed round to practice before a phone can take a seat.
        const drawing = { room: next, side: '' as const }
        const step = crypto.randomUUID()
        const saved = saveStep(step, drawing)
        void navigate({ hash: linkOf(drawing) }, { state: saved ? { step } : null })
        return
      }
      const free = demo && next.phase === 'drawing' && next.now.answers.some(a => a.seat === seat)
        ? SEATS.find(n => !next.now.answers.some(a => a.seat === n)) : null
      move(changed ? { ...firstTurn, demo, seat: demo ? seat : firstTurn.seat } : free ? { seat: free } : {}, next)
    }
    void openRoom({ ticket, content: madeUp, tabs: false, local: { room: start.room, save } }).then((r) => {
      if (on) { open = r; setRoom(r ?? 'failed') } else r?.close()
    }).catch(() => { if (on) setRoom('failed') })
    return () => { on = false; open?.close() }
  }, [ticket, start, move, navigate])
  const [ask, setAsk] = useState(start.resumed && start.room.phase === 'drawing' && !start.turn.demo)
  const { turn } = step
  const { seat, withCoach, demo } = turn
  useEffect(() => {
    const hash = demo ? linkOf({ room: step.room, side: turn.side }) : ''
    if (location.hash !== hash) void navigate({ hash }, { replace: true, state: { table: true } })
  }, [demo, step.room, turn.side, navigate])
  const passed = !demo && !withCoach && step.room.now.guesses.some(g => g.seat === seat)
  const answered = step.room.now.answers.map(a => a.seat)
  const who = withCoach || passed ? 'the coach' : `seat ${seat}`
  const resume = (change: Partial<Turn>) => { move(change); setAsk(false) }
  return (
    <Shell tone="sky" title="Together">
      <Title lines={['Try it together']} className="print:hidden" />
      {start.notice && step.room.phase === 'writing' && !step.room.shown.length && <p role="status" className="m-0 font-bold print:hidden">{start.notice}</p>}
      {!saved && <p role="status" className="m-0 font-bold print:hidden">Reloading starts over and clears all arrows.</p>}
      {room === 'failed' ? <p role="alert" className="fault">The room did not open. Start over to try again.</p>
        : ask ? <div className="card mt-4 grid gap-4 justify-items-start">
        {passed && answered.length < SEATS.length ? <>
          <b>Pass to the next seat</b>
          <div className="flex flex-wrap gap-2">{SEATS.map(n => <SeatButton key={n} n={n} taken={answered.includes(n)} take={seat => resume({ seat })} />)}</div>
        </> : <b>Pass the laptop to {who}.</b>}
        <button className="button" onClick={() => resume({ withCoach: withCoach || passed })}>I'm {who}</button>
      </div> : !room ? <RoomWait /> : <On room={room} roomId={slot} token={ticket.coachToken}>
        {(coach) => <Screens coach={coach} room={room} ticket={ticket} again={again} turn={turn} move={move}
          done={answered.filter(n => n !== seat)} />}
      </On>}
      {room && <button type="button" className="toggle mt-4 self-start print:hidden" onClick={again}>Start over</button>}
    </Shell>
  )
}

type Ready = { view: NonNullable<LinkState['view']>; send: Send; fault: string | null; busy: boolean }

/** One screen on its own line. It stays joined while it is not showing, like a phone in a pocket. */
function On({ room, roomId, token, seatCode, show = true, children }: { room: OpenRoom; roomId: string; token?: string; seatCode?: string; show?: boolean; children: (link: Ready) => ReactNode }) {
  const make = useCallback(() => connect({ roomId, token, seatCode, dial: room.dial, remember: false }), [room, roomId, token, seatCode])
  const { view, send, fault, waiting } = useLink(make)
  if (!show) return null
  if (!view) return fault ? <p role="alert" className="fault">{fault} Start over to try again.</p> : <RoomWait joining />
  return children({ view, send, fault, busy: waiting })
}

function DemoAnswer({ shown, seat }: { shown: Shown; seat: Seat }) {
  useRoomFocus(shown.id, 'phone')
  const mine = shown.answers.find(a => a.seat === seat)
  if (!mine) return <p className="m-0">Seat {seat}. No answer.</p>
  return <>
    <p className="m-0 font-bold">Seat {seat}. {mine.hold ? 'You stayed here.' : `You left at ${mine.leaveAt} s.`}</p>
    <YourArrow world={madeUp.world} shown={shown} mine={mine} seat={seat} />
  </>
}

function Screens({ coach, room, ticket, again, turn, move, done }: {
  coach: Ready; room: OpenRoom; ticket: RoomCreated; again: () => void
  turn: Turn; move: (change: Partial<Turn>) => void; done: Seat[]
}) {
  const { seat, demo, withCoach } = turn
  const slot = ticket.roomId
  const { view, send } = coach
  const reveal = demoReveal(demo, view)
  const sent = useRef('')
  useEffect(() => {
    if (!reveal || sent.current === reveal) return
    sent.current = reveal
    send({ type: 'reveal', roundId: reveal })
  }, [reveal, send])
  // On reload the phone can join after the coach. Focus it only when its section is ready.
  const focus = useRef(view.phase === 'coach-waiting' ? withCoach ? 'coach' : 'phone' : '')
  const arrived = useCallback((node: HTMLElement | null) => {
    if (!node || node.dataset.viewer !== focus.current) return
    node.querySelector<HTMLElement>(focus.current === 'coach' ? 'h2' : 'button[aria-pressed="true"]')?.focus({ preventScroll: true })
    focus.current = ''
  }, [])
  const passing = !demo && view.phase === 'coach-waiting'
  // Somebody who cannot answer gives the laptop to the coach. Until then their screen has no button that shows the arrows.
  const give = (to: boolean) => {
    focus.current = to ? 'coach' : 'phone'
    move({ withCoach: to })
    scrollTo({ top: 0 })
  }
  useEffect(() => { if (!demo) scrollTo({ top: 0 }) }, [demo, view.phase, seat])
  const choosing = view.phase === 'writing' && !view.before
  const layout = demo ? 'lg:grid-cols-2 lg:gap-6'
    : choosing ? 'handoff-form'
    : passing ? 'mx-auto mt-4 w-full max-w-6xl'
    : 'mx-auto mt-4 w-full max-w-3xl'
  return (
    <>
      {choosing && <div role="group" aria-label="How to play" className="my-4 flex flex-wrap items-center gap-2 print:hidden">
        <button className="toggle" aria-pressed={!demo} disabled={coach.busy} onClick={() => move({ demo: false })}>Pass the laptop</button>
        <button className="toggle" aria-pressed={demo} disabled={coach.busy} onClick={() => move({ demo: true })}>Show all screens side by side</button>
        <Link className="toggle" to="/coach">Open separate tabs</Link>
      </div>}
      {demo && view.phase !== 'writing' && <p className="print:hidden">{view.phase === 'revealed' || view.phase === 'finished'
        ? 'Demonstration. Empty seats have no answer.'
        : 'Demonstration. Draw one arrow for each seat. All five are you.'}</p>}
      <div className={`grid items-start gap-4 print:block ${layout}`} onFocus={e => {
        e.currentTarget.querySelector('[data-active]')?.removeAttribute('data-active')
        e.target.closest('[data-viewer]')?.setAttribute('data-active', '')
      }}>
        {!passing && <section className="card tile grid gap-4" data-viewer="coach" aria-label="Coach screen">
          <h2 className="m-0 text-2xl font-black print:hidden">Coach</h2>
          <CoachScreen {...coach} alone={demo} slot={slot} ticket={null} small onNew={again} initialSide={turn.side} onSide={side => move({ side })} />
        </section>}
        {SEATS.map(s => <On key={s} room={room} roomId={slot} seatCode={ticket.seatCodes[s - 1]!} show={(demo || passing) && !withCoach && seat === s}>{link => {
          const locked = link.view.phase === 'guessing' || (link.view.phase === 'drawing' && !!link.view.mine && !!link.view.myReason)
          const instruction = done.length === 4 ? 'Pass back to the coach' : 'Pass to the next seat'
          const pass = (next: Seat) => {
            if (next === seat) return
            focus.current = 'phone'
            move({ seat: next })
          }
          return <section ref={arrived} className="card tile grid gap-4 print:hidden" data-viewer="phone" aria-label={`Phone, seat ${seat}`}>
            <div className="flex flex-wrap items-center gap-2">
              <b className="w-full sm:w-auto">{demo ? 'Phone' : locked ? instruction : 'Pass the laptop'}</b>
              {SEATS.map(n => <SeatButton key={n} n={n} current={n === seat} take={pass} preview={view.phase !== 'coach-waiting'}
                taken={view.phase === 'coach-waiting' && done.includes(n)}
                disabled={demo ? view.phase === 'coach-waiting' && link.busy : n !== seat && (!locked || link.busy)} />)}
            </div>
            {demo && link.view.phase === 'revealed' ? <DemoAnswer shown={link.view.now} seat={s} />
              : demo && link.view.phase === 'drawing' && link.view.mine ? <p role="status">Getting your answer.</p>
              : <PlayScreen {...link} slot={slot} seat={s} small handoff={!demo} />}
            {passing && done.length > 0 && view.lockedCount === done.length && <button type="button" className="toggle justify-self-start" onClick={() => give(true)}>Give it to the coach</button>}
          </section>
        }}</On>)}
        {/* Every previous seat locked before passing. Only the current seat can add another lock. */}
        {passing && (withCoach || view.lockedCount > done.length) && <section ref={arrived} className="card tile grid gap-4 print:hidden" data-viewer="coach" aria-label="Coach screen">
          <h2 tabIndex={-1} className="m-0 text-2xl font-black">Coach</h2>
          {coach.fault && <p role="alert" className="fault m-0">{coach.fault}</p>}
          {coach.busy && <p role="status" className="m-0">Getting the five answers</p>}
          <button className="button justify-self-start" disabled={coach.busy}
            onClick={() => coach.send({ type: 'reveal', roundId: view.round.id })}>
            {view.lockedCount === 5 ? 'Show all five' : `Show it with ${view.lockedCount} of 5`}
          </button>
          {withCoach && <button type="button" className="toggle justify-self-start" onClick={() => give(false)}>Back to seat {seat}</button>}
        </section>}
        <On room={room} roomId={slot} seatCode={ticket.screenCode} show={demo || view.phase === 'revealed'}>{link =>
          <section className="grid gap-4 print:hidden lg:col-span-full" data-viewer="screen" aria-label="Big screen">
            <h2 className="m-0 text-2xl font-black">Big screen</h2>
            <SharedCoach value={!turn.side}><BigScreen view={link.view} slot={slot} demo={demo} /></SharedCoach>
          </section>}
        </On>
        {view.phase === 'revealed' && !turn.side && view.now.answers.length > 0 && <div className="card lg:col-span-full print:hidden">
          <CoachRead shown={view.now} onRead={room.read} />
        </div>}
      </div>
    </>
  )
}
