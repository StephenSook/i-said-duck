import { FeelLine, Paths } from '../reveal/Paths.tsx'
import { hundredths } from '../reveal/replay.ts'
import { spotResult } from '../reveal/say.ts'
import type { Seat } from '@duck/contracts'
import { weWereSure } from '@duck/contracts/lines'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { SEATS, type LocalShown } from '../local/room.ts'
import { Arrow, Dot, line, MapView, Spot } from '../map/MapView.tsx'
import type { World } from '../map/route.ts'
import { coverageAt, finish, openSeconds, position, timeline } from './model.ts'
import type { buildScene, Projection } from './scene.ts'
import { about } from '../ui/words.ts'

type Props = {
  world: World
  shown: LocalShown
  at: number
  onAt: (second: number) => void
  still: boolean
  mine?: Seat
}
export const seconds = (value: number) => hundredths(value) + ' s'

function Labels({ picture, mine, shown }: { picture: Projection; mine?: Seat; shown: LocalShown }) {
  const { paths, gap, width, size } = picture
  const open = openSeconds(shown)
  const left = gap.x > width - 148
  const x = left ? gap.x - 144 : gap.x + 28
  const placed: { x: number; y: number; radius: number }[] = []
  const labels = paths.map(({ seat, base, color }) => {
    const radius = seat === mine ? 22 : 14
    // Find the nearest free label position below each actual start.
    const options = []
    for (let down = 0; down < 5; down++) {
      for (let across = -5; across <= 5; across++) {
        const x = Math.max(radius, Math.min(width - radius, base.x + across * 16))
        const y = Math.min(size - 16, base.y + 16 + down * 16)
        if (placed.some(p => Math.abs(p.x - x) < radius + p.radius + 2 && Math.abs(p.y - y) < 30)) continue
        options.push({ x, y, distance: Math.hypot(x - base.x, y - base.y) })
      }
    }
    const { x, y } = options.sort((a, b) => a.distance - b.distance)[0] ?? base
    placed.push({ x, y, radius })
    return { seat, color, base, x, y, radius }
  })
  const markers = paths.toSorted((a, b) => Number(b.faded) - Number(a.faded))
  const groups: (typeof paths)[] = []
  for (const marker of markers) {
    if (marker.faded) continue
    const { x, y } = marker.dot
    const group = groups.find(([first]) => first && Math.hypot(first.dot.x - x, first.dot.y - y) < 12)
    if (group) group.push(marker)
    else groups.push([marker])
  }
  // Project the waiting lines, time markers and upright type onto the same camera plane.
  return <svg className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
    {markers.map(({ seat, path, color, faded }) =>
      <g key={seat} data-seat={seat} opacity={faded ? 0.45 : 1}>
        <path d={line([path[0]!, path[1]!]) + line(path.slice(-2))} stroke={color} strokeWidth="3" strokeDasharray="4 4" />
        <path d={line(path)} stroke="transparent" strokeWidth="22" fill="none" />
      </g>)}
    {markers.map(({ seat, dot, moment, color, faded }) =>
      <g key={seat} data-seat={seat} opacity={faded ? 0.3 : 1}>
        <circle data-x={moment.x} data-y={moment.y} data-second={moment.second} cx={dot.x} cy={dot.y} r="7" fill="#ffc93c" stroke={color} strokeWidth="3" />
      </g>)}
    {groups.filter(group => group.length > 1).map(group => {
      const { dot, seat } = group[0]!
      return <g key={seat} transform={`translate(${dot.x} ${dot.y})`} pointerEvents="none">
        <rect x="-16" y="-11" width="32" height="22" rx="11" fill="#ffc93c" />
        <text y="5" textAnchor="middle" fontSize="14" fontWeight="1000" fill="#0a1a33">x{group.length}</text>
      </g>
    })}
    {labels.map(({ seat, base, color, x, y }) =>
      <path key={seat} data-seat={seat} d={line([base, { x, y }])} stroke={color} strokeWidth="3" />)}
    {labels.map(({ seat, color, radius, x, y }) => {
      return <g key={seat} data-seat={seat} transform={`translate(${x} ${y})`}>
        <rect x={-radius} y="-14" width={radius * 2} height="28" rx="14" fill={color} stroke="white" strokeWidth="3" />
        <text textAnchor="middle" y="5" fill="white" fontSize="14" fontWeight="1000">{mine === seat ? 'You' : seat}</text>
      </g>
    })}
    {!shown.coachReading && weWereSure(shown) && open > 0 && <g fill="#c2321a" pointerEvents="none" data-open={open}>
      <path d={`M${gap.x} ${gap.y}l${left ? -40 : 40} -48v28z`} />
      <rect x={x} y={gap.y - 56} width="116" height="40" rx="12" />
      <text x={x + 58} y={gap.y - 30} fontWeight="1000" fontSize="17" fill="white" textAnchor="middle">Open {seconds(open)}</text>
    </g>}
  </svg>
}

