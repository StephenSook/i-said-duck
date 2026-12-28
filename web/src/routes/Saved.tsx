import type { Draft, Seat, SessionClosed, SessionOpened, Shown } from '@duck/contracts'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { Head } from '../art/Figures.tsx'
import { DrawPad } from '../draw/DrawPad.tsx'
import { ABILITIES, placesFor, world } from '../ground.ts'
import { keep, kept } from '../local/keep.ts'
import { liveSeason } from '../local/liveRoom.ts'
import { lock, open, SessionError, sessionId } from '../local/session.ts'
import { curveOf } from '../map/curve.ts'
import { Arrow, MapView, SET_UP, Spot } from '../map/MapView.tsx'
import { Paths } from '../reveal/Paths.tsx'
import { Picture } from '../reveal/Picture.tsx'
import { nameAt } from '../reveal/plans.ts'
import { groupLine, summary } from '../reveal/say.ts'
import { useRoomFocus } from '../ui/focus.ts'
import { savedHere, SaveSession } from '../ui/SaveSession.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { Words } from './Play.tsx'

const seats = [1, 2, 3, 4, 5] as const
const missing = new SessionError('missing').message
const unsupported = 'This copy of the site cannot draw this round.'
const savedWithoutKey = 'This tab cannot check your first arrow. Ask the coach for help.'
const canDraw = (round: SessionClosed['round']) => liveSeason && placesFor(round.scene) !== null &&
  seats.every(seat => round.scene.players.some(p => p.seat === seat))
const safeMessage = (e: unknown) => e instanceof SessionError ? e.message : 'Could not load this session.'

export function Saved() {
  const id = useLocation().hash.slice(1)
  const [seen, setSeen] = useState('')
  return <Shell title="Saved session" tone={seen === id ? 'night' : 'sun'} bare>
    <div className="grid gap-4">
      {sessionId(id) ? <Visit key={id} id={id} onSeen={setSeen} /> : <Notice>{missing}</Notice>}
      <Mine key={'mine-' + id} id={id} />
    </div>
  </Shell>
}

/** Keyed by the link, so the delete button always belongs to the session on this page. It stays after a delete, to say so. */
function Mine({ id }: { id: string }) {
  const [room] = useState(() => savedHere(id))
  return room && <SaveSession roomId={room} boxed />
}

function Notice({ children }: { children: string }) {
  return <div className="card"><h1 className="m-0 text-2xl font-black">{children}</h1></div>
}

function Visit({ id, onSeen }: { id: string; onSeen: (id: string) => void }) {
  const slot = 'duck-visit-' + id
  const [reply, setReply] = useState<SessionClosed | SessionOpened | null>(null)
  const [problem, setProblem] = useState('')
  const [seat, setSeat] = useState<Seat | null>(null)
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState<string | null>(null)
  const active = useRef(false)
  useEffect(() => {
    let here = true
    const key = kept<unknown>(slot)
    void open(id, sessionId(key) ? key : undefined).then(result => {
      if (!here) return
      if (key !== null && 'round' in result) setProblem(savedWithoutKey)
      else setReply(result)
    }, e => { if (here) setProblem(safeMessage(e)) })
    return () => { here = false }
  }, [id, slot])

  const step = problem ? 'problem' : !reply ? 'loading' : 'session' in reply ? 'shown' : seat ? 'draw' : 'choose'
  useRoomFocus(step)
  useEffect(() => { if (step === 'shown') onSeen(id) }, [step, id, onSeen])

  async function send(draft: Draft) {
    if (active.current || kept(slot) !== null) return
    if (!keep(slot, 'pending')) {
      keep(slot, null)
      setFault('Turn on tab storage to lock your arrow.')
      return
    }
    active.current = true
    setBusy(true)
    setFault(null)
    try {
      const result = await lock(id, draft)
      if (!keep(slot, result.visitorToken)) setFault('Storage is off. Keep this tab open to see these arrows.')
      if (seat) keep(slot + '-draft-' + seat, null)
      setReply(result)
    } catch (e) {
      if (e instanceof SessionError && e.kind === 'drawing') {
        keep(slot, null)
        setFault(e.message)
      } else {
        setProblem(e instanceof SessionError && (e.kind === 'missing' || e.kind === 'server')
          ? e.message : safeMessage(e) + ' ' + savedWithoutKey)
      }
    } finally {
      active.current = false
      setBusy(false)
    }
  }

  if (problem) return <Notice>{problem}</Notice>
  if (!reply) return <Notice>Opening the session.</Notice>
  if ('session' in reply) {
    return reply.session.rounds.every(canDraw) ? <Results reply={reply} fault={fault} /> : <Notice>{unsupported}</Notice>
  }
  const { round } = reply
  if (!canDraw(round)) return <Notice>{unsupported}</Notice>

  if (!seat) return <div className="grid gap-4">
    <Title lines={['Take', 'any seat']} size="xl" stack />
    <div className="card grid gap-4">
      <p className="m-0 text-xl font-extrabold">Draw what you would do. Then see the saved answers.</p>
      <div className="flex flex-wrap gap-2">
        {seats.map(s => <button className="toggle flex items-center gap-2" type="button" key={s} onClick={() => setSeat(s)}><Head seat={s} />Seat {s}</button>)}
      </div>
    </div>
  </div>
  return <div className="card">
    { <DrawPad world={world} round={round} seat={seat} places={placesFor(round.scene)!} slot={slot + '-draft-' + seat}
      roundEndsAt={round.roundEndsAt} abilities={ABILITIES} busy={busy} fault={fault} onLock={draft => void send(draft)}>
      <Words seat={seat} wording={round.wording} notes={round.notes.text} />
    </DrawPad>}
  </div>
}

