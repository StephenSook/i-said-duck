import { runFacts, type RunSource } from '../local/recorded.ts'
import type { LocalShown } from '../local/room.ts'
import { openSeconds } from '../table/model.ts'
import { goalResult } from '../local/lines.ts'
import { ourTurret } from '../us.ts'
import { useLayoutEffect, useMemo, useRef } from 'react'
import type { Cell, Draft, Point, Seat } from '@duck/contracts'
import { Arrow, Dot, MapView, SET_UP, Spot, Stood, VISITOR, stepsOf } from '../map/MapView.tsx'
import { Arrows, Seconds } from '../map/Arrows.tsx'
import { curveOf } from '../map/curve.ts'
import type { World } from '../map/route.ts'
import { bestPlace } from '../map/place.ts'
import { arrowCount, coachCredit, goalLine, ourLine, headAt, resultLines, spotResult, summary } from './say.ts'

export function ResultSummary({ shown, verdict = false }: { shown: LocalShown; verdict?: boolean }) {
  const { title, call, count } = resultLines(shown)
  if (shown.coachReading) return <>
    <p className="m-0 text-base">{coachCredit}</p>
    <p className="m-0 text-xl leading-snug font-extrabold">{title}</p>
    <p className="m-0 text-base">{ourLine(shown.reading, shown.answers)}</p>
    <p className="m-0">{count}</p>
    {shown.coachReading !== 'unsure' && <p className="m-0">{goalLine(shown)}</p>}
  </>
  if (count) return <><p className="m-0 text-xl leading-snug font-extrabold">{title}</p>{call && <p className="m-0">{call}</p>}<p className="m-0">{count}</p></>
  const line = verdict && goalLine(shown)
  const text = summary(shown)
  return <>
    <p className="m-0 text-xl leading-snug font-extrabold">{text}</p>
    {line && !text.endsWith(line) && <p className="m-0">{line}</p>}
  </>
}

export function RecordedSummary({ shown, source, rounds }: { shown: LocalShown; source: RunSource; rounds?: number }) {
  return <>
    <ResultSummary shown={shown} verdict />
    <p className="m-0 text-base">{runFacts(source, rounds)}</p>
  </>
}

export function YourArrow({ world, shown, mine, seat = 1 }: { world: World; shown: LocalShown; mine: Draft; seat?: Seat }) {
  const { spot } = shown.notes
  return <MapView world={world} label="Your arrow" showNames={false}>
    <Spot points={spot} word={SET_UP} />
    <Arrow path={mine.path} curve={curveOf(mine.path, world, spot)} hold={mine.hold} seat={seat} mine label={false} />
    <Dot at={mine.path[0]!} name="You" mine goes={mine.path} />
  </MapView>
}

export type Extra = { visitor?: Draft | null | undefined; mine?: Seat | undefined; stood?: Cell[] | undefined; guess?: { seat: Seat; draft: Draft } | undefined }

/** All arrows on one map. `seen` (the dots) and `drawn` go from 0 to 1 during the reveal. */
export function Picture({ world, shown, description, places, seen = 1, drawn = 1, inOrder = false, settled = true, visitor, mine, stood, guess }: { world: World; shown: LocalShown; description?: string; places?: World['places']; seen?: number; drawn?: number; inOrder?: boolean; settled?: boolean } & Extra) {
  const { answers } = shown
  const progress = (i: number) => inOrder ? Math.max(0, Math.min(1, drawn * answers.length - i)) : drawn
  const spot = shown.notes.spot
  const us = shown.habit.id === ourTurret
  const setup = us ? 'Our turret' : SET_UP
  const { word, lit, outline } = spotResult(shown)
  const open = settled && !shown.coachReading && answers.length > 0 && goalResult(shown).status !== 'uncertain' && openSeconds(shown) > 0
  const room = word.length > SET_UP.length ? word : SET_UP
  const ends = answers.filter((a) => !a.hold).map((a) => ({ seat: a.seat, path: a.path, mine: a.seat === mine, second: headAt(shown, a) }))
  // Worked out once for these answers, not again for every frame of the reveal.
  const curves = useMemo(() => new Map(answers.map((a) => [a.seat, curveOf(a.path, world, spot)])), [answers, world, spot])
  const path = useMemo(() => visitor && curveOf(visitor.path, world, spot), [visitor, world, spot])
  const lines = useMemo(() => [
    ...answers.filter(a => !a.hold).flatMap(a => stepsOf(curves.get(a.seat)!.points)),
    ...(path ? stepsOf(path.points) : []),
  ], [answers, curves, path])
  const dots = shown.scene.players.filter((p) => p.seat)
  const you = visitor && { ...visitor.path[0]!, seat: VISITOR } as const
  return (
    <MapView world={world} markers={you ? [...dots, you] : dots} me={you ? VISITOR : mine} label={description ?? (us ? 'Attackers against our turret. ' : '') + (settled ? summary(shown) : answers.length ? `${arrowCount(answers.length)} coming in.` : 'Nobody answered.')} showNames={false}>
      {settled && places?.length ? <Destinations places={places} size={world.size} lines={lines} /> : null}
      <Spot part="ring" points={spot} word={word} open={open} />
      {settled && outline && <EmptyUniform shown={shown} />}
      <Arrows arrows={[
        ...(guess ? [{ path: guess.draft.path, curve: curveOf(guess.draft.path, world, spot), seat: guess.seat, guess: true }] : []),
        ...answers.map((a, i) => ({ ...a, curve: curves.get(a.seat)!, mine: a.seat === mine, drawn: progress(i) })),
        ...(visitor && path ? [{ ...visitor, seat: VISITOR, curve: path, mine: true, drawn } as const] : []),
      ]} />
      {settled && !stood && <Seconds ends={ends} spot={spot} word={room} dots={dots} lines={lines} />}
      <Spot near part="word" points={spot} word={settled ? word : setup} room={room} open={open} avoid={[...dots, ...ends.map((e) => e.path.at(-1)!)]} lines={lines} />
      {stood && <Stood cells={stood} />}
      {you && <g opacity={seen}><Dot at={you} name="You" mine seat={VISITOR} /></g>}
      {dots.map((p) => {
        const seat = p.seat!
        const answered = answers.some((a) => a.seat === seat)
        return <g key={seat} opacity={seen}><Dot at={p} empty={!answered} name={seat === mine ? 'You' : String(seat)} mine={seat === mine} seat={seat} goes={drawn >= 1 ? answers.find((a) => a.seat === seat && !a.hold)?.path : undefined} lit={settled && answered && lit.includes(seat)} /></g>
      })}
    </MapView>
  )
}

