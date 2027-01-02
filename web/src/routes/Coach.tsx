import { bundled } from '../source/pin.ts'
import { SavedCards } from '../coach/Cards.tsx'
import { Guide } from '../coach/Guide.tsx'
import { SeasonChange } from './SeasonChange.tsx'
import { describe } from '../map/describe.ts'
import type { Card, Goal, HabitEarly, RoomCreated, Seat, View } from '@duck/contracts'
import { useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { madeUp } from '../content.ts'
import { MAX_ROUNDS, type ReadRound } from '../local/room.ts'
import { recordingsForScene } from '../local/recorded.ts'
import { opensAt, pageTime } from '../local/clock.ts'
import { keep, kept } from '../local/keep.ts'
import { sealCode } from '../local/seal.ts'
import { connect, useLink, writingKey } from '../local/link.ts'
import { joinedHere, openRoom, type OpenRoom } from '../local/tabs.ts'
import { useVisitReady, retryVisit, recentCoach, type CoachTicket, watchTickets } from '../local/liveTicket.ts'
import { openCoachRoom, roundChoice } from '../local/coachRoom.ts'
import { roomKind, roomSeason } from '../local/roomKind.ts'
import { InLiveRoom, lobbySource, useRoomContent } from '../local/inLiveRoom.ts'
import { dialLive } from '../local/liveRoom.ts'
import { MatchOver } from '../ui/MatchOver.tsx'
import { LineNote, roomEnded, RoomWait, RoomRound } from '../ui/Join.tsx'
import type { Side } from '../local/useSteps.ts'
import { roomLine, sawBefore, useSeen } from '../local/useSeen.ts'
import { MapView, SET_UP, Spot } from '../map/MapView.tsx'
import { CardView } from '../reveal/CardView.tsx'
import { Compare } from '../reveal/Compare.tsx'
import { Reveal } from '../reveal/Reveal.tsx'
import { ResultSummary } from '../reveal/Picture.tsx'
import { groupLine } from '../reveal/say.ts'
import { FirstWords, lastAction, LastLine } from '../ui/CoachForms.tsx'
import { Reword } from '../local/Reword.tsx'
import { Peek, Poster } from '../ui/Poster.tsx'
import { SessionNotice } from '../local/SessionNotice.tsx'
import { SaveSession } from '../ui/SaveSession.tsx'
import { dayEnds } from '../ui/roomsAgain.ts'
import { SeatCodes } from '../ui/SeatCodes.tsx'
import { firstWords, useSentence } from '../ui/Sentence.tsx'
import { useRoomFocus } from '../ui/focus.ts'
import { Shell } from '../ui/Shell.tsx'
import { answerSource } from '../ui/source.ts'
import { PickedBecause, SourceTag } from '../ui/SourceTag.tsx'
import { Title } from '../ui/Title.tsx'
import { habitLine } from '../ui/habitLine.ts'
import { GOALS, clock, dates, mixedPatches, nice, readable, share } from '../ui/words.ts'
import type { ScreenProps } from './Play.tsx'

/** Opens a live room if a server answers. A practice room lives in this tab. */
export function Coach() {
  return useVisitReady('coach') ? <CoachRoom /> : <RoomWait />
}

function CoachRoom() {
  const [params, setParams] = useSearchParams()
  const roomId = params.get('room')
  const direct = !roomId && params.has('made-up')
  const showCards = useLocation().hash === '#saved-cards' && !roomId
  const [unsaved, setUnsaved] = useState<RoomCreated | null>(null)
  const savedTicket = useMemo(() => {
    if (unsaved && (!roomId || unsaved.roomId === roomId)) return { ...unsaved, season: bundled }
    const recent = recentCoach(roomId)
    if (!roomId || roomKind(roomId) !== 'practice') return recent
    const old = kept<RoomCreated & { season: string }>(`duck-coach-${roomId}`)
    return old?.roomId === roomId ? old : null
  }, [roomId, unsaved])
  const resume = !roomId && savedTicket
  const canReturn = useSyncExternalStore(watchTickets, () => !!resume && (resume.roomId === unsaved?.roomId || !!recentCoach(resume.roomId)), () => false)
  const seasonId = roomSeason(roomId)
  const mismatch = savedTicket?.season && savedTicket.season !== seasonId ? savedTicket.season : null
  const ticket = roomId && savedTicket?.season === seasonId ? savedTicket : null
  const live = roomKind(ticket?.roomId ?? roomId) === 'live'
  const [room, setRoom] = useState<OpenRoom | 'elsewhere' | 'broken' | null>(null)
  const [saved, setSaved] = useState(true)
  const [opening, setOpening] = useState(false)
  const [trying, setTrying] = useState(false)
  const [switchFailed, setSwitchFailed] = useState(false)
  // The room that opened because the server allowed no more new rooms.
  const [limited, setLimited] = useState({ room: '', until: 0 })
  const attempt = useRef<AbortController | null>(null)
  const open = useCallback((stay: boolean, madeUp = false) => {
    if (attempt.current) return
    const cancel = new AbortController()
    attempt.current = cancel
    setSwitchFailed(false)
    if (stay) setTrying(true)
    else setOpening(true)
    let limit = 0
    // The initial visit check came before the offer. Check again on an explicit new room.
    const retry = roomId || resume ? retryVisit() : undefined
    void Promise.resolve(retry).then(() => openCoachRoom(cancel.signal, { madeUp, stay }, () => { limit = dayEnds() })).then(result => {
      if (attempt.current !== cancel) return
      setOpening(false)
      setTrying(false)
      attempt.current = null
      if (!result) {
        if (live) setSwitchFailed(!cancel.signal.aborted)
        else setLimited({ room: limit ? roomId! : '', until: limit })
        return
      }
      if (result.live) setUnsaved(result.saved ? null : result.ticket)
      setSaved(result.saved)
      setLimited({ room: limit ? result.ticket.roomId : '', until: limit })
      setParams({ room: result.ticket.roomId }, { replace: true })
    })
  }, [setParams, roomId, resume, live])
  const fresh = useCallback(() => open(false, direct), [open, direct])
  const earlier = useSyncExternalStore(watchTickets, () => live ? null : unsaved?.roomId ?? recentCoach()?.roomId ?? null, () => null)
  useEffect(() => {
    if (!roomId && !resume && !showCards) {
      let on = true
      queueMicrotask(() => { if (on) fresh() })
      return () => { on = false }
    }
  }, [roomId, resume, showCards, fresh])
  // A late answer must not replace a room that the coach went to in the meantime.
  useEffect(() => () => {
    attempt.current?.abort()
    attempt.current = null
    setOpening(false)
    setTrying(false)
    setSwitchFailed(false)
  }, [roomId, direct])
  useEffect(() => {
    if (!ticket || live) return
    let here: OpenRoom | null = null
    let on = true
    void openRoom({ ticket, content: madeUp, tabs: true, onSave: setSaved }).then((r) => { if (on) { here = r; setRoom(r ?? 'elsewhere') } else r?.close() }).catch(() => { if (on) setRoom('broken') })
    return () => { on = false; here?.close(); setRoom(null) }
  }, [ticket, live])
  const dial = live ? dialLive : room && room !== 'elsewhere' && room !== 'broken' ? room.dial : null
  const make = useCallback(() => connect({ roomId: ticket!.roomId, token: ticket!.coachToken, ticket: ticket!, dial: dial!, remember: false }), [ticket, dial])
  const link = useLink(ticket && dial ? make : null)
  const lost = room === 'broken' || roomId !== null && !ticket
  const ended = live && roomEnded(link.at)
  const { view } = link
  const joined = live && view?.phase === 'lobby' && view.seats.some(s => s.joined)
  useLayoutEffect(() => {
    // A seat can arrive while the new ticket is on its way, then get a replacement code.
    if (joined) keep('duck-lobby-joined', roomId)
    if (trying && live && (joined || link.at !== 'open' || view?.phase !== 'lobby')) attempt.current?.abort()
  }, [joined, roomId, trying, live, link.at, view?.phase])
  const fault = switchFailed && view?.phase === 'lobby' ? 'Could not switch rounds. This room is still open.' : link.fault
  const finished = view?.phase === 'finished'
  // The answer is on night. The pages beside it, where the coach writes, are on sky.
  const [aside, setAside] = useState(false)
  if (link.matchEnded) return <><MatchOver />{roomId && <SaveSession key={roomId} roomId={roomId} boxed />}</>

  return (
    <Shell tone={view?.phase === 'finished' || view?.phase === 'revealed' && !aside ? 'night' : 'sky'} title="Coach" loops={view?.phase !== 'coach-waiting'}>
      {!opening && ticket && live && (view || link.at !== 'joining') && <LineNote link={link} live />}
      {!saved && !ended && <p className="fault mt-0 mb-3" role="status">Not saved. Keep this page open to keep your place.</p>}
      {!opening && ended && !finished && <button type="button" className="toggle mb-4 self-start" onClick={fresh}>Open a new room</button>}
      {opening ? <RoomWait /> : resume || showCards ? (
        <Poster coach="listens" title={<Title lines={['Coach room']} size="xl" />}><div className="grid justify-items-start gap-3">
          {showCards && <SavedCards expanded />}
          {resume && canReturn && <button type="button" className="button" onClick={() => setParams({ room: resume.roomId }, { replace: true })}>Go back to your room</button>}
          <button type="button" className="toggle" onClick={fresh}>Open a new room</button>
        </div></Poster>
      )
        : mismatch || link.mismatch ? <SeasonChange wanted={mismatch ?? link.mismatch!} /> : lost || room === 'elsewhere' ? (
        <Poster coach="listens" title={<Title lines={room === 'broken' ? ["Can't load", 'room'] : lost ? ['That room', 'is not here'] : ['Open in', 'another tab']} size="xl" stack />}><div className="grid gap-4">
          <p className="m-0">{room === 'broken' ? 'The saved room could not be read. Open a new room to start again.' : lost ? live ? 'Open the room in the browser that made it.' : 'A practice room lives in the tab that opened it.' : 'This room is already open in another tab of this browser.'}</p>
          <button type="button" className="button justify-self-start" onClick={fresh}>Open a new room</button>
        </div></Poster>
      ) : view && ticket ? <RoomRound live={live} view={view}><CoachScreen advancedFrom={link.advancedFrom} onRead={!live && room && typeof room === 'object' ? room.read : undefined} key={ticket.roomId} view={view} send={link.send} fault={ended ? null : fault} ended={ended} connected={link.at === 'open'} busy={link.waiting || link.held || trying} slot={ticket.roomId} ticket={link.ticket ?? ticket} pendingCode={link.pendingCode} limit={limited.room === ticket.roomId ? limited.until : 0} trying={trying} onSwitch={made => open(true, made)} noLive={!live && <>
          <button type="button" className="toggle" onClick={() => open(true)}>Try again</button>
          {earlier && <button type="button" className="toggle" onClick={() => setParams({ room: earlier }, { replace: true })}>Go back to your room</button>}
        </>} onNew={fresh} onAside={setAside} onSave={setSaved} /></RoomRound>
        : (link.at === 'joining' || !live) && <RoomWait />}
      {live && roomId && !finished && <SaveSession key={roomId} roomId={roomId} boxed />}
      {live && roomId && <SessionNotice key={'notice-' + roomId} roomId={roomId} />}
    </Shell>
  )
}

function rewriteFrom(slot: string, roundId: string, before: string) {
  const saved = kept<{ from: string; before: string }>(slot)
  if (!saved || saved.before !== before || typeof saved.from !== 'string' || !/^round-[1-9]\d*$/.test(saved.from)) return null
  return roundId === 'round-' + (Number(saved.from.slice(6)) + 1) ? saved.from : null
}

/** `small` is for the page where every screen shows side by side: the big screen there already has the picture. */
export function CoachScreen({ advancedFrom, limit = 0, trying = false, noLive, alone = false, view, send, fault, busy, connected = true, ended = false, slot, ticket, pendingCode, small = false, onNew, onSwitch, onAside, onSave, onRead, initialSide = '', onSide }: ScreenProps & {
  advancedFrom?: string | undefined; limit?: number; trying?: boolean; noLive?: ReactNode; alone?: boolean; ticket: CoachTicket | null; pendingCode?: Seat; small?: boolean; onNew: () => void; onAside?: (aside: boolean) => void
  onRead?: ReadRound; onSave?: (saved: boolean) => void; onSwitch?: (madeUp: boolean) => void
  view: View & { redo?: Card; joined?: Seat[] }; connected?: boolean; initialSide?: Side; onSide?: (side: Side) => void
}) {
  const live = useContext(InLiveRoom)
  const seen = useSeen(view, `duck-seen-${slot}-coach`)
  const content = useRoomContent(view, seen)
  const [side, setSide] = useState({ round: view.phase === 'revealed' ? view.now.id : '', page: view.redo ? 'last' as const : initialSide })
  const [rewrite, setRewrite] = useState('')
  const rewriting = !ended && view.phase === 'revealed' && rewrite === view.now.id
  const rewriteSlot = `duck-words-${slot}-rewrite`
  const [pickFrom, setPickFrom] = useState('')
  const picking = view.phase === 'writing' && view.habit.id === pickFrom
  if (pickFrom && !picking) setPickFrom('')
  const form = live && view.phase === 'writing' ? writingKey(view) : rewriting ? rewrite : ''
  const [check, setCheck] = useState({ form, changed: false, pick: '' })
  if (form !== check.form) {
    const pickedHere = view.phase === 'writing' && check.pick === view.habit.id
    setCheck({ form, changed: !!form && !!check.form && !pickedHere && advancedFrom !== check.form, pick: '' })
  }
  const review = check.changed && <div className="flex flex-wrap items-center gap-2" role="alert">
    <span>The round changed.</span>
    <button type="button" className="toggle" onClick={() => setCheck({ form, changed: false, pick: '' })}>I checked it</button>
  </div>
  // Practice rooms only send choices in the lobby.
  const [lobby, setLobby] = useState<HabitEarly[] | null>(null)
  if (!live && ticket && view.phase === 'lobby' && view.habits !== lobby) setLobby(view.habits)
  const [savedJoined] = useState(() => !ticket ? null : live ? recentCoach(slot)?.joined : joinedHere(slot))
  const legacy = view.phase === 'writing' && !view.seats
  const joined = live ? ticket?.joined ?? savedJoined
    : view.phase === 'lobby' ? view.seats.filter(s => s.joined).map(s => s.seat) : view.joined ?? savedJoined
  const page = view.phase === 'revealed' && side.round === view.now.id && !(ended && side.page === 'last') ? side.page : ''
  const aside = page !== '' || rewriting
  useEffect(() => onAside?.(aside), [aside, onAside])
  const step = `${view.phase}-${'roundId' in view ? view.roundId : ''}`
  useRoomFocus(content === 'loading' ? 'loading' : step + page + picking + rewriting, small ? 'coach' : undefined)
  const why = fault && <p className="fault m-0" role="alert">{fault}</p>
  const list = !ended && ticket && <SeatCodes ticket={ticket} joined={joined ?? null} fallback={!live && view.phase === 'lobby' && (noLive || true)} limit={limit} trying={trying}
    uncertain={live && (legacy || view.phase === 'coach-waiting' || view.phase === 'revealed')} disabled={busy || !connected} pendingCode={pendingCode}
    onNewCode={live && !legacy ? seat => send({ type: 'new-code', seat }) : undefined} />
  const codes = list && <details className="card codes" onKeyDown={e => {
    if (e.key === 'Escape') {
      e.currentTarget.open = false
      e.currentTarget.querySelector('summary')?.focus()
    }
  }}><summary>Seat codes</summary>{list}</details>
  const extraCodes = live && !legacy && codes
  const wide = small ? '' : 'lg:grid-cols-2 lg:gap-6'

  if (content === 'loading') return <RoomWait />
  if (!content) return <SeasonChange wanted={bundled} />
  const { world } = content
  switch (view.phase) {
    case 'lobby': return ended ? null : (
      <div className={`grid items-start gap-4 ${wide}`}>
        <Title lines={['Open the', 'five seats']} className="title-row lg:col-span-2" />
        <div className="card lg:col-start-1">{list}</div>
        <PickHabit habits={view.habits ?? []} busy={busy} onPick={(habitId) => send({ type: 'pick', habitId })}
          change={live && connected && onSwitch && !view.seats.some(s => s.joined) ? { slot, onSwitch } : undefined}>{why}</PickHabit>
        <Guide />
        <SavedCards />
      </div>
    )
    case 'writing': {
      const runs = alone ? recordingsForScene(madeUp, view.scene.id) : []
      const old = view.before
      const patches = live ? mixedPatches(view.habit.boxes, 'early') : ''
      const note = view.notes.text
      const from = old && live && rewriteFrom(rewriteSlot, view.roundId, old.id)
      const draft = from ? `duck-words-${slot}-after-${from}`
        : `duck-words-${slot}-${view.roundId}${ticket && !old ? '-' + view.habit.id : ''}`
      if (ended) return <>
        <DraftWords slot={draft} />
        {old && <Reveal world={content.before} shown={old} sawBefore={sawBefore(old, seen)} />}
      </>
      const submit = (wording: string, goals: Goal[]) => {
        if (!check.changed && !busy) send({ type: 'seal', roundId: view.roundId, wording, goals })
      }
      if (old) return <><Reword runs={runs} world={content.before} key={draft} slot={draft} old={old} rounds={seen} fault={fault} busy={busy} review={review} onGo={submit} />{extraCodes}</>
      const habits = live ? view.habits : lobby
      const canPick = !!habits?.length && (live || habits.length > 1 && habits.some(h => h.id === view.habit.id))
      if (picking && canPick) return <>
        <Title lines={['Change habit']} />
        <PickHabit habits={habits} current={view.habit.id} busy={busy} onPick={habitId => {
          if (habitId === view.habit.id) setPickFrom('')
          else {
            setCheck({ ...check, pick: habitId })
            send({ type: 'pick', habitId })
          }
        }}>{why}</PickHabit>
        {extraCodes}
      </>
      return (
        <Poster form coach="rewrites" title={!small && <Title lines={['Say it in', 'one sentence']} />} below={!small && codes}><div className={`grid items-start gap-4 ${wide}`}>
          <div className="grid gap-3">
            <MapView world={world} scene={view.scene} label={describe(world, view.scene, view.notes.spot)} showNames={false}><Spot points={view.notes.spot} word={SET_UP} /></MapView>
            <PickedBecause sceneId={view.scene.id} />
            <SourceTag from="counted" madeUp={view.scene.madeUp} />
            <p className="m-0">{readable(note)}{patches && !note.includes(patches) && patches.slice(1)}</p>
          </div>
          <div className="grid gap-4">
            {canPick && <button type="button" className="toggle justify-self-start" disabled={busy} onClick={() => setPickFrom(view.habit.id)}>Change habit</button>}
            <FirstWords runs={runs} key={draft} sceneId={live ? '' : view.scene.id} example={firstWords(view.habit)} filled={small} slot={draft} fault={fault} busy={busy} review={review} onGo={submit} />
          </div>
        </div></Poster>
      )
    }
    case 'coach-waiting': return ended
      ? <p className="card typed m-0 text-2xl font-black">"{view.round.wording}"</p>
      : <CoachWaiting key={view.round.id} room={slot} view={view} busy={busy} small={small} onShow={() => send({ type: 'reveal', roundId: view.round.id })}>{why}{codes}</CoachWaiting>
    case 'revealed': {
      const { now, before, control } = view
      const open = (to: typeof page) => { setSide({ round: now.id, page: to }); onSide?.(to); scrollTo({ top: 0 }) }
      const full = seen.length >= MAX_ROUNDS || now.id === `round-${MAX_ROUNDS}`
      const next = () => {
        if (!live) return send({ type: 'next', roundId: now.id })
        const baseline = now.kind === 'same-words' && before ? before : now
        if (!keep(rewriteSlot, { from: now.id, before: baseline.id })) onSave?.(false)
        setRewrite(now.id)
      }
      if (rewriting) {
        const repeat = now.kind === 'same-words' && before
        return <><Reword world={repeat ? content.before : world} slot={`duck-words-${slot}-after-${now.id}`}
          old={repeat || now} rounds={seen} fault={fault} busy={busy} onBack={() => { keep(rewriteSlot, null); setRewrite('') }}
          onGo={(wording, goals) => send({ type: 'seal', roundId: now.id, wording, goals })} />{extraCodes}</>
      }
      const last = !ended && <button type="button" className={page === 'compare' ? 'button' : 'toggle'} disabled={busy} onClick={() => open('last')}>{lastAction(now)}</button>
      const change = !ended && !full && <button type="button" className={before ? 'toggle' : 'button main-button'} disabled={busy} onClick={next}>{before ? 'Change the words again' : 'Change the words'}</button>
      if (page === 'last') return <><LastLine world={world} slot={`duck-line-${slot}-${now.id}`} shown={now} redo={view.redo} fault={fault} busy={busy} onBack={() => open('')} onGo={(line) => send({ type: 'finish', roundId: now.id, ...line })} />{extraCodes}</>
      if (page === 'compare' && before) return (
        <><Compare world={world} beforeWorld={content.before} controlWorld={content.control} now={now} before={before} control={control} alone={alone}>
          {why}
          {full && <p className="m-0 self-center">That was the last round.</p>}
          {last}{change}
        </Compare>{extraCodes}</>
      )
      const byReading = live && !small && now.answers.length > 0
      const main = (!ended || before) && <>{!byReading && why}{before ? <button type="button" className="button main-button" disabled={busy && !ended} onClick={() => open('compare')}>Put both side by side</button> : change}</>
      const more = <><SourceTag from="counted" madeUp={now.scene.madeUp} /><p className="m-0">{habitLine(now.habit)}</p>{!ended && <div className="flex flex-wrap gap-2">{before && change}{last}</div>}</>
      const repeat = sawBefore(now, seen)
      const read: ReadRound | undefined = ended ? undefined : live
        ? (roundId, coachReading) => send({ type: 'coach-reading', roundId, coachReading }) : onRead
      if (small) return <div className="grid gap-3">
        <div className="grid gap-1">
          {now.answers.length > 0 && <SourceTag {...answerSource(alone)} />}
          <ResultSummary shown={now} verdict />
          <p className="m-0 text-base">{groupLine(now, alone, repeat)}</p>
        </div>
        {main}{more}
      </div>
      return <><Reveal onRead={read} busy={busy} readNotice={byReading && why} key={now.id} world={world} shown={now} sawBefore={repeat} action={main}>{more}</Reveal>{extraCodes}</>
    }
    case 'finished': {
      const shown = seen.at(-1)
      return shown
        ? <CardView alone={alone} world={world} roomId={slot} line={roomLine(view, shown)} card={view.card} shown={shown} below={live && ticket && <SaveSession roomId={ticket.roomId} coachKey={ended ? undefined : ticket.coachToken} />}>
          <button type="button" className="toggle" onClick={onNew}>Open a new room</button>
        </CardView>
        : <div className="grid gap-4"><p className="card result-card typed m-0 text-2xl font-black">{roomLine(view)}</p>
          {live && ticket && <SaveSession roomId={ticket.roomId} coachKey={ended ? undefined : ticket.coachToken} boxed />}
          <button type="button" className="button justify-self-start" onClick={onNew}>Open a new room</button></div>
    }
    default: return null
  }
}

function DraftWords({ slot }: { slot: string }) {
  const { text } = useSentence(slot, '')
  return text ? <p className="card typed mt-0 mb-4">Draft: {text}</p> : null
}

function PickHabit({ habits, current = '', busy, onPick, children, change }: {
  habits: HabitEarly[]; current?: string; busy: boolean; onPick: (id: string) => void; children: ReactNode
  change?: { slot: string; onSwitch: (madeUp: boolean) => void } | undefined
}) {
  const name = useId()
  const live = useContext(InLiveRoom)
  const sources = habits.map(h => live ? lobbySource(h.map) : madeUp.madeUp)
  const mixed = sources.some(source => source !== sources[0])
  const offer = change && roundChoice(change.slot, sources)
  const [choice, setId] = useState(current)
  const id = habits.find(h => h.id === choice)?.id ?? habits[0]?.id
  if (!id) return <div className="card grid gap-4">
    <p className="m-0">No habit has a round ready yet.</p>
    {children}
    <Link className="button justify-self-start" to="/together">Start a practice</Link>
  </div>
  return (
    <form className="card relative grid gap-4" onSubmit={(e) => { e.preventDefault(); if (!busy) onPick(id) }}>
      <Peek stay="wide" />
      <fieldset disabled={busy} className="m-0 space-y-2 border-0 p-0"><legend className="mb-2 p-0 text-2xl font-black">Pick what they keep doing</legend>
        {!mixed && sources[0] !== null && <SourceTag from="counted" madeUp={sources[0]!} />}
        {change && offer && <button type="button" className="toggle" onClick={() => change.onSwitch(offer === 'made-up')}>
          {offer === 'made-up' ? 'Use made-up rounds' : 'Use real rounds'}
        </button>}
        {habits.map((h, i) => (
          <label key={h.id} className="choice"><input type="radio" name={name} checked={h.id === id} onChange={() => setId(h.id)} />
            <span>{mixed && sources[i] !== null && <span className="block"><SourceTag from="counted" madeUp={sources[i]!} /></span>}
              <b>{h.team}</b>, {nice(h.map)}, {h.side}, {h.ability.toLowerCase()}<span className="block text-base">{share(h.early)}, {dates(h.early)}{mixedPatches(h.boxes, 'early')}</span></span></label>
        ))}
      </fieldset>
      {children}
      <button className="button justify-self-start" aria-disabled={busy || undefined}>Write the sentence</button>
    </form>
  )
}

/** Seconds left until a moment, counted on this device. */
function useLeft(room: string, view: Extract<View, { phase: 'coach-waiting' }>) {
  const [now, setNow] = useState(pageTime)
  const [until] = useState(() => opensAt(view.revealFrom, now, room, view.round))
  const left = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => {
    if (!left) return
    const timer = setInterval(() => setNow(pageTime()), 250)
    return () => clearInterval(timer)
  }, [left])
  return left
}

