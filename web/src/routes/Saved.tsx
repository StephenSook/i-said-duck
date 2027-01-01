import type { Draft, SavedSession, Seat, SessionClosed, SessionOpened, Shown } from '@duck/contracts'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { pointAlong } from '@duck/reader'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Head } from '../art/Figures.tsx'
import { Quiet } from '../art/Quiet.tsx'
import { approval, type PracticeRecord } from '../content.ts'
import { DrawPad } from '../draw/DrawPad.tsx'
import { ABILITIES, placesFor } from '../ground.ts'
import { borrowFloors, giveBackFloors, needsFloors } from '../local/borrow.ts'
import { useFloors } from '../local/inLiveRoom.ts'
import type { World } from '../map/route.ts'
import { SourceTag } from '../ui/SourceTag.tsx'
import { roomLine } from '../local/useSeen.ts'
import { keep, kept } from '../local/keep.ts'
import { localDate, rememberSentence } from '../local/library.ts'
import { afterLock } from '../local/recorded.ts'
import { apply, type Room, SEATS, viewFor } from '../local/room.ts'
import { openRound } from '../local/roundLink.ts'
import { hasOpenPractice, linkOf } from '../local/useSteps.ts'
import { isRoundLink } from '../source/pin.ts'
import { CardDetails } from '../reveal/CardView.tsx'
import { CARD_USE } from '../ui/words.ts'
import { completedRetry, retryRoom, unusedRound } from '../local/retry.ts'
import { Sentences } from '../local/Sentences.tsx'
import { lock, open, restartVisit, SessionError, sessionId } from '../local/session.ts'
import { curveOf } from '../map/curve.ts'
import { Arrow, MapView, SET_UP, Spot } from '../map/MapView.tsx'
import { FeelLine, Paths } from '../reveal/Paths.tsx'
import { Picture, ResultSummary } from '../reveal/Picture.tsx'
import { nameAt } from '../reveal/plans.ts'
import { roundLabel } from '../reveal/history.ts'
import { doneMeans, groupLine, seatState } from '../reveal/say.ts'
import { useRoomFocus } from '../ui/focus.ts'
import { SessionNotice } from '../local/SessionNotice.tsx'
import { findSaved, MissingDelete, savedHere, SaveSession } from '../ui/SaveSession.tsx'
import { Poster } from '../ui/Poster.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { MatchOver } from '../ui/MatchOver.tsx'
import { clearRoom, mayShow, watchMatchEnd } from '../source/matchEnd.ts'
import { Words } from './Play.tsx'

const missing = new SessionError('missing').message
const unsupported = 'This copy of the site cannot draw this round.'
const savedWithoutKey = 'Your first arrow may have arrived too. Both could count.'
const hasSeats = (round: SessionClosed['round']) =>
  SEATS.every(seat => round.scene.players.some(p => p.seat === seat))
const safeMessage = (e: unknown) => e instanceof SessionError ? e.message : 'Could not load this session.'

export function Saved() {
  const url = useLocation()
  const id = url.hash.slice(1)
  const [seen, setSeen] = useState('')
  const [ended, setEnded] = useState('')
  // Deleting here also takes the answers off the page.
  const [deleted, setDeleted] = useState('')
  if (isRoundLink(url)) return <Shell title="Shared practice" tone="sky" bare>
    <SharedRound key={url.hash} link={location.href} />
  </Shell>
  if (id && ended === id) return <MatchOver />
  return <Shell title="Saved session" tone={seen && seen === id && deleted !== id ? 'night' : 'sun'} bare>
    {sessionId(id) && deleted !== id ? <Visit key={id} id={id} onSeen={setSeen} onEnd={setEnded} /> : <Notice>{missing}</Notice>}
    <Mine key={'mine-' + id} id={id} onGone={() => setDeleted(id)} />
  </Shell>
}

function SharedRound({ link }: { link: string }) {
  const [room, setRoom] = useState<Room | null | undefined>()
  useEffect(() => {
    let here = true
    void openRound(link, url => {
      if (here && location.href === link) history.replaceState(history.state, '', url)
    }).then(value => { if (here) setRoom(value) }, () => { if (here) setRoom(null) })
    return () => { here = false }
  }, [link])
  useRoomFocus(room === undefined ? 'loading' : 'ready')
  return room === undefined ? <p role="status">Opening the round.</p> : <RoundResult room={room} />
}

