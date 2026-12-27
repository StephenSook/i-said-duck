import type { RoomCreated, Seat } from '@duck/contracts'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router'
import { madeUp } from '../content.ts'
import { connect, useLink, type LinkState, type Send } from '../local/link.ts'
import { SEATS } from '../local/room.ts'
import { openRoom, type OpenRoom } from '../local/tabs.ts'
import { openTicket } from '../local/ticket.ts'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { CoachScreen } from './Coach.tsx'
import { PlayScreen } from './Play.tsx'
import { BigScreen } from './Screen.tsx'

/** The coach, the phones and the big screen on one page, for somebody with one laptop. Each still gets only its own view, over the same kind of line. */
export function Together() {
  const [ticket, setTicket] = useState<RoomCreated>(openTicket)
  const [room, setRoom] = useState<OpenRoom | null>(null)
  useEffect(() => {
    let open: OpenRoom | null = null
    let on = true
    void openRoom({ ticket, content: madeUp, tabs: false, revealAfter: 0 }).then((r) => { if (on) { open = r; setRoom(r) } else r?.close() })
    return () => { on = false; open?.close(); setRoom(null) }
  }, [ticket])
  const slot = ticket.roomId
  const again = () => { setRoom(null); setTicket(openTicket()) }
  return (
    <Shell tone="sky" title="Together">
      <Title lines={['Try it together']} className="print:hidden" />
      <p className="m-0 font-bold print:hidden">Reloading starts over and clears all arrows.</p>
      {room && <On key={slot} room={room} roomId={slot} token={ticket.coachToken}>
        {(coach) => <Screens coach={coach} room={room} ticket={ticket} again={again} />}
      </On>}
      <button type="button" className="toggle mt-4 self-start print:hidden" onClick={again}>Start over</button>
    </Shell>
  )
}

type Ready = { view: NonNullable<LinkState['view']>; send: Send; fault: string | null; busy: boolean }

/** One screen on its own line. It stays joined while it is not showing, like a phone in a pocket. */
function On({ room, roomId, token, seatCode, show = true, children }: { room: OpenRoom; roomId: string; token?: string; seatCode?: string; show?: boolean; children: (link: Ready) => ReactNode }) {
  const make = useCallback(() => connect({ roomId, token, seatCode, dial: room.dial, remember: false }), [room, roomId, token, seatCode])
  const { view, send, fault, waiting } = useLink(make)
  return show && view ? children({ view, send, fault, busy: waiting }) : null
}