function stop(draft: Draft) {
  if (draft.hold) return 'stays put'
  const place = nameAt(draft.path.at(-1)!, world.places)
  return place.startsWith('Near ') ? 'ends near ' + place.slice(5) : 'ends at ' + place
}
const ability = (draft: Draft) => draft.stamp?.ability ?? 'no ability'

export function Results({ reply: { session, mine }, fault }: { reply: SessionOpened; fault: string | null }) {
  const round = session.rounds.at(-1)!
  const start = mine.path[0]!
  const seat = round.scene.players.filter(p => p.seat !== null).reduce((nearest, p) =>
    Math.hypot(p.x - start.x, p.y - start.y) < Math.hypot(nearest.x - start.x, nearest.y - start.y) ? p : nearest).seat!
  const old = round.answers.find(a => a.seat === seat)
  const movement = old && (stop(mine) !== stop(old) ? 'The arrows stop in different places.'
    : mine.endLevel !== old.endLevel ? 'The arrows end on different levels.'
    : mine.path.length !== old.path.length || mine.path.some((p, i) => p.x !== old.path[i]?.x || p.y !== old.path[i]?.y)
      ? 'The paths differ.' : '')
  return <div className="grid gap-4">
    <Title lines={['You and', 'the first group']} />
    {fault && <p className="fault m-0" role="alert">{fault}</p>}
    <p className="typed m-0 text-2xl leading-tight font-black">"{round.wording}"</p>
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card grid content-start gap-3">
        <h2 className="m-0 text-2xl font-black">You</h2>
        <MapView world={world} label="Your arrow" showNames={false}>
          <Spot points={round.notes.spot} word={SET_UP} />
          <Arrow path={mine.path} curve={curveOf(mine.path, world, round.notes.spot)} hold={mine.hold} seat={seat} mine />
        </MapView>
        <p className="m-0">Seat {seat} {stop(mine)}. Uses {ability(mine)}.</p>
      </section>
      <section className="card grid content-start gap-3" aria-label="First group">
        <h2 className="m-0 text-2xl font-black">The first group</h2>
        <Group shown={round} />
        <p className="m-0">{old ? <>
      Their seat {seat} {stop(old)}. Uses {ability(old)}. {movement}{' '}
      {mine.leaveAt !== old.leaveAt && `You left at ${mine.leaveAt} s. They left at ${old.leaveAt} s. `}
      {ability(mine) === ability(old) && mine.stamp?.at !== old.stamp?.at && 'You used the ability at different points.'}
    </> : `Their seat ${seat} did not answer.`}</p>
      </section>
    </div>
    {session.rounds.length > 1 && <section className="grid gap-3">
      <h2 className="m-0 text-2xl font-black">Their other rounds</h2>
      <div className="grid gap-4 md:grid-cols-2">{session.rounds.slice(0, -1).map((shown, i) =>
        <section className="card grid gap-3" key={shown.id}>
          <h3 className="m-0 text-xl font-black">Round {i + 1}</h3>
          <p className="typed m-0">"{shown.wording}"</p>
          <Group shown={shown} />
        </section>)}</div>
    </section>}
    <section className="card grid gap-2">
      <h2 className="m-0 text-2xl font-black">The last line</h2>
      <p className="typed m-0">{session.line}</p>
    </section>
  </div>
}

function Group({ shown }: { shown: Shown }) {
  return <>
    <Picture world={world} shown={shown} />
    <Paths world={world} shown={shown} />
    <p className="m-0 text-base">{groupLine(shown, false, undefined, true)}</p>
    {shown.answers.length > 0 && <p className="m-0">{summary(shown)}</p>}
    {shown.seats.filter(s => s.state !== 'answered').map(s => <p className="m-0" key={s.seat}>Seat {s.seat}: {s.state === 'refused' ? 'arrow refused' : 'no answer'}.</p>)}
  </>
}
