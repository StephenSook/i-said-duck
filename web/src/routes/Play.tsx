import type { World } from '../map/route.ts'
import { SourceTag } from '../ui/SourceTag.tsx'
import { bundled } from '../source/pin.ts'
import { roomSeason } from '../local/roomKind.ts'
import { SeasonChange } from './SeasonChange.tsx'
import type { Draft, Seat, View } from '@duck/contracts'
import { useEffect, useState, type ReactNode } from 'react'
import { DrawPad } from '../draw/DrawPad.tsx'
import { Why } from '../draw/Why.tsx'
import { Head, Standing, type Doing } from '../art/Figures.tsx'
import { ABILITIES, placesFor } from '../ground.ts'
import { keep } from '../local/keep.ts'
import { sealCode } from '../local/seal.ts'
import { ELSEWHERE, OTHER_GUESS, OTHER_LOCK, playerNotice, type Send } from '../local/link.ts'
import { useRoomContent } from '../local/inLiveRoom.ts'
import { useSeat } from '../local/useSeat.ts'
import { playerLine } from '../local/lines.ts'
import { roomLine, sawBefore, useSeen } from '../local/useSeen.ts'
import { curveOf } from '../map/curve.ts'
import { Arrow, MapView, SET_UP, Spot } from '../map/MapView.tsx'
import { FeelLine } from '../reveal/Paths.tsx'
import { Reveal } from '../reveal/Reveal.tsx'
import { SealLine } from '../reveal/SealLine.tsx'
import { MatchOver } from '../ui/MatchOver.tsx'
import { LineNote, Outside, roomEnded, RoomWait, RoomRound } from '../ui/Join.tsx'
import { Poster } from '../ui/Poster.tsx'
import { useRoomFocus } from '../ui/focus.ts'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { CARD_USE, readable } from '../ui/words.ts'

/** A player's page. It never loads the rounds, only what the room sends to this seat. */
export function Play() {
  const { link, roomId, join, invite, live } = useSeat('play')
  const { view, role } = link
  const [open, setOpen] = useState(false)
  if (link.matchEnded) return <MatchOver />
  const drawing = (view?.phase === 'drawing' && !view.mine) || (view?.phase === 'guessing' && !view.myGuess)
  return (
    <Shell loops={!drawing} tone={view?.phase === 'finished' || (view?.phase === 'revealed' && open) ? 'night' : 'sun'} title={typeof role === 'number' ? `Seat ${role}` : 'Take your seat'} bare>
      {link.mismatch ? <SeasonChange wanted={link.mismatch} invite={invite} /> : view && typeof role === 'number'
        ? <RoomRound live={live} view={view}>
          <LineNote link={link} live={live} retry="/play" />
          <PlayScreen view={view} seat={role} send={link.send} fault={link.fault} busy={link.waiting || link.held} ended={roomEnded(link.at)} slot={`${roomId}`} onOpen={setOpen} />
        </RoomRound>
        : <Outside live={live} at={link.at} fault={role === 'screen' || role === 'coach' ? 'That code is not for a player.' : link.fault} started={roomId !== null} onJoin={join} />}
    </Shell>
  )
}

export type ScreenProps = { view: View; send: Send; fault: string | null; busy: boolean; ended?: boolean; slot: string }

