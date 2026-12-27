import { useMemo } from 'react'
import type { Cell, Draft, Seat, Shown } from '@duck/contracts'
import { Arrow, Dot, MapView, SET_UP, Seconds, Spot, Stood, stepsOf, useNameSpots } from '../map/MapView.tsx'
import { curveOf } from '../map/curve.ts'
import type { World } from '../map/route.ts'
import { countPlans, headAt, inArrows, isLate, spotLine } from './say.ts'

export const isOpen = (s: Shown) => s.reading.sure && s.reading.uncoveredFor > 0
const nobody = (s: Shown) => s.reading.sure && s.reading.owner === 'nobody' && !isLate(s)
export const spotWord = (s: Shown) =>
  !s.reading.sure ? 'Too close to call' : isLate(s) ? 'Entry comes first' : nobody(s) ? 'Nobody took this job.' : s.reading.owner === 'one' ? `Seat ${s.reading.seats[0]}` : `${s.reading.seats.length} people`

export type Extra = { mine?: Seat | undefined; stood?: Cell[] | undefined; guess?: { seat: Seat; draft: Draft } | undefined }

type Look = { world: World; shown: Shown; seen?: number; drawn?: number; settled?: boolean } & Extra

/** All arrows on one map. `seen` (the dots) and `drawn` go from 0 to 1 during the reveal. */
export function Picture(look: Look) {
  const { world, shown, settled = true } = look
  return (
    <MapView world={world} label={settled ? inArrows(`${countPlans(shown.reading)} ${spotLine(shown)}`) : 'Five arrows are coming in.'} showNames={false}>
      <OnMap {...look} />
    </MapView>
  )
}

function OnMap({ world, shown, seen = 1, drawn = 1, settled = true, mine, stood, guess }: Look) {
  const { answers, reading } = shown
  const spot = shown.notes.spot
  const word = spotWord(shown)
  const room = word.length > SET_UP.length ? word : SET_UP
  const ends = answers.filter((a) => !a.hold).map((a) => ({ seat: a.seat, path: a.path, mine: a.seat === mine, second: headAt(shown, a) }))
  // Worked out once for these answers, not again for every frame of the reveal.
  const curves = useMemo(() => new Map(answers.map((a) => [a.seat, curveOf(a.path, world, spot)])), [answers, world, spot])
  const lines = useMemo(() => answers.filter((a) => !a.hold).flatMap((a) => stepsOf(curves.get(a.seat)!.points)), [answers, curves])
  const starts = shown.scene.players.filter((p) => p.seat).map((p) => {
    const seat = p.seat!
    return { at: p, seat, name: seat === mine ? 'You' : String(seat), lit: reading.sure && reading.seats.includes(seat), goes: ends.some((e) => e.seat === seat) ? { line: curves.get(seat)!.points, mine: seat === mine } : undefined }
  })
  const dots = useNameSpots(starts)
  return (
    <>
      <Spot part="ring" points={spot} word={word} open={settled && isOpen(shown)} />
      {settled && nobody(shown) && <EmptyUniform shown={shown} />}
      {guess && <Arrow path={guess.draft.path} curve={curveOf(guess.draft.path, world, spot)} seat={guess.seat} label={false} guess />}
      {answers.map((a) => (
        <Arrow key={a.seat} path={a.path} curve={curves.get(a.seat)!} hold={a.hold} seat={a.seat} mine={a.seat === mine} label={false} drawn={drawn} />
      ))}
      {settled && !stood && <Seconds ends={ends} spot={spot} word={room} dots={dots} lines={lines} />}
      <Spot part="word" points={spot} word={settled ? word : SET_UP} room={room} open={settled && isOpen(shown)} avoid={[...dots, ...ends.map((e) => e.path.at(-1)!)]} lines={lines} />
      {starts.map(({ seat, name, lit }, i) => (
        <g key={seat} opacity={seen * (answers.some((a) => a.seat === seat) ? 1 : 0.55)}><Dot at={dots[i]!} name={name} mine={seat === mine} lit={settled && lit} /></g>
      ))}
      {stood && <Stood cells={stood} />}
    </>
  )
}

/** A dashed outline of a player where nobody took the job. */
function EmptyUniform({ shown }: { shown: Shown }) {
  const spot = shown.notes.spot
  const x = spot.reduce((s, p) => s + p.x, 0) / spot.length
  const y = spot.reduce((s, p) => s + p.y, 0) / spot.length
  return (
    <g transform={`translate(${x} ${y}) scale(1.25)`} fill="#fff" stroke="#0a1a33" strokeWidth={0.4} strokeDasharray="0.8 0.6" data-empty-uniform="">
      <circle cy={-1.4} r={1.1} /><path d="M-1.9 2.4V1.1A1.6 1.6 0 0 1 -0.3 0H0.3A1.6 1.6 0 0 1 1.9 1.1V2.4z" />
    </g>
  )
}
