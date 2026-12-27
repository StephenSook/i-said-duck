import type { Cell, Point, PublicScene, Seat } from '@duck/contracts'
import { pathLength, pointAlong } from '@duck/reader'
import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type SVGProps } from 'react'
import { asDrawn, cutBack, endOf, upTo, type Drawn } from './curve.ts'
import { bestPlace, gather, overlap, type Box } from './place.ts'
import type { World } from './route.ts'

const INK = '#0a1a33'
const TEAM = '#0067b8'
const OPEN = '#c2321a'
const PAPER = '#f4f1e6'
const SUN = '#ffc93c'
export const WALL = '#d8cfae'

export const line = (path: Point[]) => path.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('')
const middle = (points: Point[]) => ({
  x: points.reduce((s, p) => s + p.x, 0) / points.length,
  y: points.reduce((s, p) => s + p.y, 0) / points.length,
})

/** How big one map unit is on the glass, in px, the size of the map, and who stands on it. */
const Glass = createContext<{ px: number; w: number; h: number; players: Point[] }>({ px: 10, w: 76, h: 52, players: [] })
const LEAST_PX = 14
const NO_ONE: Point[] = []
/** What the ring says before anybody has answered. */
export const SET_UP = 'They set up here'
/** Letters keep their map size on a big map, and never go under 14 px on a small one. */
const useLetters = (units: number) => {
  const glass = useContext(Glass)
  const size = Math.max(units, LEAST_PX / glass.px)
  return { ...glass, size, wide: (text: string) => text.length * size * 0.56 + size * 1.1 }
}
const keepIn = (x: number, half: number, size: number) => Math.max(half + 0.3, Math.min(size - half - 0.3, x))
const dotBox = (p: Point, size: number): Box => ({ x: p.x, y: p.y, w: size * 2.4, h: size * 2.4 })

/** A line as small steps, so a label can keep off it. Less weight than a dot or an arrowhead: those must never be covered. */
export const stepsOf = (path: Point[]): Point[] => { const n = Math.ceil(pathLength(path)); return n ? Array.from({ length: n + 1 }, (_, i) => pointAlong(path, i / n)) : [] }
const stepBox = (p: Point): Box => ({ ...p, w: 1.2, h: 1.2 })

/** Under the ring first. Then wherever it covers no player and no arrowhead, and as little as possible of any line. */
function wordBox(points: Point[], word: string, avoid: Point[], lines: Point[], { size, w, h, wide }: ReturnType<typeof useLetters>): Box {
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)]
  const [left, right, top, low] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const box = { w: wide(word), h: size * 1.6 }
  const [x, y] = [(left + right) / 2, (top + low) / 2]
  const [under, over, aside] = [low + 1 + box.h / 2, top - 1 - box.h / 2, box.w / 2 - 2]
  const at = (bx: number, by: number) => ({ x: bx, y: by, ...box })
  return bestPlace([
    at(x, under), at(x, over), at(x + aside, under), at(x - aside, under), at(x + aside, over), at(x - aside, over),
    at(right + 1 + box.w / 2, y), at(left - 1 - box.w / 2, y),
    ...[1, 2, 3].flatMap((row) => [0, aside, -aside].flatMap((dx) => [at(x + dx, under + box.h * row), at(x + dx, over - box.h * row)])),
  ], [{ x, y, w: right - left, h: low - top }, ...avoid.map((p) => dotBox(p, size)), ...lines.map(stepBox)], { w, h })
}

/** The head of an arrow, in map units: how long, and half as wide. Its tip is the point 0 0. */
const HEAD = { mine: { long: 3.3, half: 1.9 }, other: { long: 2.6, half: 1.5 } }

/** Where the head is and the way it points, in radians. An arrow that has hardly begun points the way it will go. */
function headOf(whole: Point[], soFar: Point[], { long }: { long: number }) {
  const { from, tip, line } = endOf(soFar, long)
  const [before, ahead] = Math.hypot(tip.x - from.x, tip.y - from.y) > 0.01 ? [from, tip] : [tip, whole.find((p) => Math.hypot(p.x - tip.x, p.y - tip.y) > 0.01) ?? tip]
  return { tip, line, turn: Math.atan2(ahead.y - before.y, ahead.x - before.x) }
}

