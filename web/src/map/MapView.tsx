import type { Answer, Point, PublicScene, Seat } from '@duck/contracts'
import { pointAlong } from '@duck/reader'
import type { ReactNode, Ref, SVGProps } from 'react'
import type { World } from './route.ts'

const INK = '#0a1a33'
const TEAM = '#0067b8'
const OPEN = '#c2321a'

export const line = (path: Point[]) => path.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('')
const middle = (points: Point[]) => ({
  x: points.reduce((s, p) => s + p.x, 0) / points.length,
  y: points.reduce((s, p) => s + p.y, 0) / points.length,
})

/** One arrow. A paper gap keeps it readable where lines cross. `drawn` is 0 to 1. */
export function Arrow({ path, seat, mine = false, drawn = 1, label = true, second }: {
  path: Point[]; seat: Seat; mine?: boolean; drawn?: number; label?: boolean; second?: number
}) {
  if (path.length < 2 || drawn <= 0) return null
  const wide = mine ? 1.5 : 0.85
  const colour = mine ? INK : TEAM
  const end = pointAlong(path, drawn)
  const before = pointAlong(path, Math.max(0, drawn - 0.04))
  const angle = (Math.atan2(end.y - before.y, end.x - before.x) * 180) / Math.PI
  const shape = { d: line(path), fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round', pathLength: 1, strokeDasharray: `${drawn} 2` } as const
  return (
    <g data-arrow={seat}>
      <path {...shape} stroke="#f4f1e6" strokeWidth={wide + 0.9} />
      <path {...shape} stroke={colour} strokeWidth={wide} />
      <path d={mine ? 'M-1.6 -1.9L1.7 0L-1.6 1.9z' : 'M-1.2 -1.5L1.4 0L-1.2 1.5z'} fill={colour} stroke="#f4f1e6" strokeWidth={0.35} transform={`translate(${end.x} ${end.y}) rotate(${angle})`} />
      {second !== undefined && drawn >= 1 && (
        <Second at={end} towards={angle} text={`${second.toFixed(0)} s`} colour={colour} />
      )}
      {label && <Dot at={path[0]!} name={mine ? 'You' : String(seat)} mine={mine} />}
    </g>
  )
}

/** The arrival second sits just past the arrowhead, so it never covers its own arrow. */
function Second({ at, towards, text, colour }: { at: Point; towards: number; text: string; colour: string }) {
  const turn = (towards * Math.PI) / 180
  const wide = text.length * 1.05 + 1
  const x = Math.max(wide / 2, Math.min(76 - wide / 2, at.x + Math.cos(turn) * (2 + wide / 2)))
  const y = Math.max(1.6, Math.min(50.400, at.y + Math.sin(turn) * 3.4))
  return (
    <g>
      <rect x={x - wide / 2} y={y - 1.4} width={wide} height={2.8} rx={1.4} fill="#fff" />
      <text x={x} y={y + 0.7} textAnchor="middle" fontSize={2} fill={colour}>{text}</text>
    </g>
  )
}

export function Dot({ at, name, mine = false }: { at: Point; name: string; mine?: boolean }) {
  const wide = name.length > 1
  return (
    <g>
      <rect x={at.x - (wide ? 2.7 : 1.8)} y={at.y - 1.8} width={wide ? 5.4 : 3.6} height={3.6} rx={1.8} fill={mine ? INK : TEAM} stroke="#fff" strokeWidth={0.4} />
      <text x={at.x} y={at.y + 0.75} textAnchor="middle" fontSize={2.1} fill="#fff">{name}</text>
    </g>
  )
}

/** The word sits under the ring, because players stand and arrive above it. `bare` leaves what is inside the ring clear. */
export function Spot({ points, word, open = false, bare = false }: { points: Point[]; word: string; open?: boolean; bare?: boolean }) {
  const { x } = middle(points)
  const under = Math.max(...points.map((p) => p.y)) + 1
  const wide = word.length * 1.15 + 2.4
  return (
    <g data-spot={open ? 'open' : 'shut'}>
      <path d={line(points) + 'Z'} fill={open ? 'url(#stripes)' : '#fff'} fillOpacity={open ? 1 : bare ? 0 : 0.7} stroke={INK} strokeWidth={0.6} />
      <rect x={x - wide / 2} y={under} width={wide} height={3.4} rx={1.7} fill={open ? OPEN : INK} />
      <text x={x} y={under + 2.45} textAnchor="middle" fontSize={2.1} fill="#fff">{word}</text>
    </g>
  )
}

/** True when a place name would sit behind the ring or the word under it. */
const nearSpot = (at: Point, spot: Point[]) => {
  const c = middle(spot)
  return Math.abs(at.x - c.x) < 16 && at.y > c.y - 4 && at.y < c.y + 10
}

export function MapView({ world, scene, label, children, me, showNames = true, clear, svgRef, className = '', ...rest }: {
  world: World; scene?: PublicScene; label: string; children?: ReactNode; me?: Seat; showNames?: boolean; clear?: Point[]; svgRef?: Ref<SVGSVGElement>
} & Omit<SVGProps<SVGSVGElement>, 'ref'>) {
  return (
    <svg ref={svgRef} viewBox={`0 0 ${world.size.w} ${world.size.h}`} role="img" aria-label={label} className={`map ${className}`} {...rest}>
      <defs>
        <pattern id="stripes" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="2" height="2" fill="#fff" /><rect width="1.1" height="2" fill={OPEN} />
        </pattern>
      </defs>
      {world.walls.map((w, i) => <path key={i} d={line(w) + 'Z'} fill="#d9d3bd" />)}
      {showNames && world.places.filter((p) => !clear || !nearSpot(p.at, clear)).map((p) => (
        <text key={p.name} x={p.at.x} y={p.at.y + 0.6} textAnchor="middle" fontSize={1.8} fill="#6a6751">{p.name}</text>
      ))}
      {children}
      {scene?.players.map((p, i) => p.ours
        ? <Dot key={i} at={p} name={p.seat === me ? 'You' : String(p.seat)} mine={p.seat === me} />
        : (
          <g key={i}>
            <path d={`M${p.x} ${p.y - 2.1}L${p.x + 2.1} ${p.y}L${p.x} ${p.y + 2.1}L${p.x - 2.1} ${p.y}z`} fill={OPEN} stroke="#fff" strokeWidth={0.4} />
            <text x={p.x} y={p.y + 0.7} textAnchor="middle" fontSize={1.9} fill="#fff">E</text>
          </g>
        ))}
    </svg>
  )
}

export const endSecond = (a: Answer, length: number, speed: number) => a.leaveAt + length / speed