export function PlayScreen({ view, seat, send, fault, busy, ended = false, slot, small = false, handoff = false, onOpen }: ScreenProps & { seat: Seat; small?: boolean; handoff?: boolean; onOpen?: (open: boolean) => void }) {
  const [guess, setGuess] = useState<{ round: string; seat: Seat; draft: Draft } | null>(null)
  const seen = useSeen(view, `duck-seen-${slot}-${seat}`)
  const content = useRoomContent(view, seen)
  const pad = 'round' in view ? `duck-draft-${slot}-${view.round.id}-${seat}-${roomSeason(slot)}` : null
  const locked = view.phase === 'guessing' || (view.phase === 'drawing' && view.mine !== null)
  // Once the room has the arrow, the copy in this tab goes.
  useEffect(() => { if (pad && locked) keep(pad, null) }, [pad, locked])
  if (view.phase === 'guessing' && view.myGuess && fault !== OTHER_GUESS && guess?.round !== view.round.id)
    setGuess({ round: view.round.id, seat: view.aboutSeat, draft: view.myGuess })

  const step = `${view.phase}-${locked}-${view.phase === 'drawing' && view.myReason !== null}`
  useRoomFocus(content === 'loading' ? 'loading' : step + (view.phase === 'guessing' && !!view.myGuess), small ? 'phone' : undefined)
  // One laptop goes round: every step starts at the top for the next pair of hands.
  useEffect(() => { if (small && handoff) scrollTo({ top: 0 }) }, [step, small, handoff])

  const late = playerNotice(fault) && <p className="fault mb-3" role="alert">{fault}</p>
  if (content === 'loading') return <RoomWait />
  if (!content) return <SeasonChange wanted={bundled} />
  const { world } = content
  switch (view.phase) {
    case 'drawing': case 'guessing': {
      const { round } = view
      const code = sealCode(round.sealHash)
      const seal = code && <p className="m-0 text-sm leading-none">Coach's answers are locked. <b className="inline-block">Code {code}</b></p>
      if (view.phase === 'drawing' && !view.mine) return (
        <Pad small={small}>
          <DrawPad key={round.id} ended={ended} slot={pad!} world={world} round={round} seat={seat} places={placesFor(round.scene, world, seat) ?? []} roundEndsAt={round.roundEndsAt} abilities={ABILITIES}
            fault={fault} busy={busy} onLock={(draft) => send({ type: 'lock', roundId: round.id, draft })}>
            <Words seat={seat} wording={round.wording} notes={round.notes.text}>{seal}</Words>
          </DrawPad>
        </Pad>
      )
      const mine = view.phase === 'drawing' ? view.mine : null
      const arrow = !handoff && mine && <MapView world={world} label="Your own arrow" showNames={false}><Spot points={round.notes.spot} word={SET_UP} /><Arrow path={mine.path} curve={curveOf(mine.path, world, round.notes.spot)} hold={mine.hold} seat={seat} mine /></MapView>
      if (!ended && view.phase === 'drawing' && !view.myReason) return (
        <Poster player={<Standing seat={seat} doing="draws" />}><div className="grid gap-3">
          {fault && <p className="fault m-0" role="alert">{fault}</p>}
          {(fault === ELSEWHERE || fault === OTHER_LOCK) && arrow}
          <Why key={round.id} round={round} busy={busy} onSay={(reason) => send({ type: 'reason', roundId: round.id, reason })} />
          {seal}
        </div></Poster>
      )
      if (view.phase === 'guessing' && !view.myGuess) return (
        <Pad small={small}>
          <DrawPad key={`${round.id}-guess`} ended={ended} guess handoff={handoff} world={world} round={round} seat={view.aboutSeat} places={placesFor(round.scene, world, view.aboutSeat) ?? []} roundEndsAt={round.roundEndsAt} abilities={ABILITIES}
            fault={late ? null : fault} busy={busy} button="Keep my guess" onLock={(draft) => send({ type: 'guess', roundId: round.id, aboutSeat: view.aboutSeat, draft })}>
            {late}
            {ended ? <p className="typed m-0">"{round.wording}"</p> : <>
            <h1 className="m-0 text-2xl font-black">Where will seat {view.aboutSeat} go?</h1>
            <p className="m-0">A guess for fun. It is never scored, and only you see it. The room deletes it when the arrows open.</p>
            <button type="button" className="toggle justify-self-start" aria-disabled={busy} onClick={() => !busy && send({ type: 'skip-guess', roundId: round.id })}>Skip</button>
            </>}
          </DrawPad>
        </Pad>
      )
      return (
        <Waiting seat={seat} doing="draws" title={['Locked in']} line={ended ? '' : 'Getting the five answers. Waiting for the others.'}>
          {late}
          {seal}
          {guess?.round === round.id && <p className="m-0">Your guess is kept on this page.</p>}
          {arrow}
          <p className="typed m-0">"{round.wording}"</p>
        </Waiting>
      )
    }
    case 'revealed': return <>{late}<Shown world={world} key={view.now.id} view={view} seat={seat} guess={guess?.round === view.now.id ? guess : null} again={sawBefore(view.now, seen)} onOpen={onOpen} /></>
    case 'finished': {
      const shown = seen.at(-1)
      const line = roomLine(view, shown)
      const mine = view.mine ?? (shown && shown.scene.map === world.name && world.places.length
        ? playerLine(seat, view.card, shown, world.places) : null)
      return (
        <Poster player={<Standing seat={seat} doing="sees" />}><div className="grid gap-4">
          {late}
          {shown && <SourceTag from="counted" madeUp={shown.scene.madeUp} />}
          <p className="m-0 font-black">Seat {seat}, your line</p>
          <h1 className="typed m-0 text-3xl leading-tight font-black">{mine ?? line}</h1>
          {mine !== null && <p className="typed m-0"><b>For everyone: </b>{line}</p>}
          {shown && <FeelLine shown={shown} />}
          <p className="m-0 text-base">{shown ? <SealLine room={slot} shown={shown} /> : CARD_USE}</p>
        </div></Poster>
      )
    }
    default: return ended ? null : <Waiting seat={seat} doing="waits" title={['You are', `seat ${seat}`]} line="Waiting for the coach's words.">{late}</Waiting>
  }
}

const Pad = ({ small, children }: { small: boolean; children: ReactNode }) => (small ? <>{children}</> : <div className="card">{children}</div>)

export function Words({ seat, wording, notes, children }: { seat: Seat; wording: string; notes: string; children?: ReactNode }) {
  return (
    <>
      <div className="seat-head"><Head seat={seat} /><div>
        <h1 className="m-0 text-xl leading-none font-black">Seat {seat}</h1>
        {children}
      </div></div>
      <p className="typed m-0 text-2xl leading-tight font-black">"{wording}"</p>
      <p className="m-0 text-base">{readable(notes)}</p>
    </>
  )
}

function Waiting({ seat, doing, title, line, children }: { seat: Seat; doing: Doing; title: readonly string[]; line: string; children?: ReactNode }) {
  return (
    <Poster title={<Title lines={title} size="xl" stack />} player={<Standing seat={seat} doing={doing} />}><div className="grid gap-4">
      {line && <p className="m-0 text-xl font-extrabold" role="status">{line}</p>}
      {children}
    </div></Poster>
  )
}

function Shown({ world, view, seat, guess, again, onOpen }: { world: World; view: Extract<View, { phase: 'revealed' }>; seat: Seat; guess: { seat: Seat; draft: Draft } | null; again: boolean; onOpen: ((open: boolean) => void) | undefined }) {
  const [here, setHere] = useState(false)
  useEffect(() => { onOpen?.(here); return () => onOpen?.(false) }, [here, onOpen])
  if (!here) return (
    <Waiting seat={seat} doing="sees" title={['Look up']} line="Look at the big screen if you have one.">
      <button type="button" className="toggle justify-self-start" onClick={() => setHere(true)}>Show it on this phone</button>
    </Waiting>
  )
  return <Reveal world={world} shown={view.now} mine={seat} guess={guess ?? undefined} sawBefore={again} />
}