/** What a name on a dot needs, so it can keep clear of the head of its own arrow. `line` is the whole line as it is drawn. */
export type Goes = { line: Point[]; mine: boolean }
/**
 * Where the name of a player goes. On their own spot, unless that would hide the head of their own short arrow.
 * Then it steps back just far enough, so everybody can see that a small move was a move. The arrow itself never shifts.
 */
function nameSpot(at: Point, box: { w: number; h: number }, goes: Goes | undefined, others: Point[], { size, w, h }: { size: number; w: number; h: number }): Point {
  if (!goes || goes.line.length < 2) return at
  const head = goes.mine ? HEAD.mine : HEAD.other
  const { tip, turn } = headOf(goes.line, goes.line, head)
  const part = (back: number, side: number) => ({ x: tip.x - Math.cos(turn) * back - Math.sin(turn) * side, y: tip.y - Math.sin(turn) * back + Math.cos(turn) * side })
  const parts = [part(0, 0), part(head.long, 0), part(head.long, head.half), part(head.long, -head.half), part(head.long / 2, head.half / 2), part(head.long / 2, -head.half / 2)]
  const hides = (p: Point) => parts.some((q) => Math.abs(q.x - p.x) < box.w / 2 + 0.4 && Math.abs(q.y - p.y) < box.h / 2 + 0.4)
  if (!hides(at)) return at
  const ways = [4, 3, 5, 2, 6, 1, 7, 0].map((k) => {
    const to = turn + (k * Math.PI) / 4
    let p = at
    for (let far = 0.25; far < 20 && hides(p); far += 0.25) p = { x: at.x + Math.cos(to) * far, y: at.y + Math.sin(to) * far }
    return p
  })
  const free = (p: Point) => p.x > box.w / 2 && p.y > box.h / 2 && p.x < w - box.w / 2 && p.y < h - box.h / 2
    && others.every((o) => (o.x === at.x && o.y === at.y) || overlap({ ...p, ...box }, dotBox(o, size)) === 0)
  return ways.find(free) ?? ways[0]!
}
const dotSize = (name: string, size: number, lit = false) => {
  const h = size * 1.7
  return { w: (name.length > 1 ? size * 0.6 * name.length + size * 0.9 : h) + (lit ? 1.8 : 0), h: h + (lit ? 1.8 : 0) }
}
export type Start = { at: Point; name: string; lit?: boolean; goes?: Goes | undefined }
/** Where each name goes. One answer for the names themselves and for the labels that keep clear of them. */
export function useNameSpots(starts: Start[]): Point[] {
  const letters = useLetters(2.1)
  const others = starts.map((s) => s.at)
  return starts.map(({ at, name, lit, goes }) => nameSpot(at, dotSize(name, letters.size, lit), goes, others, letters))
}

/**
 * One arrow. The tip is exactly where the player stops, and the line ends under the head, so nothing shows past that point.
 * A paper gap keeps it readable where lines cross. `drawn` is 0 to 1. Somebody who stays put gets a ring, not an arrow.
 * `curve` is a smooth drawing of the same path. Without it the line is the path itself, point by point.
 */
