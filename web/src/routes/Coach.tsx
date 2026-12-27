import type { HabitEarly, RoomCreated, Seat, View } from '@duck/contracts'
import { useCallback, useEffect, useId, useState } from 'react'
import { useSearchParams } from 'react-router'
import { madeUp } from '../content.ts'
import { keep, kept } from '../local/keep.ts'
import { connect, useLink } from '../local/link.ts'
import { openRoom, type OpenRoom } from '../local/tabs.ts'
import { openTicket } from '../local/ticket.ts'
import { oldRound, sawBefore, useSeen } from '../local/useSeen.ts'
import { MapView, SET_UP, Spot } from '../map/MapView.tsx'
import { CardView } from '../reveal/CardView.tsx'
import { Compare } from '../reveal/Compare.tsx'
import { Reveal } from '../reveal/Reveal.tsx'
import { countPlans, goalLine, spotLine } from '../reveal/say.ts'
import { FIRST_WORDS, FirstWords, LastLine, NewWords } from '../ui/CoachForms.tsx'
import { SeatCodes } from '../ui/SeatCodes.tsx'
import { Shell } from '../ui/Shell.tsx'
import { GOALS, clock, dates, habitLine, readable, share } from '../ui/words.ts'
import type { ScreenProps } from './Play.tsx'

/** The coach's page. It holds the room for as long as it is open. */
export function Coach() {
  const [params, setParams] = useSearchParams()
  const roomId = params.get('room')
  const [ticket, setTicket] = useState<RoomCreated | null>(null)
  const [room, setRoom] = useState<OpenRoom | 'elsewhere' | null>(null)
  const [saved, setSaved] = useState(true)
  const fresh = useCallback(() => {
    const made = openTicket()
    setSaved(keep(`duck-coach-${made.roomId}`, made))
    setParams({ room: made.roomId }, { replace: true })
  }, [setParams])
  useEffect(() => { if (roomId) setTicket(kept<RoomCreated>(`duck-coach-${roomId}`)); else fresh() }, [roomId, fresh])
  useEffect(() => {
    if (!ticket) return
    let open: OpenRoom | null = null
    let on = true
    void openRoom({ ticket, content: madeUp, tabs: true, onSave: setSaved }).then((r) => { if (on) { open = r; setRoom(r ?? 'elsewhere') } else r?.close() })
    return () => { on = false; open?.close(); setRoom(null) }
  }, [ticket])
  const make = useCallback(() => connect({ roomId: ticket!.roomId, token: ticket!.coachToken, dial: (room as OpenRoom).dial, remember: false }), [ticket, room])
  const link = useLink(ticket && room && room !== 'elsewhere' ? make : null)
  const lost = roomId !== null && ticket === null && kept(`duck-coach-${roomId}`) === null
  const { view } = link

  return (
    <Shell tone={view?.phase === 'finished' ? 'night' : 'sky'} title="Coach">
      {!saved && <p className="fault mt-0 mb-3" role="status">Not saved. Keep this page open, or the room is gone.</p>}
      {lost || room === 'elsewhere' ? (
        <div className="card grid max-w-[34rem] gap-4">
          <h1 className="title title-lg" style={{ '--lines': 2 } as React.CSSProperties}>{lost ? 'That room is not here' : 'Open in another tab'}</h1>
          <p className="m-0">{lost ? 'A practice room lives in the tab that opened it.' : 'This room is already open in another tab of this browser.'}</p>
          <button type="button" className="button justify-self-start" onClick={fresh}>Open a new room</button>
        </div>
      ) : view && ticket ? <CoachScreen key={ticket.roomId} view={view} send={link.send} fault={link.fault} busy={link.waiting} slot={ticket.roomId} ticket={ticket} onNew={fresh} />
        : <div className="card quiet-wait" role="status"><p className="m-0 text-2xl font-black">Opening the room.</p></div>}
    </Shell>
  )
}

