import constants from '@duck/contracts/constants.json'
import type { Draft, Place, Point, Round, Seat } from '@duck/contracts'
import { isUsable, pathLength, pointAlong, reachRadius } from '@duck/reader'
import { useId, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Arrow, MapView, Spot } from '../map/MapView.tsx'
import { hitsWall, inWorld, type World } from '../map/route.ts'

const MIN_STEP = 0.6

/** Keep a line under the point limit without changing its shape much. */
const thin = (path: Point[]) => {
  const every = Math.ceil(path.length / 300)
  return path.filter((_, i) => i % every === 0 || i === path.length - 1)
}

export function DrawPad({ world, round, seat, places, roundEndsAt, abilities, onLock, fault, busy = false, children }: {
  world: World; round: Round; seat: Seat; places: Place[]; roundEndsAt: number; abilities: string[]
  onLock: (draft: Draft) => void; fault: string | null; busy?: boolean; children?: ReactNode
}) {
  const id = useId()
  const svg = useRef<SVGSVGElement>(null)
  const me = round.scene.players.find((p) => p.seat === seat)!
  const start = { x: me.x, y: me.y }
  const [path, setPath] = useState<Point[]>([])
  const [leaveAt, setLeaveAt] = useState(0)
  const [ability, setAbility] = useState('')
  const [at, setAt] = useState(0.8)
  const [hint, setHint] = useState('')
  const drawing = useRef(false)
  const began = useRef(0)
  const strokes = useRef<number[]>([])

  const limits = { topSpeed: constants.topSpeed, roundEndsAt }
  const draft: Draft = { path: thin(path), leaveAt, stamp: ability ? { ability, at } : null, endLevel: 0 }
  const ready = isUsable(draft, limits)

  const place = (e: PointerEvent): Point => {
    const box = svg.current!.getBoundingClientRect()
    return { x: ((e.clientX - box.left) / box.width) * world.size.w, y: ((e.clientY - box.top) / box.height) * world.size.h }
  }
  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (!e.isPrimary || busy) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drawing.current = true
    began.current = e.timeStamp
    strokes.current = [0]
    setHint('')
    // A tap away from the dot draws a straight walk there, so tapping works as well as dragging.
    const p = place(e)
    const straight = Math.hypot(p.x - start.x, p.y - start.y) > 4
    if (straight && hitsWall(start, p, world.walls)) {
      setPath([start])
      setHint('That is behind a wall. Drag from your dot and go around it.')
    } else setPath(straight ? [start, p] : [start])
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (!drawing.current || !e.isPrimary) return
    const p = place(e)
    const now = e.timeStamp - began.current
    setPath((old) => {
      const last = old[old.length - 1] ?? start
      if (!inWorld(p, world) || Math.hypot(p.x - last.x, p.y - last.y) < MIN_STEP) return old
      if (hitsWall(last, p, world.walls)) return old
      strokes.current.push(now)
      return [...old, p]
    })
  }
  const up = () => { drawing.current = false }

  const reach = reachRadius(leaveAt, limits)
  const stampAt = path.length > 1 ? pointAlong(path, at) : null
  const seconds = path.length > 1 ? leaveAt + pathLength(path) / constants.runSpeed : null

  return (
    <div className={children ? 'drawpad-wide' : 'grid gap-4'}>
      {children && <div className="intro grid content-start gap-3">{children}</div>}
      <div className="pad grid content-start gap-3"><MapView
        world={world} scene={round.scene} me={seat} svgRef={svg} className="drawing"
        clear={round.notes.spot}
        label={`Map of ${world.name}. You are seat ${seat}. Drag from your dot, or use the list below.`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      >
        <circle cx={start.x} cy={start.y} r={reach} fill="none" stroke="#0a1a33" strokeOpacity={0.35} strokeWidth={0.4} strokeDasharray="1.4 1.4" />
        <Spot points={round.notes.spot} word="They set up here" />
        <Arrow path={path} seat={seat} mine label={false} />
        {stampAt && ability && (
          <g transform={`translate(${stampAt.x} ${stampAt.y})`}>
            <rect x={-1.7} y={-1.7} width={3.4} height={3.4} rx={0.8} fill="#ffc93c" stroke="#0a1a33" strokeWidth={0.5} />
            <path d="M0.4 -1.1L-0.8 0.3H0.1L-0.3 1.2L0.9 -0.3H0z" fill="#0a1a33" />
          </g>
        )}
      </MapView>
      {hint && <p className="fault m-0" role="status">{hint}</p>}
      </div>

      <div className="controls grid content-start gap-3">
      <div className={children ? 'grid gap-3' : 'grid gap-4 sm:grid-cols-2'}>
        <label className="grid" htmlFor={`${id}-t`}>
          <span>Leave at <b>{leaveAt.toFixed(0)} s</b>{seconds !== null && <>, there at <b>{seconds.toFixed(0)} s</b></>}</span>
          <input id={`${id}-t`} className="slider" type="range" min={0} max={roundEndsAt} step={1} value={leaveAt} onChange={(e) => setLeaveAt(Number(e.target.value))} />
        </label>
        <label className="grid gap-1" htmlFor={`${id}-a`}>
          <span>Use an ability?</span>
          <select id={`${id}-a`} className="pick" value={ability} onChange={(e) => setAbility(e.target.value)}>
            <option value="">No</option>
            {abilities.map((a) => <option key={a}>{a}</option>)}
          </select>
        </label>
        {ability && (
          <label className="grid" htmlFor={`${id}-s`}>
            <span>Where on your path?</span>
            <input id={`${id}-s`} className="slider" type="range" min={0} max={1} step={0.05} value={at} onChange={(e) => setAt(Number(e.target.value))} />
          </label>
        )}
        <label className="grid gap-1" htmlFor={`${id}-p`}>
          <span>No drawing? Choose a place</span>
          <select id={`${id}-p`} className="pick" value="" onChange={(e) => {
            const chosen = places.find((p) => p.name === e.target.value)
            if (chosen) { strokes.current = []; setHint(''); setPath(chosen.routeFrom[seat]) }
          }}>
            <option value="" disabled>Pick where you would go</option>
            {places.map((p) => <option key={p.name}>{p.name}</option>)}
          </select>
        </label>
      </div>

      {fault && <p className="fault m-0" role="alert">{fault}</p>}
      <button type="button" className="button w-full" disabled={path.length < 2 || busy} onClick={() => onLock(strokes.current.length === path.length ? { ...draft, path, strokeMs: strokes.current } : draft)}>
        {ready === 'too-far' ? 'Too far to run in time' : 'Lock my arrow'}
      </button>
      </div>
    </div>
  )
}
