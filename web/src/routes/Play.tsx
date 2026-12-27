import type { Draft, Seat, View } from '@duck/contracts'
import { useEffect, useState, type ReactNode } from 'react'
import { DrawPad } from '../draw/DrawPad.tsx'
import { Why } from '../draw/Why.tsx'
import { ABILITIES, placesFor, roundEnd, world } from '../ground.ts'
import { keep } from '../local/keep.ts'
import type { Send } from '../local/link.ts'
import { useSeat } from '../local/useSeat.ts'
import { sawBefore, useSeen } from '../local/useSeen.ts'
import { Arrow, MapView, SET_UP, Spot } from '../map/MapView.tsx'
import { Reveal } from '../reveal/Reveal.tsx'
import { LineNote, Outside } from '../ui/Join.tsx'
import { Shell } from '../ui/Shell.tsx'
import { readable } from '../ui/words.ts'

/** A player's page. It never loads the rounds, only what the room sends to this seat. */
export function Play() {
  const { link, roomId, join } = useSeat('play')
  const { view, role } = link
  return (
    <Shell tone={view?.phase === 'finished' ? 'night' : 'sun'} title={typeof role === 'number' ? `Seat ${role}` : 'Take your seat'} bare>
      {view && typeof role === 'number'
        ? <><LineNote link={link} /><PlayScreen view={view} seat={role} send={link.send} fault={link.fault} busy={link.waiting || link.held} slot={`${roomId}`} /></>
        : <Outside at={link.at} fault={role === 'screen' || role === 'coach' ? 'That code is not for a player.' : link.fault} started={roomId !== null} onJoin={join} />}
    </Shell>
  )
}

export type ScreenProps = { view: View; send: Send; fault: string | null; busy: boolean; slot: string }

export function PlayScreen({ view, seat, send, fault, busy, slot, small = false }: ScreenProps & { seat: Seat; small?: boolean }) {
  const [guess, setGuess] = useState<{ round: string; seat: Seat; draft: Draft } | null>(null)
  const seen = useSeen(view, `duck-seen-${slot}-${seat}`)
  const pad = 'round' in view ? `duck-draft-${slot}-${view.round.id}-${seat}` : null
  const locked = view.phase === 'guessing' || (view.phase === 'drawing' && view.mine !== null)
  // Once the room has the arrow, the copy in this tab goes.
  useEffect(() => { if (pad && locked) keep(pad, null) }, [pad, locked])
  if (view.phase === 'guessing' && view.myGuess && guess?.round !== view.round.id) setGuess({ round: view.round.id, seat: view.aboutSeat, draft: view.myGuess })

  switch (view.phase) {
    case 'drawing': case 'guessing': {
      const { round } = view
      if (view.phase === 'drawing' && !view.mine) return (
        <Pad small={small}>
          <DrawPad key={round.id} slot={pad!} world={world} round={round} seat={seat} places={placesFor(round.scene) ?? []} roundEndsAt={roundEnd(round.scene)} abilities={ABILITIES}
            fault={fault} busy={busy} onLock={(draft) => send({ type: 'lock', roundId: round.id, draft })}>
            <Words seat={seat} wording={round.wording} notes={round.notes.text} />
          </DrawPad>
        </Pad>
      )
      if (view.phase === 'drawing' && !view.myReason) return (
        <div className="card max-w-[44rem]"><Why key={round.id} round={round} busy={busy} onSay={(reason) => send({ type: 'reason', roundId: round.id, reason })} />{fault && <p className="fault mb-0" role="alert">{fault}</p>}</div>
      )
      if (view.phase === 'guessing' && !view.myGuess) return (
        <Pad small={small}>
          <DrawPad key={`${round.id}-guess`} guess world={world} round={round} seat={view.aboutSeat} places={placesFor(round.scene) ?? []} roundEndsAt={roundEnd(round.scene)} abilities={ABILITIES}
            fault={fault} busy={busy} button="Keep my guess" onLock={(draft) => send({ type: 'guess', roundId: round.id, aboutSeat: view.aboutSeat, draft })}>
            <h1 className="m-0 text-2xl font-black">Where will seat {view.aboutSeat} go?</h1>
            <p className="m-0">A guess for fun. It is never scored or saved, and only you see it.</p>
            <button type="button" className="toggle justify-self-start" disabled={busy} onClick={() => send({ type: 'skip-guess', roundId: round.id })}>Skip</button>
          </DrawPad>
        </Pad>
      )
      const mine = view.phase === 'drawing' ? view.mine : null
      return (
        <Waiting title="Locked in" line={guess?.round === round.id ? 'Your guess is kept on this page. Waiting for the others.' : 'Waiting for the others.'}>
          {mine && <MapView world={world} label="Your own arrow" showNames={false}><Spot points={round.notes.spot} word={SET_UP} /><Arrow path={mine.path} hold={mine.hold} seat={seat} mine /></MapView>}
          <p className="typed m-0">"{round.wording}"</p>
        </Waiting>
      )
    }
    case 'revealed': return <Shown key={view.now.id} view={view} seat={seat} guess={guess?.round === view.now.id ? guess : null} again={sawBefore(view.now, seen)} />
    case 'finished': return (
      <div className="card grid max-w-[44rem] gap-4">
        <p className="m-0 font-black">Seat {seat}, your line</p>
        <h1 className="typed m-0 text-3xl leading-tight font-black">{view.mine ?? view.line}</h1>
        {view.mine && <p className="typed m-0"><b>For everyone: </b>{view.line}</p>}
        <p className="m-0 text-base">For the day before. Players may not bring it into an official match.</p>
      </div>
    )
    default: return <Waiting title={`You are seat ${seat}`} line="Waiting for the coach's words." />
  }
}

const Pad = ({ small, children }: { small: boolean; children: ReactNode }) => (small ? <>{children}</> : <div className="card">{children}</div>)

export function Words({ seat, wording, notes, children }: { seat: Seat; wording: string; notes: string; children?: ReactNode }) {
  return (
    <>
      <h1 className="m-0 text-base font-black">Seat {seat}</h1>
      <p className="typed m-0 text-2xl leading-tight font-black">"{wording}"</p>
      <p className="m-0 text-base">{readable(notes)} {children}</p>
    </>
  )
}

function Waiting({ title, line, children }: { title: string; line: string; children?: ReactNode }) {
  return (
    <div className="card grid max-w-[44rem] gap-4">
      <h1 className="title title-lg">{title}</h1>
      <p className="m-0 text-xl font-extrabold" role="status">{line}</p>
      {children}
    </div>
  )
}

function Shown({ view, seat, guess, again }: { view: Extract<View, { phase: 'revealed' }>; seat: Seat; guess: { seat: Seat; draft: Draft } | null; again: boolean }) {
  const [here, setHere] = useState(false)
  if (!here) return (
    <Waiting title="Look up" line="Look at the big screen.">
      <button type="button" className="toggle justify-self-start" onClick={() => setHere(true)}>Show it on this phone</button>
    </Waiting>
  )
  return <Reveal world={world} shown={view.now} mine={seat} guess={guess ?? undefined} sawBefore={again} />
}
