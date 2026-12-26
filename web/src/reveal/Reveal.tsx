import constants from '@duck/contracts/constants.json'
import type { Seat, Shown } from '@duck/contracts'
import { pathLength, pointAlong } from '@duck/reader'
import { useEffect, useId, useState } from 'react'
import { Arrow, Dot, MapView, Spot } from '../map/MapView.tsx'
import type { World } from '../map/route.ts'
import { useClock, useStill } from '../ui/motion.ts'
import { countPlans, goalLine, openLine, spotLine } from './say.ts'

// Dots, then every arrow at once, then a pause so eyes can compare, then the spot, then one sentence.
const AT = { arrows: 0.45, drawn: 1.05, spot: 1.65, words: 2.1, next: 2.4 }

export const spotWord = (s: Shown) => (!s.reading.sure ? 'Too close to call' : s.reading.owner === 'nobody' ? 'Nobody' : s.reading.owner === 'one' ? `Seat ${s.reading.seats[0]}` : `${s.reading.seats.length} people`)
const isOpen = (s: Shown) => s.reading.sure && s.reading.uncoveredFor > 0

export function Picture({ world, shown, drawn = 1, settled = true, mine }: { world: World; shown: Shown; drawn?: number; settled?: boolean; mine?: Seat }) {
  return (
    <MapView world={world} label={`${countPlans(shown.reading)} ${spotLine(shown)}`} showNames={false}>
      <Spot points={shown.notes.spot} word={settled ? spotWord(shown) : 'They set up here'} open={settled && isOpen(shown)} />
      {shown.answers.map((a) => (
        <Arrow key={a.seat} path={a.path} seat={a.seat} mine={a.seat === mine} label={false} drawn={drawn} second={settled ? a.leaveAt + pathLength(a.path) / constants.runSpeed : undefined} />
      ))}
      {shown.scene.players.filter((p) => p.seat).map((p) => (
        <g key={p.seat} opacity={shown.answers.some((a) => a.seat === p.seat) ? 1 : 0.55}><Dot at={p} name={p.seat === mine ? 'You' : String(p.seat)} mine={p.seat === mine} /></g>
      ))}
      {settled && shown.reading.owner === 'nobody' && shown.reading.sure && <EmptyUniform shown={shown} />}
    </MapView>
  )
}

/** A dashed outline where nobody took the job. */
function EmptyUniform({ shown }: { shown: Shown }) {
  const spot = shown.notes.spot
  const x = spot.reduce((s, p) => s + p.x, 0) / spot.length
  const y = spot.reduce((s, p) => s + p.y, 0) / spot.length
  return (
    <g transform={`translate(${x} ${y})`} fill="#fff" stroke="#0a1a33" strokeWidth={0.4} strokeDasharray="0.8 0.6">
      <circle cy={-1.4} r={1.1} /><path d="M-1.9 2.4V1.1A1.6 1.6 0 0 1 -0.3 0H0.3A1.6 1.6 0 0 1 1.9 1.1V2.4z" />
    </g>
  )
}

export function Reveal({ world, shown, children, mine }: { world: World; shown: Shown; children?: React.ReactNode; mine?: Seat }) {
  const still = useStill()
  const [t, finish] = useClock(true, AT.next, still)
  useEffect(() => {
    if (t >= AT.next) return
    const skip = () => finish()
    addEventListener('keydown', skip)
    return () => removeEventListener('keydown', skip)
  })
  const [replay, setReplay] = useState(false)
  const drawn = Math.max(0, Math.min(1, (t - AT.arrows) / (AT.drawn - AT.arrows)))
  const eased = 1 - (1 - drawn) ** 3
  const missing = shown.seats.filter((s) => s.state !== 'answered')

  return (
    <div className="grid items-start gap-6 lg:grid-cols-12" onPointerDown={() => t < AT.next && finish()}>
      <div className="card lg:col-span-8">
        {replay ? <PlayBack world={world} shown={shown} still={still} /> : <Picture world={world} shown={shown} drawn={eased} settled={t >= AT.spot} mine={mine} />}
        <p className="mt-3 mb-0">"{shown.wording}"</p>
      </div>
      <div className="grid gap-4 lg:col-span-4" aria-live="polite">
        {t >= AT.words && (
          <div className="card grid gap-3">
            <h1 className="title title-lg" style={{ '--lines': 2 } as React.CSSProperties}>{countPlans(shown.reading)}</h1>
            <p className="m-0 text-xl font-extrabold">{spotLine(shown)}</p>
            <p className="m-0">{goalLine(shown)}</p>
            {shown.reading.sure && <p className="m-0">{openLine(shown.reading)}</p>}
            {missing.length > 0 && <p className="m-0">No answer from {missing.map((s) => `seat ${s.seat}`).join(', ')}.</p>}
            <PlayersSaid shown={shown} />
          </div>
        )}
        {t >= AT.next && (
          <>
            {children}
            <button type="button" className="button quiet" onClick={() => setReplay(!replay)}>{replay ? 'Show all arrows' : 'Play it back'}</button>
          </>
        )}
      </div>
    </div>
  )
}

function PlayersSaid({ shown }: { shown: Shown }) {
  if (!shown.reasons.length) return null
  const said = new Set(shown.reasons.map((r) => r.reason.word.toLowerCase()))
  return (
    <p className="m-0"><b>Players said: </b>
      {shown.wording.split(/(\s+)/).map((w, i) => {
        const hit = said.has(w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, ''))
        return hit ? <b key={i} className="underline decoration-4 underline-offset-4">{w}</b> : <span key={i} className="opacity-70">{w}</span>
      })}
    </p>
  )
}

/** All five on one clock. The spot shows stripes and the word Open while nobody covers it. */
function PlayBack({ world, shown, still }: { world: World; shown: Shown; still: boolean }) {
  const id = useId()
  const end = shown.entryAt + constants.openWindow
  const [playing, setPlaying] = useState(!still)
  const [at, setAt] = useState(0)
  useEffect(() => {
    if (!playing) return
    let frame = 0
    let last = 0
    const tick = (now: number) => {
      const step = last ? (now - last) / 1000 : 0
      last = now
      setAt((old) => Math.min(end, old + step * 2))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, end])
  const open = at >= shown.entryAt && at < shown.entryAt + shown.reading.uncoveredFor
  return (
    <div className="grid gap-2">
      <MapView world={world} showNames={false} label={`${at.toFixed(0)} seconds after the freeze`}>
        <Spot points={shown.notes.spot} word={open ? 'Open' : at >= shown.entryAt ? 'Covered' : 'Entry not here yet'} open={open} />
        {shown.answers.map((a) => <Arrow key={a.seat} path={a.path} seat={a.seat} label={false} drawn={Math.max(0.001, Math.min(1, ((at - a.leaveAt) * constants.runSpeed) / pathLength(a.path)))} />)}
        {shown.answers.map((a) => <Dot key={a.seat} at={pointAlong(a.path, ((at - a.leaveAt) * constants.runSpeed) / pathLength(a.path))} name={String(a.seat)} />)}
      </MapView>
      <label htmlFor={id}>Second <b>{at.toFixed(0)}</b>. The entry comes at second <b>{shown.entryAt}</b>.</label>
      <input id={id} className="slider" type="range" min={0} max={end} step={0.1} value={at} onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)) }} />
      <button type="button" className="button quiet justify-self-start" onClick={() => { if (at >= end) setAt(0); setPlaying(at >= end || !playing) }}>{at >= end ? 'Play again' : playing ? 'Pause' : 'Play'}</button>
    </div>
  )
}
