import { goalResult } from '../local/lines.ts'
import { ourTurret } from '../us.ts'
import { useMemo } from 'react'
import type { Cell, Draft, Seat, Shown } from '@duck/contracts'
import { Arrow, Dot, MapView, SET_UP, Seconds, Spot, Stood, stepsOf } from '../map/MapView.tsx'
import { curveOf } from '../map/curve.ts'
import type { World } from '../map/route.ts'
import { arrowCount, headAt, spotResult, summary } from './say.ts'

export type Extra = { mine?: Seat | undefined; stood?: Cell[] | undefined; guess?: { seat: Seat; draft: Draft } | undefined }

/** All arrows on one map. `seen` (the dots) and `drawn` go from 0 to 1 during the reveal. */
export function Picture({ world, shown, seen = 1, drawn = 1, inOrder = false, settled = true, mine, stood, guess }: { world: World; shown: Shown; seen?: number; drawn?: number; inOrder?: boolean; settled?: boolean } & Extra) {
  const { answers, reading } = shown
  const progress = (i: number) => inOrder ? Math.max(0, Math.min(1, drawn * answers.length - i)) : drawn
  const spot = shown.notes.spot
  const us = shown.habit.id === ourTurret
  const setup = us ? 'Our turret' : SET_UP
  const { word, lit, outline } = spotResult(shown)
  const open = settled && answers.length > 0 && goalResult(shown).status !== 'uncertain' && reading.uncoveredFor > 0
  const room = word.length > SET_UP.length ? word : SET_UP
  const ends = answers.filter((a) => !a.hold).map((a) => ({ seat: a.seat, path: a.path, mine: a.seat === mine, second: headAt(shown, a) }))
  // Worked out once for these answers, not again for every frame of the reveal.
  const curves = useMemo(() => new Map(answers.map((a) => [a.seat, curveOf(a.path, world, spot)])), [answers, world, spot])
  const lines = useMemo(() => answers.filter((a) => !a.hold).flatMap((a) => stepsOf(curves.get(a.seat)!.points)), [answers, curves])
  const dots = shown.scene.players.filter((p) => p.seat)
  return (
    <MapView world={world} markers={dots} me={mine} label={(us ? 'Attackers against our turret. ' : '') + (settled ? summary(shown) : answers.length ? `${arrowCount(answers.length)} coming in.` : 'Nobody answered.')} showNames={false}>
      <Spot part="ring" points={spot} word={word} open={open} />
      {settled && outline && <EmptyUniform shown={shown} />}
      {guess && <Arrow path={guess.draft.path} curve={curveOf(guess.draft.path, world, spot)} seat={guess.seat} label={false} guess />}
      {answers.map((a, i) => (
        <Arrow key={a.seat} path={a.path} curve={curves.get(a.seat)!} hold={a.hold} seat={a.seat} mine={a.seat === mine} label={false} drawn={progress(i)} />
      ))}
      {settled && !stood && <Seconds ends={ends} spot={spot} word={room} dots={dots} lines={lines} />}
      <Spot part="word" points={spot} word={settled ? word : setup} room={room} open={open} avoid={[...dots, ...ends.map((e) => e.path.at(-1)!)]} lines={lines} />
      {stood && <Stood cells={stood} />}
      {dots.map((p) => {
        const seat = p.seat!
        const answered = answers.some((a) => a.seat === seat)
        return <g key={seat} opacity={seen}><Dot at={p} empty={!answered} name={seat === mine ? 'You' : String(seat)} mine={seat === mine} seat={seat} goes={drawn >= 1 ? answers.find((a) => a.seat === seat && !a.hold)?.path : undefined} lit={settled && answered && lit.includes(seat)} /></g>
      })}
    </MapView>
  )
}

/** A dashed outline of a player where nobody took the job. */
function EmptyUniform({ shown }: { shown: Shown }) {
  const spot = shown.notes.spot
  const x = spot.reduce((s, p) => s + p.x, 0) / spot.length
  const y = spot.reduce((s, p) => s + p.y, 0) / spot.length
  return (
    <g transform={`translate(${x} ${y}) scale(1.25)`} fill="#fff" stroke="#0a1a33" strokeOpacity={0.55} strokeWidth={0.4} strokeDasharray="0.8 0.6" data-empty-uniform="">
      <circle cy={-1.4} r={1.1} /><path d="M-1.9 2.4V1.1A1.6 1.6 0 0 1 -0.3 0H0.3A1.6 1.6 0 0 1 1.9 1.1V2.4z" />
    </g>
  )
}