export function Arrow({ path, curve, seat, mine = false, drawn = 1, label = true, hold = false, guess = false }: {
  path: Point[]; curve?: Drawn; seat: Seat; mine?: boolean; drawn?: number; label?: boolean; hold?: boolean | undefined; guess?: boolean
}) {
  const { px, w, h } = useContext(Glass)
  if (!path.length || drawn <= 0) return null
  const wide = mine ? 1.7 : 0.85
  const colour = mine ? INK : TEAM
  if (hold) {
    const { x, y } = path[0]!
    const edge = Math.min(x, y, w - x, h - y) - 0.8
    const [least, most] = mine ? [Math.max(3.4, 22 / px), Math.max(4.6, 26 / px)] : [Math.max(2.8, 15 / px), Math.max(3.4, 17 / px)]
    const round = { cx: x, cy: y, r: Math.max(least, Math.min(most, edge)), fill: 'none', opacity: drawn }
    return <g data-arrow={guess ? undefined : seat} data-hold=""><circle {...round} stroke={PAPER} strokeWidth={1.6} /><circle {...round} stroke={colour} strokeWidth={mine ? 1.1 : 0.85} /></g>
  }
  if (path.length < 2) return null
  const way = curve ?? asDrawn(path)
  const head = mine ? HEAD.mine : HEAD.other
  const { tip, turn, line: under } = headOf(way.points, upTo(way, drawn), head)
  const angle = (turn * 180) / Math.PI
  const shape = { d: line(under), fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const
  return (
    <g data-arrow={guess ? undefined : seat} data-guess={guess ? seat : undefined}>
      <path {...shape} stroke={PAPER} strokeWidth={wide + 0.7} />
      <path {...shape} strokeDasharray={guess ? '1.6 1.8' : undefined} stroke={colour} strokeWidth={wide} />
      <path data-head="" d={`M${-head.long} ${-head.half}L0 0L${-head.long} ${head.half}z`} fill={colour} stroke={PAPER} strokeWidth={0.7} strokeLinejoin="round" paintOrder="stroke" transform={`translate(${tip.x} ${tip.y}) rotate(${angle})`} />
      {label && <Named starts={[{ at: path[0]!, name: mine ? 'You' : String(seat), goes: { line: way.points, mine } }]} mine={mine} />}
    </g>
  )
}

export type End = { seat: Seat; path: Point[]; second: number; mine: boolean }
/** When each arrow gets to its own head. Arrows that end at one place share one label. On a phone the time strip holds the seconds instead. */
export function Seconds({ ends, spot, word, dots, lines }: { ends: End[]; spot: Point[]; word: string; dots: Point[]; lines: Point[] }) {
  const letters = useLetters(2)
  const { size, w, h, px } = letters
  if (px < 6) return null
  const head = (e: End) => e.path.at(-1)!
  const heads = ends.map(head)
  const [xs, ys] = [spot.map((p) => p.x), spot.map((p) => p.y)]
  const ring = { ...middle(spot), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
  const taken = [ring, ...dots.map((p) => dotBox(p, size)), ...heads.map((p) => ({ x: p.x, y: p.y, w: 3, h: 3 })), ...ends.map((e) => ({ ...cutBack(e.path, HEAD.other.long / 2).at(-1)!, w: 3, h: 3 })), wordBox(spot, word, [...dots, ...heads], lines, letters), ...lines.map(stepBox)]
  const groups: End[][] = []
  for (const e of ends.toSorted((a, b) => a.second - b.second)) {
    const near = groups.find((g) => Math.hypot(head(g[0]!).x - head(e).x, head(g[0]!).y - head(e).y) < 4)
    if (near) near.push(e)
    else groups.push([e])
  }
  return groups.map((group) => {
    const at = head(group[0]!)
    const from = pointAlong(group[0]!.path, 0.96)
    const towards = Math.atan2(at.y - from.y, at.x - from.x)
    const rows = group.map((e) => ({ seat: e.seat, mine: e.mine, text: `${group.length > 1 ? `${e.mine ? 'You' : e.seat} at ` : ''}${Math.round(e.second)} s` }))
    const [wide, tall] = [Math.max(...rows.map((r) => r.text.length)) * size * 0.52 + size * 0.7, rows.length * size * 1.15 + size * 0.3]
    const box = bestPlace([0, 1, -1, 2, -2, 3, -3, 4].flatMap((k) => [1, 1.5, 2].map((far) => {
      const turn = towards + (k * Math.PI) / 4
      return { x: at.x + Math.cos(turn) * (2 + wide / 2) * far, y: at.y + Math.sin(turn) * (1.6 + tall / 2) * far, w: wide, h: tall }
    })), taken, { w, h })
    taken.push(box)
    return (
      <g key={group[0]!.seat} data-seconds={group.length}>
        <rect x={box.x - wide / 2} y={box.y - tall / 2} width={wide} height={tall} rx={Math.min(tall / 2, size * 0.7)} fill="#fff" />
        {rows.map((r, i) => <text key={r.seat} x={box.x} y={box.y - tall / 2 + size * (1 + i * 1.15)} textAnchor="middle" fontSize={size} fill={r.mine ? INK : TEAM}>{r.text}</text>)}
      </g>
    )
  })
}

const Named = ({ starts, mine }: { starts: Start[]; mine: boolean }) => useNameSpots(starts).map((at, i) => <Dot key={i} at={at} name={starts[i]!.name} mine={mine} />)

/** Everybody on the map before the round. `mover` is the seat whose arrow is being drawn, and `under` is that arrow. */
function People({ scene, me, mover, under }: { scene: PublicScene; me: Seat | undefined; mover: Seat | undefined; under: Point[] }) {
  const spots = useNameSpots(scene.players.map((p) => ({ at: p, name: p.ours ? (p.seat === me ? 'You' : String(p.seat)) : 'E', goes: p.ours && p.seat === mover ? { line: under, mine: true } : undefined })))
  return scene.players.map((p, i) => (p.ours ? <Dot key={i} at={spots[i]!} name={p.seat === me ? 'You' : String(p.seat)} mine={p.seat === me} /> : <Enemy key={i} at={p} />))
}

/** `lit` puts a sun ring round it: this player reached the spot in time. */
export function Dot({ at, name, mine = false, lit = false }: { at: Point; name: string; mine?: boolean; lit?: boolean }) {
  const { size } = useLetters(2.1)
  const { w: wide, h: tall } = dotSize(name, size)
  const box = (more: number) => ({ x: at.x - wide / 2 - more, y: at.y - tall / 2 - more, width: wide + more * 2, height: tall + more * 2, rx: tall / 2 + more })
  return (
    <g data-dot={name}>
      {lit && <rect {...box(0.9)} fill={SUN} stroke={INK} strokeWidth={0.4} />}
      <rect {...box(0)} fill={mine ? INK : TEAM} stroke="#fff" strokeWidth={0.4} />
      <text x={at.x} y={at.y + size * 0.36} textAnchor="middle" fontSize={size} fill="#fff">{name}</text>
    </g>
  )
}

/**
 * The ring and its word. `bare` leaves what is inside the ring clear. `part` draws one of the two, so arrows can go between them.
 * `room` is the longest word this spot will show, so the word does not jump when it changes.
 */
export function Spot({ points, word, open = false, bare = false, part, avoid, lines = [], room = word }: {
  points: Point[]; word: string; open?: boolean; bare?: boolean; part?: 'ring' | 'word'; avoid?: Point[]; lines?: Point[]; room?: string
}) {
  const letters = useLetters(2.1)
  const { size, wide: widthOf } = letters
  const box = wordBox(points, room.length > word.length ? room : word, avoid ?? letters.players, lines, letters)
  const wide = widthOf(word)
  return (
    <g {...(part === 'ring' ? { 'data-ring': '' } : { 'data-spot': open ? 'open' : 'shut' })}>
      {part !== 'word' && <path d={line(points) + 'Z'} fill={open ? 'url(#stripes)' : '#fff'} fillOpacity={open ? 1 : bare ? 0 : 0.7} stroke={INK} strokeWidth={0.6} />}
      {part !== 'ring' && (
        <>
          <rect x={box.x - wide / 2} y={box.y - box.h / 2} width={wide} height={box.h} rx={box.h / 2} fill={open ? OPEN : INK} />
          <text x={box.x} y={box.y + size * 0.36} textAnchor="middle" fontSize={size} fill="#fff">{word}</text>
        </>
      )}
    </g>
  )
}

/** Place names, without the ones that would sit on a player, on the spot, on another name or under your arrow. */
function Names({ world, scene, clear, under }: { world: World; scene: PublicScene | undefined; clear: Point[] | undefined; under: Point[] }) {
  const { size, w } = useLetters(1.8)
  const letters = useLetters(2.1)
  const players = scene?.players ?? []
  const taken: Box[] = players.map((p) => ({ x: p.x, y: p.y, w: size * 3.2, h: size * 2 }))
  if (clear) taken.push({ ...middle(clear), w: 9, h: 9 }, wordBox(clear, SET_UP, players, [], letters))
  const steps = under.length > 1 ? Math.ceil(pathLength(under)) : 0
  const arrow: Box[] = steps ? Array.from({ length: steps + 1 }, (_, i) => ({ ...pointAlong(under, i / steps), w: 2.4, h: 2.4 })) : []
  return world.places.map((p) => {
    const wide = p.name.length * size * 0.54
    const box = { x: keepIn(p.at.x, wide / 2, w), y: p.at.y, w: wide, h: size * 1.2 }
    if (taken.some((t) => overlap(t, box) > 0)) return null
    taken.push(box)
    if (arrow.some((t) => overlap(t, box) > 0)) return null
    return <text key={p.name} x={box.x} y={p.at.y + size / 3} textAnchor="middle" fontSize={size} fill="#4f4c39">{p.name}</text>
  })
}

function Enemy({ at }: { at: Point }) {
  const { size } = useLetters(1.9)
  const r = size * 1.1
  return (
    <g>
      <path d={`M${at.x} ${at.y - r}L${at.x + r} ${at.y}L${at.x} ${at.y + r}L${at.x - r} ${at.y}z`} fill={OPEN} stroke="#fff" strokeWidth={0.4} />
      <text x={at.x} y={at.y + size * 0.36} textAnchor="middle" fontSize={size} fill="#fff">E</text>
    </g>
  )
}

/** Where the player stood, as paper diamonds with their number of rounds. Close ones are one diamond, so every number can be read. */
export function Stood({ cells }: { cells: Cell[] }) {
  const { size } = useLetters(2)
  const r = size * 1.35
  return gather(cells, r + 0.3).map(({ x, y, count }) => (
    <g key={`${x} ${y}`} data-stood={count}>
      <path d={`M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}z`} fill="#fff" stroke={INK} strokeWidth={0.5} />
      <text x={x} y={y + size * 0.36} textAnchor="middle" fontSize={size} fill={INK}>{count}</text>
    </g>
  ))
}

export function MapView({ world, scene, label, children, me, mover = me, showNames = true, clear, under = NO_ONE, svgRef, className = '', ...rest }: {
  world: World; scene?: PublicScene; label: string; children?: ReactNode; me?: Seat; mover?: Seat | undefined; showNames?: boolean; clear?: Point[]; under?: Point[]; svgRef?: Ref<SVGSVGElement>
} & Omit<SVGProps<SVGSVGElement>, 'ref'>) {
  const { w, h } = world.size
  const own = useRef<SVGSVGElement>(null)
  const [px, setPx] = useState(10)
  useLayoutEffect(() => {
    const el = own.current!
    const measure = () => { const { width, height } = el.getBoundingClientRect(); if (width) setPx(Math.min(width / w, height / h)) }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [w, h])
  const both = useCallback((el: SVGSVGElement | null) => {
    own.current = el
    if (typeof svgRef === 'function') svgRef(el)
    else if (svgRef) svgRef.current = el
  }, [svgRef])
  return (
    <svg ref={both} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className={`map ${className}`} {...rest}>
      <defs>
        <pattern id="stripes" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="2" height="2" fill="#fff" /><rect width="1.1" height="2" fill={OPEN} />
        </pattern>
      </defs>
      <Glass value={{ px, w, h, players: scene?.players ?? NO_ONE }}>
        {world.walls.map((wall, i) => <path key={i} d={line(wall) + 'Z'} fill={WALL} stroke={WALL} strokeWidth={0.8} strokeLinejoin="round" />)}
        {showNames && <Names world={world} scene={scene} clear={clear} under={under} />}
        {children}
        {scene && <People scene={scene} me={me} mover={mover} under={under} />}
      </Glass>
    </svg>
  )
}