export function TableView({ world, shown, at, onAt, mine }: Props) {
  // Both motion preferences start and remain still until a direct input.
  const [angle, turn] = useState(-0.2)
  const [seat, select] = useState<Seat>()
  const [flat, fallback] = useState(false)
  const [picture, show] = useState<Projection>()
  const host = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; angle: number; seat?: Seat } | null>(null)
  const [model, setModel] = useState<ReturnType<typeof buildScene>>()
  const { start, end } = useMemo(() => timeline(shown), [shown])
  const open = openSeconds(shown)
  const close = shown.answers.length > 0 && !weWereSure(shown)
  const follow = (n: Seat) => select(old => old === n ? undefined : n)
  useEffect(() => {
    if (flat) return
    const canvas = document.createElement('canvas')
    canvas.className = 'absolute inset-0 size-full'
    const failed = () => fallback(true)
    canvas.addEventListener('webglcontextlost', failed)
    let active = true
    let scene: ReturnType<typeof buildScene> | undefined
    import('./scene.ts').then(({ buildScene }) => {
      if (!active) return
      host.current!.prepend(canvas)
      scene = buildScene(canvas, world, shown, mine)
      setModel(scene)
    }).catch(failed)
    return () => {
      active = false
      canvas.removeEventListener('webglcontextlost', failed)
      scene?.dispose()
      canvas.remove()
    }
  }, [flat, world, shown, mine])
  useLayoutEffect(() => {
    if (!model || flat) return
    const draw = () => {
      try { show(model.draw(angle, at, seat)) }
      catch { fallback(true) }
    }
    draw()
    const element = host.current!
    let width = element.clientWidth
    let height = element.clientHeight
    const resize = new ResizeObserver(() => {
      if (width === element.clientWidth && height === element.clientHeight) return
      width = element.clientWidth
      height = element.clientHeight
      draw()
    })
    resize.observe(element)
    return () => resize.disconnect()
  }, [model, angle, at, seat, flat])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).matches?.('select, textarea, input:not([type=range])')) return
      const n = shown.answers.find(a => String(a.seat) === e.key)?.seat
      if (n) follow(n)
      if (!flat && !(e.target instanceof HTMLInputElement) && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault()
        turn(a => a + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 0.25 : -0.25))
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [shown, flat])
  const dots = flat ? shown.answers.map(a => ({ ...position(a, at), seat: a.seat })) : []
  const status = shown.coachReading ? spotResult(shown).word : close ? 'Too close to call' : coverageAt(shown, at)
  return <section className="grid gap-4">
    {mine && !flat && <p className="font-extrabold">Higher means later. Yellow dots show the same second.</p>}
    {flat ? <>
      <p>3D is unavailable. Follow the dots on the flat map.</p>
      <div aria-hidden="true">
        <MapView world={world} markers={dots} me={mine} label="" showNames={false}>
          <Spot points={shown.notes.spot} word={status} open={status === 'Open'} />
          {shown.answers.map(a => <g key={a.seat} opacity={seat && seat !== a.seat ? 0.25 : 1} onClick={() => follow(a.seat)}>
            <Arrow path={a.path} seat={a.seat} mine={a.seat === mine} label={false} />
          </g>)}
          {dots.map(p => <g key={p.seat} opacity={seat && seat !== p.seat ? 0.25 : 1} onClick={() => follow(p.seat)}>
            <Dot at={p} seat={p.seat} name={mine === p.seat ? 'You' : String(p.seat)} mine={mine === p.seat} />
          </g>)}
        </MapView>
      </div>
    </> : <div ref={host} aria-hidden="true" className="relative h-[clamp(330px,42vh,420px)] md:h-[clamp(440px,57vh,580px)] touch-none cursor-grab select-none active:cursor-grabbing"
      onPointerDown={e => {
        const n = (e.target as Element).closest('[data-seat]')?.getAttribute('data-seat')
        drag.current = { x: e.clientX, angle, seat: shown.answers.find(a => String(a.seat) === n)?.seat }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={e => {
        const d = drag.current
        if (d && Math.abs(e.clientX - d.x) > 4) {
          d.seat = undefined
          turn(d.angle - (e.clientX - d.x) / 120)
        }
      }}
      onPointerCancel={() => { drag.current = null }}
      onPointerUp={() => { if (drag.current?.seat) follow(drag.current.seat); drag.current = null }}>
      {picture && <Labels picture={picture} shown={shown} mine={mine} />}
    </div>}
    <div className="flex flex-wrap items-center gap-2">
      {!flat && <><button className="button" onClick={() => turn(a => a - 0.35)}>Turn left</button>
        <button className="button" onClick={() => turn(a => a + 0.35)}>Turn right</button></>}
      <label className="flex min-w-48 flex-1 items-center gap-3 font-black">
        <span className="whitespace-nowrap">Time {seconds(at)}</span>
        <input className="slider min-w-0" type="range" aria-valuetext={seconds(at)} min="0" max={end} step="0.01" value={at} onChange={e => onAt(e.target.valueAsNumber)} />
      </label>
      <b aria-live="polite">{status}</b>
      <span role="status" className="sr-only">{seat ? `Following seat ${seat}.` : 'Showing all paths.'}</span>
    </div>
    {!shown.coachReading && <p className="text-xl font-extrabold">{close && 'Too close to call. '}{open > 0
      ? `The spot stays open for ${seconds(open)} after the first attacker goes in at ${about(shown.scene)}${seconds(start)}.`
      : `The spot is covered when the first attacker goes in at ${about(shown.scene)}${seconds(start)}.`}</p>}
    <FeelLine shown={shown} />
    <Paths shown={shown} world={world} />
    <table className="w-full text-left text-base [&_td]:px-1 [&_th]:px-1 [&_tbody_th]:py-1">
      <caption className="sr-only">Tap a path or press 1 to 5 to follow a seat.</caption>
      <thead><tr><th>Seat</th><th>Leaves</th><th>Ends path</th><th>At spot</th></tr></thead>
      <tbody>{SEATS.map(n => {
        const answer = shown.answers.find(a => a.seat === n)
        const arrival = shown.reading.arrivals.find(a => a.seat === n)?.at
        return <tr key={n} className={seat === n ? 'bg-pale-sun' : 'odd:bg-white'}>
          <th>{answer ? <>
            <button className="toggle min-w-12 px-2" aria-label={`Follow ${n}`} aria-pressed={seat === n} onClick={() => follow(n)}><span className="max-sm:hidden">Follow&nbsp;</span>{n}</button>
            {mine === n && ' (You)'}
          </> : n}</th>
          {answer ? <>
            {answer.hold ? <td colSpan={2}>Stays put</td> : <><td>{seconds(answer.leaveAt)}</td><td>{seconds(finish(answer))}</td></>}
            <td>{arrival == null ? 'Never' : seconds(arrival)}</td>
          </> : <td colSpan={3}>No answer</td>}
        </tr>
      })}</tbody>
      {!shown.coachReading && !close && <tfoot><tr><th colSpan={3}>Time open after the first attacker goes in</th><td>{seconds(open)}</td></tr></tfoot>}
    </table>
  </section>
}
