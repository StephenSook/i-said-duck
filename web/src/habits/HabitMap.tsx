import type { Point } from '@duck/contracts'
import { useLayoutEffect, useRef, useState } from 'react'
import { MapView } from '../map/MapView.tsx'
import type { World } from '../map/route.ts'
import { Word } from '../map/Word.tsx'
import { apart, clear, distance, middle, squares, type Box2 } from './cluster.ts'

const INK = '#0a1a33'
const PLUM = '#8c0068' // An estimate, and nothing else.
/** One hue, light to dark. Ink on the first two and white on the last two all pass 4.5. */
const HEAT = [['#6fb2de', INK], ['#3a8fce', INK], ['#0067b8', '#fff'], ['#003f78', '#fff']] as const
export const heat = (count: number, most: number) => HEAT[Math.min(3, Math.max(0, Math.ceil((4 * count) / (most || 1)) - 1))]!

export type Mark = Point & { count: number }
export type Estimate = Mark & { radius: number; name: string; from?: Point }
export type Ring = { spot: Point[]; word: string; count: number; next?: Point }
export type Letter = Point & { letter: string; team?: 'them' | 'us' }
export type Door = { id: string; at: Point; say: string; go: () => void }   // another habit to open from an empty map

/** The floor with numbers on it. Letters and numbers keep their size in px, however big the map is. */
export function HabitMap({ world, marks = [], ring, stand, letters = [], doors = [], merge = 'sum', label, estimates = [] }: {
  world: World; marks?: Mark[]; ring?: Ring; stand?: Point; letters?: Letter[]; doors?: Door[]; merge?: 'sum' | 'max'; label: string
  estimates?: Estimate[]
}) {
  const frame = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  useLayoutEffect(() => {
    const el = frame.current!
    const measure = () => setScale(Math.min(el.clientWidth / world.size.w, el.clientHeight / world.size.h))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [world])

  const px = 1 / (scale || 1)
  const at = ring && middle(ring.spot)
  const r = ring && at ? Math.max(ring.spot.reduce((s, p) => s + distance(p, at), 0) / ring.spot.length, (ring.count > 999 ? 26 : 17) * px) : 0
  const word = ring && at && pill(ring.word, at, r, world, px, ring.next)
  const around = { world: world.size, ring: at && { ...at, r: r + 6 * px }, avoid: word ? [word] : [] }
  const cells = scale ? squares(marks, { scale, merge, ...around }) : []
  const dots = apart(letters, { size: 32 * px, ...around })
  const most = Math.max(ring?.count ?? 0, ...cells.map((c) => c.count))
  const taken: Box2[] = [
    ...estimates.map(e => ({ ...e, w: 40 * px, h: 28 * px })), // The number. Place names show through the rest of the ring.
    ...(stand ? [{ ...stand, w: 40 * px, h: 40 * px }] : []),
    ...cells, ...(word ? [word] : []), ...(at ? [{ ...at, w: 2 * r, h: 2 * r }] : []),
    ...dots.map((l) => ({ x: l.x, y: l.y, w: 32 * px, h: 32 * px })), ...doors.map((d) => ({ ...d.at, w: 150 * px, h: 52 * px })),
  ]
  const names = scale ? clear(world.places, { scale, world: world.size, from: at ?? stand ?? middle(world.places.map((p) => p.at)), boxes: taken, aside: !!stand }) : []
  const [dark, light] = ring ? heat(ring.count, most) : HEAT[0]
  // The floor is centred in the frame, so the doors above it need the same offset.
  const spare = { x: ((frame.current?.clientWidth ?? 0) - world.size.w * scale) / 2, y: ((frame.current?.clientHeight ?? 0) - world.size.h * scale) / 2 }

  return (
    <div ref={frame} className="hb-map">
      <MapView world={world} showNames={false} label={[label, ...estimates.map(e => e.name)].join(' ')}>
        {estimates.map(({ x, y, count, radius, from = stand ?? at }, i) => (
          <g key={i} data-landing={count} stroke={PLUM}>
            {from && <line x1={from.x} y1={from.y} x2={x} y2={y} strokeWidth={1.5 * px} />}
            <circle cx={x} cy={y} r={radius} fill="white" fillOpacity={0.3} strokeWidth={3 * px}
              strokeDasharray={`${Math.min(7 * px, radius)} ${Math.min(4 * px, radius / 2)}`} />
          </g>
        ))}
        {names.map((n) => <Word key={n.name} x={n.x} room={world.size.w} y={n.y + 5 * px} fontSize={14 * px} fill="#4f4c39">{n.name}</Word>)}
        <g opacity={estimates.length ? 0.25 : 1}>
          {at && ring?.next && <line aria-hidden="true" x1={at.x} y1={at.y} x2={ring.next.x} y2={ring.next.y}
            stroke={INK} strokeWidth={2 * px} strokeDasharray={`${4 * px} ${4 * px}`} />}
          {stand && (
            <g data-stand="" transform={`translate(${stand.x} ${stand.y}) scale(${px})`} fill="var(--color-deep-mint)" stroke="#fff" strokeWidth="2">
              {[-1, 1].map(side => <path key={side} transform={`translate(${7 * side} ${3 * side}) scale(${side} 1) rotate(12)`}
                d="M-5 1 C-5 -3 -9 -13 0 -13 C6 -13 7 -6 5 1 Z M-4 4 H4 V8 A4 4 0 0 1 -4 8 Z" />)}
            </g>
          )}
          {cells.map((c) => {
            const [fill, text] = heat(c.count, most)
            return (
              <g key={`${c.x} ${c.y}`} data-count={c.count}>
                <rect x={c.x - c.w / 2} y={c.y - c.h / 2} width={c.w} height={c.h} rx={5 * px} fill={fill} stroke="#fff" strokeWidth={2 * px} />
                <text x={c.x} y={c.y + 5 * px} textAnchor="middle" fontSize={15 * px} fill={text}>{c.count.toLocaleString('en-US')}{c.more && '+'}</text>
              </g>
            )
          })}
          {ring && at && word && (
            <g data-ring={ring.count}>
              <circle cx={at.x} cy={at.y} r={r} fill={dark} stroke="#fff" strokeWidth={9 * px} />
              <circle cx={at.x} cy={at.y} r={r} fill={dark} stroke={INK} strokeWidth={5 * px} />
              <text x={at.x} y={at.y + 5.5 * px} textAnchor="middle" fontSize={(ring.count > 999 ? 14 : 17) * px} fill={light}>{ring.count.toLocaleString('en-US')}</text>
              <Word x={word.x} room={world.size.w} pill={{ y: word.y, w: word.w, h: word.h, fill: INK }} y={word.y + 5 * px} fontSize={15 * px} fill="#fff">{ring.word}</Word>
            </g>
          )}
          {dots.map((l, i) => l.team && (
            <line key={i} x1={letters[i]!.x} y1={letters[i]!.y} x2={l.x} y2={l.y} stroke={INK} strokeWidth={2 * px} />
          ))}
          {dots.map((l, i) => (
            <g key={i} data-marker={l.letter}>
              {l.team === 'them'
                ? <rect x={l.x - 14 * px} y={l.y - 14 * px} width={28 * px} height={28 * px} fill="var(--color-deep-coral)" stroke="#fff" strokeWidth={2 * px} />
                : <circle cx={l.x} cy={l.y} r={14 * px} fill={l.team ? 'var(--color-deep-sky)' : INK} stroke="#fff" strokeWidth={2 * px} />}
              <text x={l.x} y={l.y + 5.5 * px} textAnchor="middle" fontSize={16 * px} fill="#fff">{l.letter}</text>
            </g>
          ))}
        </g>
        {estimates.map(({ x, y, count }, i) => (
          <text key={i} x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={15 * px}
            fill={PLUM} stroke="white" strokeWidth={3 * px} paintOrder="stroke">{count}</text>
        ))}
      </MapView>
      {scale > 0 && doors.map((d) => (
        <button key={d.id} type="button" className="hb-door" style={{ left: spare.x + d.at.x * scale, top: spare.y + d.at.y * scale }} onClick={d.go}>{d.say}</button>
      ))}
    </div>
  )
}

/** Put the word on the other side of a dashed line when there is room. */
function pill(text: string, at: Point, r: number, world: World, px: number, next?: Point): Box2 {
  const w = (text.length * 8.6 + 24) * px
  const h = 26 * px
  const gap = r + 6 * px
  const above = at.y >= gap + h
  const below = at.y + gap + h <= world.size.h
  const up = !below || (next && next.y > at.y && above)
  if (next && (up ? next.y < at.y : next.y > at.y)) {
    const x = at.x + (at.x < world.size.w / 2 ? 1 : -1) * (gap + w / 2)
    if (x >= w / 2 && x <= world.size.w - w / 2) return { x, y: at.y, w, h }
  }
  return { x: Math.min(Math.max(at.x, w / 2), world.size.w - w / 2), y: at.y + (up ? -1 : 1) * (gap + h / 2), w, h }
}