export function RoundResult({ room }: { room: Room | null }) {
  const [pending] = useState(hasOpenPractice)
  const result = room && viewFor('coach', room)
  if (!room || result?.phase !== 'finished') return <Poster coach="listens">
    <h1 className="mt-0 text-2xl font-black">This round link does not work.</h1>
    <Link className="button" reloadDocument to="/" target={pending ? '_blank' : undefined} rel="noopener">Start</Link>
  </Poster>
  const { world } = room.content
  const first = room.shown[0]!
  const last = room.shown.at(-1)!
  const now = { ...room.now, sceneId: first.scene.id, wording: first.wording, goals: first.goals }
  const draw = linkOf({ room: { ...room, now, phase: 'drawing' }, side: '' })
  return <div className="mx-auto grid w-full max-w-6xl gap-4">
    <Title lines={['Shared practice']} />
    {pending && <p className="m-0 font-bold">Your practice is still here. Try this one in a new tab.</p>}
    <div className={room.shown.length > 1 ? 'grid gap-4 md:grid-cols-2' : 'mx-auto grid w-full max-w-2xl'}>
      {room.shown.map((s, i) => <section key={s.id} className="card grid content-start gap-3">
        <h2 className="m-0 text-xl font-black">{room.shown.length === 2 ? (i ? 'After' : 'Before') : roundLabel(s)}</h2>
        <p className="typed m-0 text-2xl font-black">"{s.wording}"</p>
        <Group world={world} shown={s} shared />
      </section>)}
    </div>
    <section className="card result-card grid gap-4">
      <h2 className="m-0 text-xl font-black">The card</h2>
      <p className="typed m-0 text-2xl font-extrabold">{result.line}</p>
      <p className="typed m-0 font-bold">{doneMeans(last, world, result.card)}</p>
      <FeelLine shown={last} />
      <CardDetails world={world} shown={last} card={result.card} shared />
      <p className="m-0 text-base">{CARD_USE}</p>
      <Link className="button justify-self-start" reloadDocument to={'/?practice' + draw} target={pending ? '_blank' : undefined} rel="noopener">Try it yourself</Link>
    </section>
  </div>
}

/** Keyed by the link, so the delete button always belongs to the session on this page. It stays after a delete, to say so. */
function Mine({ id, onGone }: { id: string; onGone: () => void }) {
  const [{ room, unreadable }] = useState(() => findSaved(id))
  if (!room && !unreadable) return null
  return <div className="mt-4 grid gap-4">
    {room ? <><SaveSession roomId={room} boxed onGone={onGone} /><SessionNotice roomId={room} /></> : <MissingDelete />}
  </div>
}

function Notice({ children, again }: { children: string; again?: () => void }) {
  const gone = children === missing
  const lines = gone ? ['This session is', 'missing or', 'was deleted.'] : ['Cannot open', 'this session']
  return <Poster title={<Title lines={lines} size="xl" stack />} player={<Quiet what="unplugged" />}>
    <div className="grid gap-4">
      <p className="m-0">{gone ? 'Ask the coach for a new link.' : children}</p>
      <div className="flex flex-wrap gap-2">
        {again && <button type="button" className="button" onClick={again}>{children === savedWithoutKey ? 'Draw it again' : 'Try again'}</button>}
        <Link className={again ? 'toggle' : 'button'} to="/">First page</Link>
      </div>
    </div>
  </Poster>
}

const scenesOf = (reply: SessionClosed | SessionOpened) => 'round' in reply ? [reply.round.scene] : reply.session.rounds.map(r => r.scene)