function Screens({ coach, room, ticket, again }: { coach: Ready; room: OpenRoom; ticket: RoomCreated; again: () => void }) {
  const [demo, setDemo] = useState(false)
  const slot = ticket.roomId
  const { view } = coach
  const [turn, setTurn] = useState<{ round: string; seat: Seat; done: Seat[] }>({ round: '', seat: 1, done: [] })
  const round = view.phase === 'coach-waiting' ? view.round.id : ''
  const { seat, done } = turn.round === round ? turn : { seat: 1 as const, done: [] as Seat[] }
  // Each seat has its own phone, so the button that was pressed goes away. The same button on the next phone takes the focus.
  const views = useRef<HTMLDivElement>(null)
  const passed = useRef(false)
  useLayoutEffect(() => {
    if (passed.current) views.current?.querySelector<HTMLElement>('[data-viewer="phone"] button[aria-pressed="true"]')?.focus({ preventScroll: true })
    passed.current = false
  }, [seat])
  const passing = !demo && view.phase === 'coach-waiting'
  // Somebody who cannot answer gives the laptop to the coach. Until then their screen has no button that shows the arrows.
  const [given, setGiven] = useState('')
  const here = `${round} ${seat}`
  const withCoach = passing && given === here
  const give = (to: string) => {
    flushSync(() => setGiven(to))
    views.current?.querySelector<HTMLElement>(to ? '[data-viewer="coach"] h2' : '[data-viewer="phone"] button[aria-pressed="true"]')?.focus({ preventScroll: true })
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
      {choosing && <div className="my-4 flex flex-wrap items-center gap-2 print:hidden">
        <button className="word" aria-pressed={!demo} disabled={coach.busy} onClick={() => setDemo(false)}>Pass the laptop</button>
        <button className="word" aria-pressed={demo} disabled={coach.busy} onClick={() => setDemo(true)}>Show all screens side by side</button>
        <Link className="toggle" to="/coach">Open them in their own tabs</Link>
      </div>}
      {demo && <p className="print:hidden">Try all five seats. This demonstration shows the coach's answers and each phone.</p>}
      <div ref={views} className={`grid items-start gap-4 print:block ${layout}`} onFocus={e => {
        e.currentTarget.querySelector('[data-active]')?.removeAttribute('data-active')
        e.target.closest('[data-viewer]')?.setAttribute('data-active', '')
      }}>
        {!passing && <section className="card tile grid gap-4" data-viewer="coach" aria-label="Coach screen">
          <h2 className="m-0 text-2xl font-black print:hidden">Coach</h2>
          <CoachScreen {...coach} slot={slot} ticket={null} small onNew={again} />
        </section>}
        {SEATS.map(s => <On key={s} room={room} roomId={slot} seatCode={ticket.seatCodes[s - 1]!} show={(demo || passing) && !withCoach && seat === s}>{link => {
          const locked = link.view.phase === 'guessing' || (link.view.phase === 'drawing' && !!link.view.mine && !!link.view.myReason)
          const instruction = done.length === 4 ? 'Pass back to the coach' : 'Pass to the next seat'
          const pass = (next: Seat) => {
            if (next === seat) return
            passed.current = true
            setTurn({ round, seat: next, done: demo ? [] : [...done, seat] })
          }
          return <section className="card tile grid gap-4 print:hidden" data-viewer="phone" aria-label={`Phone, seat ${seat}`}>
            <div className="flex flex-wrap items-center gap-2">
              <b className="w-full sm:w-auto">{demo ? 'Phone' : locked ? instruction : 'Pass the laptop'}</b>
              {SEATS.map(n => <button key={n} className="word min-w-12 disabled:cursor-default data-[done=true]:line-through" aria-label={`Seat ${n}`} aria-pressed={n === seat} data-done={done.includes(n)}
                disabled={!demo && n !== seat && (!locked || done.includes(n) || link.busy)} onClick={() => pass(n)}>{n}</button>)}
            </div>
            <PlayScreen {...link} slot={slot} seat={s} small handoff={!demo} />
            {passing && done.length > 0 && view.lockedCount === done.length && <button type="button" className="toggle justify-self-start" onClick={() => give(here)}>Give it to the coach</button>}
          </section>
        }}</On>)}
        {/* Every previous seat locked before passing. Only the current seat can add another lock. */}
        {passing && (withCoach || view.lockedCount > done.length) && <section className="card tile grid gap-4 print:hidden" data-viewer="coach" aria-label="Coach screen">
          <h2 tabIndex={-1} className="m-0 text-2xl font-black">Coach</h2>
          <button className="toggle justify-self-start" disabled={coach.busy}
            onClick={() => coach.send({ type: 'reveal', roundId: view.round.id })}>
            {view.lockedCount === 5 ? 'Show all five' : `Show it with ${view.lockedCount} of 5`}
          </button>
          {withCoach && <button type="button" className="toggle justify-self-start" onClick={() => give('')}>Back to seat {seat}</button>}
        </section>}
        <On room={room} roomId={slot} seatCode={ticket.screenCode} show={demo || view.phase === 'revealed'}>{link =>
          <section className="grid gap-4 print:hidden lg:col-span-full" data-viewer="screen" aria-label="Big screen">
            <h2 className="m-0 text-2xl font-black">Big screen</h2>
            <BigScreen view={link.view} slot={slot} />
          </section>}
        </On>
      </div>
    </>
  )
}