/** `small` is for the page where every screen shows side by side: the big screen there already has the picture. */
export function CoachScreen({ view, send, fault, busy, slot, ticket, small = false, onNew }: ScreenProps & { ticket: RoomCreated | null; small?: boolean; onNew: () => void }) {
  const seen = useSeen(view, `duck-seen-${slot}-coach`)
  const [side, setSide] = useState({ round: '', page: '' as '' | 'compare' | 'last' })
  const [joined, setJoined] = useState<Seat[] | null>(null)
  if (view.phase === 'lobby') {
    const now = view.seats.filter((s) => s.joined).map((s) => s.seat)
    if (joined?.join() !== now.join()) setJoined(now)
  }
  const why = fault && <p className="fault m-0" role="alert">{fault}</p>
  const codes = ticket && <details className="card codes"><summary>Seat codes</summary><SeatCodes ticket={ticket} joined={joined} /></details>
  const wide = small ? '' : 'lg:grid-cols-2 lg:gap-6'

  switch (view.phase) {
    case 'lobby': return (
      <div className={`grid items-start gap-4 ${wide}`}>
        <h1 className="title title-lg lg:col-span-2">Open the five seats</h1>
        <div className="card">{ticket && <SeatCodes ticket={ticket} joined={joined} />}</div>
        <PickHabit habits={view.habits ?? []} busy={busy} onPick={(habitId) => send({ type: 'pick', habitId })}>{why}</PickHabit>
      </div>
    )
    case 'writing': {
      const old = oldRound(view, seen)
      if (old) return <NewWords world={madeUp.world} key={view.roundId} slot={`duck-words-${slot}-${view.roundId}`} old={old} rounds={seen} fault={fault} busy={busy} onGo={(wording) => send({ type: 'seal', roundId: view.roundId, wording, goals: old.goals })} />
      return (
        <div className={`grid items-start gap-4 ${wide}`}>
          <div className={small ? 'grid gap-3' : 'card grid gap-3'}>
            <MapView world={madeUp.world} scene={view.scene} label={readable(view.notes.text)} showNames={false}><Spot points={view.notes.spot} word={SET_UP} /></MapView>
            <p className="m-0">{readable(view.notes.text)}</p>
          </div>
          <div className="grid gap-4">
            <div className={small ? '' : 'card'}><FirstWords key={view.roundId} first={small ? FIRST_WORDS : ''} slot={`duck-words-${slot}-${view.roundId}`} fault={fault} busy={busy} onGo={(wording, goals) => send({ type: 'seal', roundId: view.roundId, wording, goals })} /></div>
            {codes}
          </div>
        </div>
      )
    }
    case 'coach-waiting': return <CoachWaiting view={view} busy={busy} small={small} onShow={() => send({ type: 'reveal', roundId: view.round.id })}>{why}{codes}</CoachWaiting>
    case 'revealed': {
      const { now, before, control } = view
      const page = side.round === now.id ? side.page : ''
      const open = (to: typeof page) => { setSide({ round: now.id, page: to }); scrollTo({ top: 0 }) }
      const next = () => send({ type: 'next', roundId: now.id })
      if (page === 'last') return <LastLine world={madeUp.world} slot={`duck-line-${slot}-${now.id}`} shown={now} fault={fault} busy={busy} onBack={() => open('')} onGo={(line) => send({ type: 'finish', roundId: now.id, ...line })} />
      if (page === 'compare' && before) return (
        <Compare world={madeUp.world} now={now} before={before} control={control} alone={false}>
          <button type="button" className="button" onClick={() => open('last')}>Write the last line</button>
          <button type="button" className="toggle" disabled={busy} onClick={next}>Change the words again</button>
        </Compare>
      )
      const actions = (
        <div className={small ? 'grid gap-3' : 'card grid gap-3'}>
          <p className="m-0">{habitLine(now.habit)}</p>
          {why}
          {before && <button type="button" className="button" onClick={() => open('compare')}>Put both side by side</button>}
          <button type="button" className={before ? 'toggle' : 'button'} disabled={busy} onClick={next}>{before ? 'Change the words again' : 'Change the words'}</button>
          <button type="button" className="toggle" onClick={() => open('last')}>Write the last line</button>
        </div>
      )
      if (small) return <div className="grid gap-3"><p className="m-0 text-xl font-extrabold">{countPlans(now.reading)} {spotLine(now)}</p><p className="m-0">{goalLine(now)}</p>{actions}</div>
      return <Reveal key={now.id} world={madeUp.world} shown={now} sawBefore={sawBefore(now, seen)}>{actions}</Reveal>
    }
    case 'finished': return seen.length
      ? <CardView world={madeUp.world} roomId={slot} line={view.line} card={view.card} shown={seen.at(-1)!}><button type="button" className="button" onClick={onNew}>Open a new room</button></CardView>
      : <p className="card typed m-0 text-2xl font-black">{view.line}</p>
    default: return null
  }
}