function Visit({ id, onSeen, onEnd }: { id: string; onSeen: (id: string) => void; onEnd: (id: string) => void }) {
  const slot = 'duck-visit-' + id
  const [reply, setReply] = useState<SessionClosed | SessionOpened | null>(null)
  const [problem, setProblem] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [seat, setSeat] = useState<Seat | null>(null)
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState<string | null>(null)
  const active = useRef(false)
  const here = useRef(false)
  const stop = useRef<() => void>(undefined)
  const end = useCallback(() => {
    here.current = false
    stop.current?.()
    giveBackFloors('saved', id)
    clearRoom(id)
    onEnd(id)
  }, [id, onEnd])
  const ready = useCallback(async (result: SessionClosed | SessionOpened) => {
    const scenes = scenesOf(result)
    if (scenes.every(s => s.madeUp)) return here.current
    stop.current ??= watchMatchEnd(end)
    const allowed = () => here.current && mayShow(false, Date.now())
    if (allowed() && needsFloors('saved', id, scenes)) await borrowFloors('saved', id)
    if (here.current && !allowed()) end()
    return allowed()
  }, [end, id])
  useEffect(() => {
    let cancelled = false
    here.current = true
    const key = kept<unknown>(slot)
    void open(id, sessionId(key) ? key : undefined).then(async result => {
      if (cancelled) return
      if (!await ready(result) || cancelled) return
      if (key !== null && 'round' in result) setProblem(savedWithoutKey)
      setReply(result)
    }, e => {
      if (cancelled) return
      setProblem(safeMessage(e))
    })
    return () => {
      cancelled = true
      here.current = false
      stop.current?.()
      stop.current = undefined
      giveBackFloors('saved', id)
    }
  }, [id, slot, attempt, ready, end])

  const floors = useFloors(reply && 'round' in reply ? [reply.round.scene] : [])
  const loading = !reply || floors === 'loading'
  const step = problem || !floors ? 'problem' : loading ? 'loading' : 'session' in reply ? 'shown' : seat ? 'draw' : 'choose'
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
      if (here.current && await ready(result)) setReply(result)
    } catch (e) {
      // Only a request we never sent or a rejected drawing is safe to repeat.
      if (e instanceof SessionError && (e.kind === 'offline' || e.kind === 'drawing')) {
        keep(slot, null)
        setFault(e.message)
      } else {
        setProblem(e instanceof SessionError && e.kind === 'missing' ? missing : savedWithoutKey)
      }
    } finally {
      active.current = false
      setBusy(false)
    }
  }

  if (reply && 'round' in reply && !mayShow(reply.round.scene.madeUp, Date.now())) return <MatchOver />
  if (problem === missing) return <Notice>{savedHere(id) ? 'This link no longer works.' : missing}</Notice>
  if (problem === savedWithoutKey) return <Notice again={() => {
    restartVisit(id)
    setSeat(null)
    setProblem('')
  }}>{problem}</Notice>
  if (problem) return <Notice again={() => { setProblem(''); setAttempt(n => n + 1) }}>{problem}</Notice>
  if (reply && 'session' in reply) return <Results reply={reply} fault={fault} />
  if (!floors || (reply && !hasSeats(reply.round))) return <Notice>{unsupported}</Notice>

  // Keep the space of the label and the seat row until the round and its floor arrive.
  if (loading || !seat) return <>
    <div className={reply ? '' : 'invisible'}><SourceTag from="counted" madeUp={reply ? reply.round.scene.madeUp : true} /></div>
    <Poster player={<Quiet what="seats" />}
      title={<Title key={step} lines={loading ? ['Opening', 'the session.'] : ['Take', 'any seat']} size="xl" stack />}>
      <div className="grid gap-4" aria-busy={loading}>
        <p className="m-0 text-xl font-extrabold">Draw what you would do. Then see the saved answers.</p>
        <div className={`flex flex-wrap gap-2 ${loading ? 'invisible' : ''}`}>
          {SEATS.map(s => <button className="toggle flex items-center gap-2" type="button" key={s} disabled={loading} onClick={() => setSeat(s)}><Head seat={s} />Seat {s}</button>)}
        </div>
      </div>
    </Poster>
  </>
  const { round } = reply
  const world = floors[0]!
  return <>
    <SourceTag from="counted" madeUp={round.scene.madeUp} />
    <div className="card">
      <DrawPad world={world} round={round} seat={seat} places={placesFor(round.scene, world, seat)!} slot={slot + '-draft-' + seat}
        roundEndsAt={round.roundEndsAt} abilities={ABILITIES} busy={busy} fault={fault} onLock={draft => void send(draft)}>
        <Words seat={seat} wording={round.wording} notes={round.notes.text} />
      </DrawPad>
    </div>
  </>
}

const ability = (draft: Draft) => draft.stamp?.ability ?? 'no ability'
/** Two paths of other lengths can use a tool at the same point, so compare the points and not the shares. */
export function otherPoint(a: Draft, b: Draft) {
  if (!a.stamp || !b.stamp) return false
  const [p, q] = [pointAlong(a.path, a.stamp.at), pointAlong(b.path, b.stamp.at)]
  return a.endLevel !== b.endLevel || Math.hypot(p.x - q.x, p.y - q.y) > constants.tolerance
}

