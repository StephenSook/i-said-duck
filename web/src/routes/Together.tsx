import type { RoomCreated, Seat } from '@duck/contracts'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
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
  const [seat, setSeat] = useState<Seat>(1)
  useEffect(() => {
    let open: OpenRoom | null = null
    let on = true
    void openRoom({ ticket, content: madeUp, tabs: false, revealAfter: 0 }).then((r) => { if (on) { open = r; setRoom(r) } else r?.close() })
    return () => { on = false; open?.close(); setRoom(null) }
  }, [ticket])
  const slot = ticket.roomId
  const again = () => { setSeat(1); setTicket(openTicket()) }
  return (
    <Shell tone="sky" title="Together">
      <Title lines={['Try it together']} className="print:hidden" />
      <p className="mt-3 mb-4 max-w-[65ch] print:hidden">Coach, phones and big screen on one page. Pass the laptop round, or fill every seat yourself. <Link className="font-black text-deep-sky" to="/coach">Open them in their own tabs</Link></p>
      {room && (
        <div key={slot} className="grid items-start gap-4 lg:grid-cols-2 lg:gap-6 print:block" onFocus={e => {
          e.currentTarget.querySelector('[data-active]')?.removeAttribute('data-active')
          e.target.closest('[data-viewer]')?.setAttribute('data-active', '')
        }}>
          <section className="card tile grid gap-4" data-viewer="coach" aria-label="Coach screen"><h2 className="m-0 text-2xl font-black print:hidden">Coach</h2>
            <On room={room} roomId={slot} token={ticket.coachToken}>{(link) => <CoachScreen {...link} slot={slot} ticket={null} small onNew={again} />}</On>
          </section>
          <section className="card tile grid gap-4 print:hidden" data-viewer="phone" aria-label={`Phone, seat ${seat}`}>
            <div className="flex flex-wrap items-center gap-2"><h2 className="m-0 mr-2 text-2xl font-black max-sm:w-full">Phone</h2>
              {SEATS.map((s) => <button key={s} type="button" className="word min-w-12" aria-pressed={s === seat} aria-label={`Seat ${s}`} onClick={() => setSeat(s)}>{s}</button>)}
            </div>
            {SEATS.map((s) => <On key={s} room={room} roomId={slot} seatCode={ticket.seatCodes[s - 1]!} show={s === seat}>{(link) => <PlayScreen {...link} slot={slot} seat={s} small />}</On>)}
          </section>
          <section className="card tile grid gap-4 lg:col-span-2 print:hidden" aria-label="Big screen"><h2 className="m-0 text-2xl font-black">Big screen</h2>
            <On room={room} roomId={slot} seatCode={ticket.screenCode}>{(link) => <BigScreen view={link.view} slot={slot} />}</On>
          </section>
        </div>
      )}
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