function PickHabit({ habits, busy, onPick, children }: { habits: HabitEarly[]; busy: boolean; onPick: (id: string) => void; children: React.ReactNode }) {
  const name = useId()
  const [id, setId] = useState(habits[0]?.id ?? '')
  return (
    <form className="card grid gap-4" onSubmit={(e) => { e.preventDefault(); onPick(id) }}>
      <fieldset className="m-0 grid gap-2 border-0 p-0"><legend className="mb-2 p-0 text-2xl font-black">Pick what they keep doing</legend>
        {habits.map((h) => (
          <label key={h.id} className="choice"><input type="radio" name={name} checked={h.id === id} onChange={() => setId(h.id)} />
            <span><b>{h.team}</b>, {h.map}, {h.side}, {h.ability.toLowerCase()}<span className="block text-base">{share(h.early)}, {dates(h.early)}</span></span></label>
        ))}
        {!habits.length && <p className="m-0">No habit has a round ready yet.</p>}
      </fieldset>
      {children}
      <button className="button justify-self-start" disabled={busy || !id}>Write the sentence</button>
    </form>
  )
}

/** Seconds left until a moment, counted on this device. */
function useLeft(iso: string) {
  const [now, setNow] = useState(Date.now)
  const left = Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000))
  useEffect(() => {
    if (!left) return
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [left])
  return left
}

function CoachWaiting({ view, busy, small, onShow, children }: { view: Extract<View, { phase: 'coach-waiting' }>; busy: boolean; small: boolean; onShow: () => void; children: React.ReactNode }) {
  const { lockedCount: locked, reasonCount: said, round, goals } = view
  const left = useLeft(view.revealFrom)
  const all = locked === 5
  return (
    <div className="grid max-w-[52rem] gap-4">
      <div className={small ? 'grid gap-4' : 'card grid gap-4'}>
        <h1 className="title title-lg" role="status">{locked} of 5 locked</h1>
        <p className="typed m-0 text-2xl leading-tight font-black">"{round.wording}"</p>
        <p className="m-0">{locked > 0 && `${said} of ${locked} said why. `}{!all && left > 0 && 'You can show it when all five lock, or after 30 seconds.'}</p>
        <div className="sealed"><Lock /><p className="m-0">Locked at {clock(round.sealedAt)}, before anyone drew: {goals.map((g) => GOALS.find((x) => x.goal.how === g.how && x.goal.who === g.who)?.say ?? g.how).join('. ')}.</p></div>
        {children}
        <button type="button" className="button justify-self-start" disabled={busy || (!all && left > 0) || locked === 0} onClick={onShow}>{all ? 'Show all five' : left > 0 ? `Show it in ${left} s` : `Show it with ${locked} of 5`}</button>
      </div>
    </div>
  )
}

const Lock = () => <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0" aria-hidden="true"><path d="M7 11V7a5 5 0 0 1 10 0v4" fill="none" stroke="currentColor" strokeWidth="3" /><rect x="4" y="10.500" width="16" height="11.500" rx="3" fill="currentColor" /></svg>