export function Results({ reply: { session, mine }, fault }: { reply: SessionOpened; fault: string | null }) {
  const round = session.rounds.at(-1)!
  const [retry, setRetry] = useState<PracticeRecord | null>(null)
  const [progress, setProgress] = useState<Room | null>(null)
  const worlds = useFloors(session.rounds.map(r => r.scene))
  if (!mayShow(session.rounds.every(r => r.scene.madeUp), Date.now())) return <MatchOver />
  if (!worlds || !session.rounds.every(hasSeats)) return <Notice>{unsupported}</Notice>
  if (worlds === 'loading') return <div className="card quiet-wait" role="status">Opening the session.</div>
  const world = worlds.at(-1)!
  function stop(draft: Draft) {
    if (draft.hold) return 'stays put'
    const place = nameAt(draft.path.at(-1)!, world.places)
    return place.startsWith('Near ') ? 'ends near ' + place.slice(5) : 'ends at ' + place
  }
  if (retry) return <><SourceTag from="counted" madeUp={retry.scene.madeUp} /><Retry session={session} other={retry} progress={progress} back={room => {
    setProgress(room.phase === 'drawing' ? room : null)
    setRetry(null)
  }} /></>
  const other = unusedRound(session.rounds, session.id)
  const start = mine.path[0]!
  const seat = round.scene.players.filter(p => p.seat !== null).reduce((nearest, p) =>
    Math.hypot(p.x - start.x, p.y - start.y) < Math.hypot(nearest.x - start.x, nearest.y - start.y) ? p : nearest).seat!
  const old = round.answers.find(a => a.seat === seat)
  const movement = old && (stop(mine) !== stop(old) ? 'The arrows stop in different places.'
    : mine.endLevel !== old.endLevel ? 'The arrows end on different levels.'
    : mine.path.length !== old.path.length || mine.path.some((p, i) => p.x !== old.path[i]?.x || p.y !== old.path[i]?.y)
      ? 'The paths differ.' : '')
  return <div className="grid gap-4">
    <SourceTag from="counted" madeUp={round.scene.madeUp} />
    <Title lines={['You and', 'the saved answers']} />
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
      <section className="card grid content-start gap-3" aria-label="Saved answers">
        <h2 className="m-0 text-2xl font-black">Saved answers</h2>
        <Group world={world} shown={round} />
        {old ? <p className="m-0">
          Seat {seat} {stop(old)}. Uses {ability(old)}. {movement}{' '}
          {mine.leaveAt !== old.leaveAt && `You left at ${mine.leaveAt} s. They left at ${old.leaveAt} s. `}
          {ability(mine) === ability(old) && otherPoint(mine, old) && 'You used the ability at different points.'}
        </p> : round.seats.some(s => s.seat === seat && s.state === 'no-answer') && <p className="m-0">Seat {seat} did not answer.</p>}
      </section>
    </div>
    {session.rounds.length > 1 && <section className="grid gap-3">
      <h2 className="m-0 text-2xl font-black">Other saved rounds</h2>
      <div className="grid gap-4 md:grid-cols-2">{session.rounds.slice(0, -1).map((shown, i) =>
        <section className="card grid gap-3" key={shown.id}>
          <h3 className="m-0 text-xl font-black">{roundLabel(shown)}</h3>
          <p className="typed m-0">"{shown.wording}"</p>
          <SourceTag from="counted" madeUp={shown.scene.madeUp} />
          <Group world={worlds[i]!} shown={shown} />
        </section>)}</div>
    </section>}
    <section className="card grid gap-2">
      <h2 className="m-0 text-2xl font-black">The last line</h2>
      <p className="typed m-0">{roomLine(session, round)}</p>
      <p className="typed m-0 font-bold">{doneMeans(round, world, session.card)}</p>
      {other ? <button className="button justify-self-start" type="button" onClick={() => setRetry(other)}>Try a similar round</button>
        : <p className="m-0">No other round for this habit.</p>}
      {savedHere(session.id) && <Sentences />}
    </section>
  </div>
}