/** Fit names around the actual sizes of the spot, numbered dots and time labels. */
function Destinations({ places, size, lines }: Pick<World, 'places' | 'size'> & { lines: Point[] }) {
  const names = useRef<SVGGElement>(null)
  useLayoutEffect(() => {
    const group = names.current!
    const map = group.ownerSVGElement!
    const layout = () => {
      const scale = map.getScreenCTM()?.a
      if (!scale) return
      const font = Math.max(2, 14 / scale)
      group.setAttribute('font-size', String(font))
      const taken = [...map.querySelectorAll<SVGGraphicsElement>('[data-dot], [data-ring], [data-spot], [data-seconds], [data-stood]')].map(el => {
        const { x, y, width, height } = el.getBBox()
        const gap = el.hasAttribute('data-spot') ? font * 1.5 : 1
        return { x: x + width / 2, y: y + height / 2, w: width + gap, h: height + gap }
      })
      taken.push(...lines.map(p => ({ ...p, w: 1.6, h: 1.6 })))
      group.querySelectorAll('text').forEach((label, i) => {
        const { x, y } = places[i]!.at
        const w = Math.min(size.w - 1, label.getComputedTextLength() + 1)
        const h = font * 1.4
        const options = [1, 2, 3].flatMap(r => [0, 1, -1].flatMap(dx => [-1, 1].map(dy =>
          ({ x: x + dx * w / 2, y: y + dy * (1 + h * r), w, h }))))
        const box = bestPlace(options, taken, size)
        taken.push(box)
        label.setAttribute('x', String(box.x))
        label.setAttribute('y', String(box.y + font * 0.35))
      })
    }
    layout()
    const observer = new ResizeObserver(layout)
    observer.observe(map)
    observer.observe(map.querySelector('[data-spot]')!)
    return () => observer.disconnect()
  }, [places, size, lines])
  return <g ref={names} textAnchor="middle" fill="#0a1a33" stroke="#f4f1e6" strokeWidth="0.6" paintOrder="stroke">
    {places.map((p, i) => <text key={i} x={p.at.x} y={p.at.y}>{p.name}</text>)}
  </g>
}

/** A dashed outline of a player where nobody took the job. */
function EmptyUniform({ shown }: { shown: LocalShown }) {
  const spot = shown.notes.spot
  const x = spot.reduce((s, p) => s + p.x, 0) / spot.length
  const y = spot.reduce((s, p) => s + p.y, 0) / spot.length
  return (
    <g transform={`translate(${x} ${y}) scale(1.25)`} fill="#fff" stroke="#0a1a33" strokeOpacity={0.55} strokeWidth={0.4} strokeDasharray="0.8 0.6" data-empty-uniform="">
      <circle cy={-1.4} r={1.1} /><path d="M-1.9 2.4V1.1A1.6 1.6 0 0 1 -0.3 0H0.3A1.6 1.6 0 0 1 1.9 1.1V2.4z" />
    </g>
  )
}
