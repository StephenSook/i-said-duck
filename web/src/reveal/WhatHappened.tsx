import type { Point, Seat } from '@duck/contracts'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { inSpot } from '@duck/reader'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { LocalShown } from '../local/room.ts'
import { Arrows } from '../map/Arrows.tsx'
import { curveOf } from '../map/curve.ts'
import { Dot, MapView, Spot } from '../map/MapView.tsx'
import type { World } from '../map/route.ts'
import type { After } from '../source/clips.ts'
import { loadClips } from '../source/clipSource.ts'
import { mayShow } from '../source/matchEnd.ts'
import { useStill } from '../ui/motion.ts'
import { useReplay } from './PlayBack.tsx'

export function positionsAt({ players }: After, at: number) {
  return players.flatMap(({ seat, track }) => {
    const last = track.findLast(([t]) => t <= at)
    return last && at <= last[0] + 2 ? [{ seat, x: last[1], y: last[2] }] : []
  })
}

/** One player can be out of sight while the others are not. */
const hasGaps = ({ players, end }: After) =>
  players.some(({ track }) => track.some(([t], i) => (track[i + 1]?.[0] ?? end) > t + 2))

export function nearLine(film: After, spot: Point[]) {
  const { players, end } = film
  const gaps = hasGaps(film)
  const times = players.flatMap(({ track }) => {
    const first = track.find(([, x, y]) => inSpot({ x, y }, spot, constants.abilityReach))
    return first ? [first[0]] : []
  })
  const moments = momentsOf(film)?.length
  if (!times.length) return moments ? `Nobody was near the spot in these ${moments} moments.` : gaps ? 'We saw nobody near the spot. At least one track has gaps.'
    : `We saw nobody near the spot in these ${end} seconds.`
  // A player can cross the spot between two places in the file, so this says only what we saw.
  return `We saw ${gaps ? 'at least ' : ''}${times.length} of ${players.length} near the spot. The first at ${Math.min(...times)} s.`
}

type Props = { shown: LocalShown; world: World; still: boolean }

export default function WhatHappened(props: Props) {
  const { id, madeUp } = props.shown.scene
  const [film, setFilm] = useState<After | null>()
  useEffect(() => {
    const stop = new AbortController()
    void loadClips(stop.signal).then(file => {
      if (!stop.signal.aborted) setFilm(file?.madeUp === madeUp && mayShow(madeUp, Date.now()) ? file.after?.[id] ?? null : null)
    })
    return () => stop.abort()
  }, [id, madeUp])
  if (!film) return <p role="status">{film === null ? 'This recording is unavailable.' : 'Getting the recording.'}</p>
  return <Playback {...props} film={film} />
}

/** The moments the recording has, when it is too thin to play. Drawing the walk between them would be a guess. */
export function momentsOf({ players, end }: After) {
  const times = [...new Set(players.flatMap(({ track }) => track.map(([t]) => t)))].sort((a, b) => a - b)
  return times.some((t, i) => (times[i + 1] ?? end) > t + 2) ? times : null
}

type Film = Props & { film: After }

function Playback(props: Film) {
  const moments = useMemo(() => momentsOf(props.film), [props.film])
  return moments ? <Moments {...props} moments={moments} /> : <Smooth {...props} />
}

function Smooth(props: Film) {
  const clock = useReplay(props.film.end, { autoplay: !props.still, step: useStill(), pace: 1 })
  const at = Math.floor((clock.at ?? 0) * 10) / 10
  return <Picture {...props} at={at} dots={positionsAt(props.film, clock.at ?? 0)}
    slider={<input {...clock.slider} autoFocus aria-label="Round time" aria-valuetext={`${at} seconds after the freeze`} />}
    button={<>
      {clock.button}
      {hasGaps(props.film) && <p className="m-0">A dot leaves the map when we lose sight of that player. We do not know where they walked then.</p>}
    </>} />
}

function Moments({ moments, ...props }: Film & { moments: number[] }) {
  const [now, setNow] = useState(0)
  const at = moments[now]!
  const last = now === moments.length - 1
  const dots = props.film.players.flatMap(({ seat, track }) => track.filter(([t]) => t === at).map(([, x, y]) => ({ seat, x, y })))
  return <Picture {...props} at={at} dots={dots}
    slider={<input className="slider min-w-0" type="range" min={0} max={moments.length - 1} step={1} value={now} autoFocus
      onChange={e => setNow(Number(e.target.value))} aria-label="Round time" aria-valuetext={`${at} seconds after the freeze`} />}
    button={<>
      <button type="button" className="toggle" onClick={() => setNow(last ? 0 : now + 1)}>{last ? 'Start over' : 'Next moment'}</button>
      <p className="m-0">The recording has {moments.length} moments. We do not know where they walked in between.</p>
    </>} />
}

function Picture({ shown, world, film, at, dots, slider, button }: Film & {
  at: number; dots: { seat: Seat; x: number; y: number }[]; slider: ReactNode; button: ReactNode
}) {
  const spot = shown.notes.spot
  const line = useMemo(() => nearLine(film, spot), [film, spot])
  const arrows = useMemo(() => shown.answers.map(a => ({ ...a, curve: curveOf(a.path, world, spot) })), [shown, world, spot])
  return <div className="grid min-w-0 gap-3">
    <p className="m-0">This is what happened. It is not the right answer.</p>
    <MapView world={world} markers={dots} showNames={false} label={dots.length ? 'Seats ' + dots.map(d => d.seat).join(', ') : 'No positions.'}>
      <Spot part="ring" points={spot} word="" />
      <g opacity={0.3}><Arrows arrows={arrows} /></g>
      {dots.map(p => <Dot key={p.seat} at={p} seat={p.seat} name={String(p.seat)} />)}
    </MapView>
    <p className="m-0">{line}</p>
    <label className="grid">
      <span>{shown.scene.madeUp && 'Made-up round. '}Second <b>{at}</b> of {film.end}</span>
      {slider}
    </label>
    {button}
  </div>
}