function Group({ world, shown, alone = false, shared = false }: { world: World; shown: Shown; alone?: boolean; shared?: boolean }) {
  return <>
    <Picture world={world} shown={shown} />
    <FeelLine shown={shown} />
    <Paths world={world} shown={shown} />
    <p className="m-0 text-base">{shared ? 'One person. Made-up round.' : groupLine(shown, alone, undefined, !alone)}</p>
    {shown.answers.length > 0 && <ResultSummary shown={shown} />}
    {shown.seats.filter(s => s.state !== 'answered').map(s => <p className="m-0" key={s.seat}>Seat {s.seat}: {seatState[s.state]}.</p>)}
  </>
}

export function Retry({ session, other, progress, back }: { session: SavedSession; other: PracticeRecord; progress: Room | null; back: (room: Room) => void }) {
  const last = session.rounds.at(-1)!
  const [room, setRoom] = useState(() => progress?.now.sceneId === other.scene.id ? progress : retryRoom(last, other))
  const { world } = room.content
  const [wording, setWording] = useState(last.wording)
  const [fault, setFault] = useState<string | null>(null)
  const seat = SEATS.find(s => !room.now.answers.some(a => a.seat === s))
  const roundId = room.now.id
  useRoomFocus(room.phase + seat)

  function play(...[role, msg]: [Parameters<typeof apply>[1], Parameters<typeof apply>[2]]) {
    const step = apply(room, role, msg, { now: Date.now() })
    if ('refused' in step) return setFault(step.refused.why + ' ' + step.refused.fix)
    setFault(null)
    const next = afterLock(step.room)
    if (next.phase === 'revealed') {
      completedRetry(session.id, other.scene.id)
      if (savedHere(session.id)) rememberSentence(session.id, next.shown[0]!, room.id)
    }
    setRoom(next)
  }

  const close = <button className="toggle justify-self-start" type="button" onClick={() => back(room)}>Back to saved arrows</button>
  if (room.phase === 'writing') return <Poster form coach="rewrites" title={<Title lines={['Try a', 'similar', 'round']} size="xl" />}>
    <div className="grid gap-4">
      {other.approvedAt && <p className="m-0 text-base">{approval(other)}</p>}
      <label className="grid gap-1"><b>One sentence for tomorrow</b>
        <textarea className="field" rows={2} maxLength={200} value={wording} onChange={e => setWording(e.target.value)} />
      </label>
      <p className="m-0">{other.scene.madeUp && 'Made-up round. '}Draw one or more seats. These arrows stay in this tab.</p>
      {fault && <p className="fault m-0" role="alert">{fault}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="button" type="button" onClick={() => play('coach', { type: 'seal', wording, goals: last.goals, roundId })}>Draw what you would do</button>
        {close}
      </div>
    </div>
  </Poster>
  const view = seat && viewFor(seat, room)
  if (seat && view?.phase === 'drawing') {
    const { round } = view
    return <div className="card grid gap-3">
      <DrawPad key={seat} world={world} round={round} seat={seat} places={placesFor(round.scene, world, seat)!}
        roundEndsAt={round.roundEndsAt} abilities={ABILITIES} fault={fault} onLock={draft => play(seat, { type: 'lock', roundId, draft })}>
        <Words seat={seat} wording={round.wording} notes={round.notes.text} />
      </DrawPad>
      {room.now.answers.length > 0 && <button className="button justify-self-start" type="button" onClick={() => play('coach', { type: 'reveal', roundId })}>Show it with {room.now.answers.length} of 5</button>}
      {close}
    </div>
  }
  const now = room.shown[0]!
  return <div className="grid gap-4">
    <Title lines={['Side by side']} />
    <div className="grid gap-4 md:grid-cols-2">
      {[last, now].map(s => <section key={s.scene.id} className="card grid content-start gap-3">
        <h2 className="m-0 text-2xl font-black">{s === now ? 'Your new arrows' : 'Saved answers'}</h2>
        <time dateTime={s.sealedAt}>{localDate(s.sealedAt)}</time>
        <p className="typed m-0">"{s.wording}"</p>
        <Group world={world} shown={s} alone={s === now} />
      </section>)}
    </div>
    <div className="card grid gap-3">
      <p className="m-0">You can see if the plans changed. We cannot tell if the words helped.</p>
      {close}
      {savedHere(session.id) && <Sentences />}
    </div>
  </div>
}
