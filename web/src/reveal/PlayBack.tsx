import type { Draft } from '@duck/contracts'
import { goalResult } from '../local/lines.ts'
import type { LocalShown } from '../local/room.ts'
import { spotResult } from './say.ts'
import { memo, useEffect, useId, useMemo, useRef, useState, type InputHTMLAttributes } from 'react'
import { Dot, MapView, Spot, VISITOR } from '../map/MapView.tsx'
import { Arrows } from '../map/Arrows.tsx'
import { curveOf, pointOn } from '../map/curve.ts'
import type { World } from '../map/route.ts'
import { coverageAt } from '../table/model.ts'
import { clockEnd, shareAt } from './replay.ts'
import { softNote, stopNotes, wakeSound } from './sound.ts'
import { TimeStrip } from './TimeStrip.tsx'
import { about } from '../ui/words.ts'

const FASTER = 2
const STEPS = 24
const KEYS: Record<string, number> = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5, PageUp: 3, PageDown: -3 }

export function useReplay(end: number, { autoplay = false, step = false, pace = FASTER, sound }: {
  autoplay?: boolean; step?: boolean; pace?: number; sound?: LocalShown
}) {
  const [playing, setPlaying] = useState(autoplay)
  const [at, setAt] = useState<number | null>(null)
  const now = useRef(0)
  const before = useRef({ at, playing })
  const go = (to: number) => { now.current = Math.max(0, Math.min(end, to)); setAt(now.current) }
  if (step && playing) setPlaying(false)

  useEffect(() => {
    if (!playing) return
    const beats = sound?.reading.arrivals.map((a) => a.at).filter((t) => t !== null).sort((a, b) => a - b)
    let frame = 0
    let last = 0
    const tick = (stamp: number) => {
      const from = now.current
      now.current = Math.min(end, from + (last ? (stamp - last) / 1000 : 0) * pace)
      last = stamp
      beats?.forEach((t, i) => { if ((t > from || (t === 0 && from === 0)) && t <= now.current) softNote(i) })
      setAt(now.current)
      if (now.current < end) frame = requestAnimationFrame(tick)
      else setPlaying(false)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, end, pace, sound])

  const finished = at !== null && at >= end
  const press = () => {
    if (step) return go(finished ? 0 : now.current + 1)
    if (finished || at === null) go(0)
    setPlaying(finished || !playing)
  }
  const action = step ? (finished ? 'Start over' : 'Step 1 s') : finished ? 'Play again' : playing ? 'Pause' : 'Play'
  const button = <button type="button" className="toggle" onClick={press}>{action}</button>
  const slider: InputHTMLAttributes<HTMLInputElement> = {
    className: 'slider min-w-0 touch-pan-y touch-pinch-zoom [&::-webkit-slider-thumb]:touch-none [&::-moz-range-thumb]:touch-none',
    type: 'range', min: 0, max: end, step: 0.1, value: at ?? 0,
    onPointerDown: () => {
      before.current = { at, playing }
      setPlaying(false)
      if (at === null) go(0)
    },
    // A vertical swipe belongs to the page. Restore the view before the drag.
    onPointerCancel: () => {
      now.current = before.current.at ?? 0
      setAt(before.current.at)
      setPlaying(before.current.playing)
    },
    onChange: e => { setPlaying(false); go(Number(e.target.value)) },
    onKeyDown: e => {
      const by = KEYS[e.key]
      if (!by && e.key !== 'Home' && e.key !== 'End') return
      e.preventDefault()
      setPlaying(false)
      go(by ? now.current + by : e.key === 'Home' ? 0 : end)
    },
  }
  return { at, slider, button }
}

function statusAt(shown: LocalShown, at: number) {
  return shown.coachReading ? spotResult(shown).word : !shown.answers.length ? 'Nobody answered.' : goalResult(shown).status === 'uncertain' ? 'Too close to call' : coverageAt(shown, at)
}

export const ReplayMap = memo(function ReplayMap({ world, shown, visitor, at }: {
  world: World; shown: LocalShown; visitor?: Draft | null; at: number
}) {
  const reached = (seat: number) => shown.reading.arrivals.find((a) => a.seat === seat)?.at ?? null
  // The visitor moves on the same clock but never counts toward coverage.
  const paths = useMemo(() => visitor ? [...shown.answers, { ...visitor, seat: VISITOR } as const] : shown.answers, [shown, visitor])
  const lines = useMemo(() => new Map(paths.map((a) => [a.seat, curveOf(a.path, world, shown.notes.spot)])), [paths, shown, world])
  const dots = paths.map(a => {
    const share = a.hold ? 1 : shareAt(a, reached(a.seat), at)
    return { seat: a.seat, share, ...(a.hold ? a.path[0]! : pointOn(lines.get(a.seat)!, share)) }
  })
  const second = Math.floor(at + 1e-6)
  const status = statusAt(shown, at)
  const open = status === 'Open'
  // The dots move, so the word keeps clear of every place they pass.
  const ways = useMemo(() => paths.flatMap((a) => (a.hold ? [a.path[0]!] : Array.from({ length: STEPS + 1 }, (_, i) => pointOn(lines.get(a.seat)!, i / STEPS)))), [paths, lines])
  return (
    <MapView world={world} markers={dots} me={visitor ? VISITOR : undefined} showNames={false} label={`${second} seconds after the freeze`}>
      <Spot part="ring" points={shown.notes.spot} word="" open={open} />
      <Arrows arrows={paths.map((a, i) => ({ ...a, mine: a.seat === VISITOR, curve: lines.get(a.seat)!, drawn: Math.max(0.001, dots[i]!.share) }))} />
      <Spot part="word" points={shown.notes.spot} word={status} room="After the check" open={open} avoid={ways} />
      {dots.map(p => <Dot key={p.seat} at={p} seat={p.seat} mine={p.seat === VISITOR} name={p.seat === VISITOR ? 'You' : String(p.seat)} />)}
    </MapView>
  )
})

/** All five on one clock. The spot shows stripes and the word Open while nobody covers it. */
export function PlayBack({ world, shown, still, alone, visitor }: { visitor?: Draft | null; world: World; shown: LocalShown; still: boolean; alone: boolean }) {
  const id = useId()
  const [sound, setSound] = useState(false)
  useEffect(() => stopNotes, [])
  const toggle = () => {
    if (sound) stopNotes()
    else wakeSound(() => setSound(false))
    setSound(!sound)
  }
  const clock = useReplay(clockEnd(shown), { autoplay: !still, sound: sound ? shown : undefined })
  const at = clock.at ?? 0
  const second = Math.floor(at + 1e-6)
  return (
    <div className="grid gap-3">
      <ReplayMap world={world} shown={shown} visitor={visitor} at={at} />
      <TimeStrip shown={shown} at={at} alone={alone} />
      <label className="grid" htmlFor={id}>
        <span>Second <b>{second}</b>. The first attacker goes in at {about(shown.scene)}second <b>{shown.entryAt}</b>.</span>
        <input id={id} {...clock.slider} aria-valuetext={`Second ${+at.toFixed(1)}. ${statusAt(shown, at)}.`} />
      </label>
      <div className="flex flex-wrap gap-2">
        {clock.button}
        <button type="button" className="toggle" aria-label="Sound" aria-pressed={sound} onClick={toggle}>{sound ? 'Sound on' : 'Sound off'}</button>
      </div>
    </div>
  )
}