function CoachWaiting({ room, view, busy, small, onShow, children }: { room: string; view: Extract<View, { phase: 'coach-waiting' }>; busy: boolean; small: boolean; onShow: () => void; children: React.ReactNode }) {
  const { lockedCount: locked, reasonCount: said, round, goals } = view
  const code = sealCode(round.sealHash)
  const left = useLeft(room, view)
  const all = locked === 5
  return (
    <Poster coach="listens" title={<Title lines={[`${locked} of 5`, 'locked']} size={small ? 'lg' : 'xl'} live />}>
      <div className="grid gap-4">
        <p className="typed m-0 text-2xl leading-tight font-black">"{round.wording}"</p>
        {!small && <p className="m-0 font-black" role="status">{!locked && !left ? 'No answers yet.' : 'Getting the answers'}</p>}
        {!small && <p className="m-0">{locked > 0 && `${said} of ${locked} said why. `}{all && said < 5 && 'Nobody can add a reason after the arrows open. '}{!all && left > 0 && 'You can show it when all five lock, or after 30 seconds.'}</p>}
        <div className="sealed"><Lock /><p className="m-0">
          Locked at {clock(round.sealedAt)}, before anyone drew: {goals.map((g) => GOALS.find((x) => x.goal.how === g.how && x.goal.who === g.who)?.say ?? g.how).join('. ')}.{code && <> <b className="inline-block">Code {code}</b></>}
        </p></div>
        {children}
        {(!small || (locked && !busy)) ? <button type="button" className="button justify-self-start" disabled={!all && left > 0} aria-disabled={busy || undefined} onClick={() => !busy && onShow()}>{all ? 'Show all five' : left > 0 ? `Show it in ${left} s` : `Show it with ${locked} of 5`}</button> : null}
      </div>
    </Poster>
  )
}

const Lock = () => <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0" aria-hidden="true"><path d="M7 11V7a5 5 0 0 1 10 0v4" fill="none" stroke="currentColor" strokeWidth="3" /><rect x="4" y="10.500" width="16" height="11.500" rx="3" fill="currentColor" /></svg>
