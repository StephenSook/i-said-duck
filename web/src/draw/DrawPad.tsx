import { describe } from '../map/describe.ts'
import { ourTurret } from '../us.ts'
import constants from '@duck/contracts/constants.json'
import type { Draft, Place, Point, Round, Seat } from '@duck/contracts'
import { isUsable, pathLength, pointAlong, reachRadius } from '@duck/reader'
import { DraftWarning } from '../ui/StepShell.tsx'
import { ExampleAnswers } from '../ui/SourceTag.tsx'
import { useContext, useEffect, useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { landmark } from '../local/lines.ts'
import { coordinates, RouteEditor } from './RouteEditor.tsx'
import { keep, kept } from '../local/keep.ts'
import { Arrow, MapView, SET_UP, Spot } from '../map/MapView.tsx'
import { nice } from '../ui/words.ts'
import { follow } from '../map/follow.ts'
import { stoppedShort } from '../map/stoppedShort.ts'
import { inWorld } from '@duck/contracts/walls'
import type { World } from '../map/world.ts'
import { DRAWING_FAULTS } from './faults.ts'
import { ghostEnd, HAND_SCALE } from './ghost.ts'
import { useHints } from './hints.ts'
import { markedSpot, toolAt } from './toolAt.ts'

/** How close to the dot a finger or pen must start to draw, in screen pixels. Both phone apps use the same. */
const REACH = 56
const BEHIND = 'That is behind a wall. Drag from your dot and go around it.'
const MOST_POINTS = constants.maxPoints

/** What is on the pad. Kept in this tab as it changes, so a locked phone or a reload loses nothing. `at` is null until the player moves the tool. */
type Pad = { path: Point[]; strokes: number[]; hold: boolean; place: string; leaveAt: number; ability: string; at: number | null; auto?: boolean; level: number }

export function DrawPad({ world, round, seat, places, roundEndsAt, abilities, onLock, fault, busy = false, ended = false, slot, button = 'Lock my arrow', guess = false, handoff = false, children }: {
  world: World; round: Round; seat: Seat; places: Place[]; roundEndsAt: number; abilities: string[]
  onLock: (draft: Draft) => void; fault: string | null; busy?: boolean; ended?: boolean; slot?: string; button?: string; guess?: boolean; handoff?: boolean; children?: ReactNode
}) {
  const id = useId()
  const svg = useRef<SVGSVGElement>(null)
  const me = round.scene.players.find((p) => p.seat === seat)!
  // Paint the wider You tag first so a nearby seat stays visible above it.
  const scene = useMemo(() => guess ? round.scene : {
    ...round.scene, players: [me, ...round.scene.players.filter(p => p !== me)],
  }, [guess, me, round.scene])
  const start = { x: me.x, y: me.y }
  const all = [...places, ...markedSpot(round.notes.habitId === ourTurret ? 'Our turret' : 'Where they set up', round.notes, places)]
  const [pad, setPad] = useState<Pad>(() => {
    const old = slot ? kept<Pad>(slot) : null
    if (old && Array.isArray(old.path) && old.path.length <= constants.maxPoints &&
      old.path.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && inWorld(p, world)) &&
      Array.isArray(old.strokes) && old.strokes.every(Number.isFinite) && typeof old.hold === 'boolean' &&
      typeof old.place === 'string' && typeof old.ability === 'string' && [old.leaveAt, old.at ?? 1, old.level].every(Number.isFinite))
      // A drawing without `auto` is from before we chose the place of a tool. It always said the end. With no tool, that was nobody's choice.
      return old.auto || old.ability || (old.at ?? 1) !== 1 ? { ...old, auto: true } : { ...old, auto: true, at: null }
    return { path: [], strokes: [], hold: false, place: '', leaveAt: 0, ability: '', at: null, auto: true, level: me.level }
  })
  const [saved, setSaved] = useState(true)
  const [hint, setHint] = useState('')
  const drawing = useRef<{
    id: number; x: number; y: number; began: number; blocked: boolean; stroke: Pick<Pad, 'path' | 'strokes'>
  } | null>(null)
  useEffect(() => {
    // Keep the unfinished path but never join a new touch to an interrupted stroke.
    const stop = () => { drawing.current = null }
    window.addEventListener('blur', stop)
    document.addEventListener('visibilitychange', stop)
    return () => {
      window.removeEventListener('blur', stop)
      document.removeEventListener('visibilitychange', stop)
    }
  }, [])
  const touched = useRef(false)
  const walk = useRef(0)
  const change = (more: Partial<Pad>) => {
    if (busy) return
    touched.current = true
    if (more.path || more.hold !== undefined) walk.current++
    if (hint !== BEHIND || more.path || more.hold) setHint('')
    setPad(old => ({ ...old, ...more }))
  }
  useEffect(() => { if (slot && touched.current) setSaved(keep(slot, pad)) }, [slot, pad])

  const { path, hold, leaveAt, ability, level } = pad
  const at = pad.at ?? (ability && level === round.notes.spotLevel ? toolAt(path, round.notes.spot) : 1)
  // Our own choice can lie between the steps of the slider. The slider shows it exactly.
  const between = pad.at === null && at > 0 && at < 1
  const limits = { topSpeed: constants.topSpeed, roundEndsAt }
  const draft: Draft = hold
    ? { path: [start], leaveAt: 0, stamp: ability ? { ability, at: 0 } : null, endLevel: me.level, hold: true }
    : { path, leaveAt, stamp: ability ? { ability, at } : null, endLevel: level, ...(pad.strokes.length === path.length ? { strokeMs: pad.strokes } : {}) }
  const tooFar = !hold && path.length > 1 && isUsable(draft, limits) === 'too-far' ? DRAWING_FAULTS['too-far'].join(' ') : ''

  const place = (clientX: number, clientY: number) => {
    const matrix = svg.current!.getScreenCTM()!.inverse()
    // A browser gives an SVG its own kind of matrix, without the newer methods.
    const { x, y } = new DOMPoint(clientX, clientY).matrixTransform(matrix)
    return { point: { x, y }, scale: Math.hypot(matrix.a, matrix.b) }
  }
  const near = (x: number, y: number) => {
    const { point, scale } = place(x, y)
    return Math.hypot(point.x - start.x, point.y - start.y) <= REACH * scale
  }
  // A finger or pen draws only when it starts near the dot. Anywhere else it scrolls the page, so a swipe never changes an arrow. A tap still walks there.
  const tap = useRef<{ id: number; x: number; y: number } | null>(null)
  const isNear = useRef(near)
  isNear.current = near
  useEffect(() => {
    if (ended || busy) return
    const map = svg.current!
    const hold = (e: TouchEvent) => { const t = e.touches[0]!; if (e.touches.length === 1 && isNear.current(t.clientX, t.clientY)) e.preventDefault() }
    map.addEventListener('touchstart', hold, { passive: false })
    return () => map.removeEventListener('touchstart', hold)
  }, [ended, busy])
  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (drawing.current !== null || !e.isPrimary || busy) return
    setHint('')
    if (e.pointerType !== 'mouse' && !near(e.clientX, e.clientY)) {
      tap.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
      return
    }
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    begin(e, false)
  }
  const begin = (e: PointerEvent, tapOnly: boolean) => {
    const { point } = place(e.clientX, e.clientY)
    const ownLabel = (e.target as Element).closest('[data-dot]')?.getAttribute('data-dot') === (guess ? String(seat) : 'You')
    const away = !ownLabel && Math.hypot(point.x - start.x, point.y - start.y) > 4
    const initial = { path: [start], strokes: [0] }
    // Taps need a floor destination. Only a moving finger can slide along a wall.
    const next = away ? follow(initial, point, 0, world, 0) : initial
    const blocked = away && next === initial
    if (blocked && tapOnly) return setHint(BEHIND)
    change({ hold: false, place: '', ...next, level: me.level })
    if (!tapOnly) drawing.current = { id: e.pointerId, x: e.clientX, y: e.clientY, began: e.timeStamp, blocked, stroke: next }
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const drag = drawing.current
    if (busy || drag?.id !== e.pointerId) return
    const { point, scale } = place(e.clientX, e.clientY)
    // A lift can arrive before React paints the last move.
    const next = follow(drag.stroke, point, scale, world, Math.round(e.timeStamp - drag.began))
    if (next === drag.stroke) return
    drag.stroke = next
    setPad(old => ({ ...old, ...next }))
  }
  const up = (e: PointerEvent) => {
    const from = tap.current
    if (from?.id === e.pointerId) {
      tap.current = null
      if (busy || e.type !== 'pointerup' || Math.hypot(e.clientX - from.x, e.clientY - from.y) >= 10) return
      begin(e, true)
      return
    }
    const drag = drawing.current
    if (drag?.id !== e.pointerId) return
    drawing.current = null
    if (e.type !== 'pointerup') return
    const stationary = drag.x === e.clientX && drag.y === e.clientY && drag.stroke.path.length === 1
    if (stationary ? drag.blocked : stoppedShort(drag.stroke.path, place(e.clientX, e.clientY).point, world)) setHint(BEHIND)
  }

  const reach = reachRadius(leaveAt, limits)
  const usual = (reach * constants.runSpeed) / constants.topSpeed
  const stampAt = !ability ? null : hold ? start : path.length > 1 ? pointAlong(path, at) : null
  const seconds = !hold && path.length > 1 ? leaveAt + pathLength(path) / constants.runSpeed : null
  const ready = hold || path.length > 1
  const submit = () => {
    if (busy || !ready) return
    // A route still loading or a finger still down cannot change this answer.
    walk.current++
    drawing.current = tap.current = null
    onLock(draft)
  }
  const example = useContext(ExampleAnswers)
  const hints = useHints(guess || !!example, ready, hold)
  if (ended) return <div className="grid gap-3">
    {children}
    <MapView world={world} scene={round.scene} label={guess ? 'Your guess' : 'Your drawing'} showNames={false}>
      <Spot points={round.notes.spot} word={SET_UP} />
      <Arrow path={draft.path} hold={hold} seat={seat} mine guess={guess} />
    </MapView>
  </div>
  const ghost = hints.show ? ghostEnd(start, round.notes.spot, world, round.scene.players) : null
  const levels = [...new Set([round.notes.spotLevel, ...world.places.map((p) => p.level)])].sort((a, b) => a - b)
  const guide = path.length >= MOST_POINTS ? 'Point limit reached. Start a shorter line.' : hint || tooFar || hints.hint

  return (
    <div className="pad-box"><div className={children ? 'drawpad-wide' : 'grid gap-4'}>
      {children && <div className="intro grid content-start gap-3">{children}</div>}
      <div className="pad grid content-start gap-2">
        <p className="m-0 min-h-lh font-extrabold" data-pad-hint="">{!handoff && !ready && !guide && <>Drag where {guess ? 'they' : 'you'} go</>}</p>
        <MapView
          world={world} scene={scene} {...(guess ? {} : { me: seat })} mover={seat} svgRef={svg} className="drawing" clear={round.notes.spot} under={hold ? [] : path}
          label={`Map of ${nice(world.name)}. ${round.notes.habitId === ourTurret ? 'Attack our turret near Bakery door. ' : ''}${guess ? `Guess for seat ${seat}. Drag from their dot` : `You are seat ${seat}. Drag from your dot`}, or use the list below. Start near ${landmark(start, world.places)}, ${coordinates(start)}. ${describe(world, round.scene, round.notes.spot)}`}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onLostPointerCapture={(e) => { if (e.target === e.currentTarget) up(e) }}
        >
          {/* Normal running reaches the inner edge. Nobody in the data got past the outer one. */}
          {!hold && [0, 0.25, 0.5, 0.75, 1].map((share) => (
            <circle key={share} cx={start.x} cy={start.y} r={usual + (reach - usual) * share} fill="none" stroke="#0a1a33" strokeOpacity={0.34 * (1 - share) + 0.06} strokeWidth={0.5} />
          ))}
          <Spot points={round.notes.spot} word={round.notes.habitId === ourTurret ? 'Our turret' : SET_UP} />
          <Arrow path={hold ? [start] : path} hold={hold} seat={seat} mine label={false} guess={guess} />
          {ghost && (
            <g pointerEvents="none" aria-hidden="true" stroke="#0a1a33" strokeLinecap="round">
              <g className="ghost">
                <path d={`M${start.x} ${start.y}L${ghost.x} ${ghost.y}`} pathLength={1} strokeWidth={0.8} fill="none"
                  style={{ animationDuration: '1s', animationIterationCount: 1, animationFillMode: 'both' }} />
              </g>
              <g transform={`translate(${start.x} ${start.y})`} style={{ '--gx': `${ghost.x - start.x}px`, '--gy': `${ghost.y - start.y}px` } as React.CSSProperties}>
                <g data-finger="" onAnimationEnd={hints.stop} style={hints.still
                  ? { transform: 'translate(var(--gx), var(--gy))' }
                  : { animation: 'ghost-go 1s var(--ease-pop) both' }}>
                  <path fill="#ffc93c" strokeWidth={0.4} strokeLinejoin="round" transform={`rotate(${ghost.angle}) scale(${HAND_SCALE})`}
                    d="M-.7 4V.7a.7.7 0 0 1 1.4 0v2a.65.65 0 0 1 1.3 0v.4a.65.65 0 0 1 1.3 0v.5a.6.6 0 0 1 1.2 0V5Q4.5 8 2 8H1Q0 8-1 6.5L-2.6 4a.7.7 0 0 1 1.1-.8Z" />
                </g>
              </g>
            </g>
          )}
          {stampAt && (
            <g transform={`translate(${stampAt.x} ${stampAt.y})`} data-stamp="">
              <rect x={-1.7} y={-1.7} width={3.4} height={3.4} rx={0.8} fill="#ffc93c" stroke="#0a1a33" strokeWidth={0.5} />
              <path d="M0.4 -1.1L-0.8 0.3H0.1L-0.3 1.2L0.9 -0.3H0z" fill="#0a1a33" />
            </g>
          )}
        </MapView>
        <p className="guide m-0" role="status" data-reserve={tooFar || BEHIND} data-pad-hint={guide === hints.hint ? '' : undefined} data-loud={hint || tooFar ? '' : undefined}>
          {guide && <span>{guide}</span>}
        </p>
      </div>

      <div className="controls grid content-start gap-3 lg:gap-2">
        <fieldset disabled={busy} className={`m-0 grid gap-3 border-0 p-0 ${children ? 'lg:gap-2' : 'sm:grid-cols-2'}`}>
          <label className="grid">
            <span>{hold ? (guess ? 'They stay on their dot.' : 'You stay on your dot.') : <>Leave at <b>{leaveAt} s</b>{seconds !== null && <>, there at <b>{seconds.toFixed(0)} s</b></>}</>}</span>
            <input className="slider" type="range" min={0} max={roundEndsAt} step={1} value={hold ? 0 : leaveAt} disabled={hold} aria-valuetext={`${leaveAt} seconds`}
              onPointerUp={hints.setTime} onKeyDown={e => { if (e.key === 'Home' || e.key === 'End') hints.setTime() }}
              onChange={(e) => { change({ leaveAt: Number(e.target.value) }); hints.setTime() }} />
          </label>
          {!guess && <div className="grid gap-1">
            <label htmlFor={`${id}-a`}>Use an ability?</label>
            <span id={`${id}-tool`} className="sr-only">A tool like a drone</span>
            <select id={`${id}-a`} aria-describedby={`${id}-tool`} className="pick" value={ability} onChange={(e) => change({ ability: e.target.value })}>
              <option value="">No</option>
              {abilities.map((a) => <option key={a}>{a}</option>)}
            </select>
          </div>}
          {ability && !hold && (
            <label className="grid">
              <span>Where on your path? <b>{at === 1 ? 'At the end' : at === 0 ? 'At the start' : `${Math.round(at * 100)}% of the way`}</b></span>
              <input className="slider" type="range" min={0} max={1} aria-valuetext={`${Math.round(at * 100)}% of the way`} step={between ? 'any' : 0.05} value={at} onChange={(e) => {
                  const next = Number(e.target.value)
                  // One key press moves a little from a place between two steps. Go on to a step on that side.
                  change({ at: between ? Math[next < at ? 'floor' : 'ceil'](next * 20) / 20 : next })
                }} />
            </label>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid min-w-0 flex-1 basis-40 gap-1">
              <span>Place</span>
              <select aria-label="No drawing? Choose a place" className="pick" aria-describedby={`${id}-route`} value={pad.place} onChange={async (e) => {
                const chosen = all.find((p) => p.name === e.target.value)!
                const mine = ++walk.current
                // Finding a walk is not part of opening the page.
                const path = chosen.routeFrom?.[seat] ?? await import('../map/route.ts').then(m => m.route(start, chosen.at, world), () => null)
                // A newer drawing or choice wins over a walk that took a while to load. Another ability or time does not stop it.
                if (mine !== walk.current) return
                if (!path) return setHint('This walk did not load. Choose it again.')
                if (path.length < 2) return setHint(path.length ? 'Already there. Stay here instead.' : BEHIND)
                change({ place: chosen.name, path, strokes: [], hold: false, level: chosen.level })
              }}>
                <option value="" disabled>Where to?</option>
                {all.map((p) => <option key={p.name}>{p.name}</option>)}
              </select>
            </label>
            <button type="button" className="toggle" aria-pressed={hold} onClick={() => change(hold ? { hold: false } : { hold: true, path: [], strokes: [], place: '', leaveAt: 0 })}>{guess ? 'They stay' : 'Stay here'}</button>
          </div>
          <span id={`${id}-route`} className="sr-only">Choose a stored route or edit its points. Stay here keeps the start and uses any ability there.</span>
          <RouteEditor start={start} world={world} spot={round.notes.spot} limit={MOST_POINTS} path={path} warn={setHint}
            onChange={points => change({ path: points, strokes: [], place: '', hold: false })} />
          <span role="status" className="sr-only">{!example && ready && !hold && !pad.strokes.length && !tooFar
            ? `Your route ends at ${coordinates(path.at(-1)!)}. There at ${seconds!.toFixed(1)} seconds.` : ''}</span>
          {levels.length > 1 && !hold && (
            <label className="grid gap-1">
              <span>Which level do you finish on?</span>
              <select className="pick" value={level} onChange={(e) => change({ level: Number(e.target.value) })}>{levels.map((l) => <option key={l}>{l}</option>)}</select>
            </label>
          )}
        </fieldset>
        {fault && <p className="fault m-0" role="alert">{fault}</p>}
        {!saved && <DraftWarning>Not saved. If this page closes, your drawing is gone.</DraftWarning>}
        <div className="lock-bar" data-follow={!hints.hint && ready}>
          <button type="button" className="button lock w-full" disabled={!ready} aria-disabled={busy || undefined} onClick={submit}>{button}</button>
        </div>
      </div>
    </div></div>
  )
}
