import type { Cell, Point, PublicScene, Seat } from '@duck/contracts'
import { pathLength, pointAlong } from '@duck/reader'
import { createContext, useCallback, useContext, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref, type SVGProps } from 'react'
import { asDrawn, cutBack, endOf, pointOn, upTo, type Drawn } from './curve.ts'
import { bestPlace, gather, overlap, seatLabels, type Box } from './place.ts'
import { touchesWall, type World } from './route.ts'
import { Word } from './Word.tsx'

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
const Glass = createContext<{ px: number; w: number; h: number; players: Point[]; labels: Map<number, Box>; walls: Point[][] }>({ px: 10, w: 76, h: 52, players: [], labels: new Map(), walls: [] })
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
function wordBox(points: Point[], word: string, avoid: Point[], lines: Point[], { size, w, h, wide, px }: ReturnType<typeof useLetters>, near = false): Box {
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)]
  const [left, right, top, low] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const box = { w: wide(word), h: size * 1.6 }
  const [x, y] = [(left + right) / 2, (top + low) / 2]
  const narrow = near && px < 6
  const [under, over, aside] = [low + 1 + box.h / 2, top - 1 - box.h / 2, narrow ? size * 1.5 : box.w / 2 - 2]
  const at = (bx: number, by: number) => ({ x: bx, y: by, ...box })
  const rows = (...by: number[]) => by.flatMap((row) => [0, aside, -aside].flatMap((dx) => [at(x + dx, under + box.h * row), at(x + dx, over - box.h * row)]))
  // Ends of arrows are bare points. Seats and their moved labels say more, and a number must stay readable.
  const numbers = avoid.filter((p) => 'seat' in p || 'w' in p).map((p) => dotBox(p, size * 0.7))
  const best = (options: Box[]) => bestPlace(options, [
    { x, y, w: right - left, h: low - top }, ...avoid.map((p) => dotBox(p, size)), ...lines.map(stepBox), ...Array(9).fill(numbers).flat(),
  ], { w, h })
  // On a phone a long pill stays at the ring, even across a line, unless every place there covers a number.
  const close = best(rows(0))
  return narrow && !numbers.some((n) => overlap(close, n)) ? close
    : best([...rows(0), at(right + 1 + box.w / 2, y), at(left - 1 - box.w / 2, y), ...rows(1, 2, 3)])
}

/** The head of an arrow, in map units: how long, and half as wide. Its tip is the point 0 0. */
const HEAD = { mine: { long: 3.3, half: 1.9 }, other: { long: 2.6, half: 1.5 } }

/** The way the head points, in radians, and where its line may end. Asked of the path itself, so the pad and the reveal always agree. An arrow that has hardly begun points the way it will go. */
function headOf(path: Point[], drawn: number, long: number) {
  const { from, tip, straight, run } = endOf(upTo(asDrawn(path), drawn), long)
  const [before, ahead] = Math.hypot(tip.x - from.x, tip.y - from.y) > 0.01 ? [from, tip] : [tip, path.find((p) => Math.hypot(p.x - tip.x, p.y - tip.y) > 0.01) ?? tip]
  return { turn: Math.atan2(ahead.y - before.y, ahead.x - before.x), straight: straight * drawn, run }
}
/** One arrow in map units: the line under the head, and the head. The page and the saved picture both draw this. */
export function arrowShape(path: Point[], way: Drawn = asDrawn(path), drawn = 1, head: { long: number; half: number } = HEAD.other, walls: Point[][] = []) {
  const { turn, straight, run } = headOf(path, drawn, head.long)
  const tip = pointOn(way, drawn)
  // Never longer than the way gone so far, so its back corners do not stick out behind the start.
  const long = Math.min(head.long, Math.hypot(tip.x - path[0]!.x, tip.y - path[0]!.y) + 0.8)
  const before = upTo(way, straight)
  // Trimming the last finger wobble can cut a corner even on a checked curve.
  const line = touchesWall(before.at(-1)!, tip, walls) ? upTo(way, drawn) : [...before, tip]
  return { tip, turn, long, half: (head.half * long) / head.long, under: run ? cutBack(line, run * 0.7) : way.points.slice(0, 1) }
}
const dotSize = (name: string, size: number) => ({ w: name.length > 1 ? size * 0.6 * name.length + size * 0.9 : size * 1.7, h: size * 1.7 })
/**
 * True when the name on the start would lie over the head of this path. Then the start is a plain dot with the number of the seat, and the head is painted on top of it.
 * The dot stays on the start and the tip on the true end.
 */
export function isShort(path: Point[] | undefined, name: string, mine: boolean, size: number): boolean {
  if (!path || path.length < 2) return false
  const { long, half } = mine ? HEAD.mine : HEAD.other
  const [start, tip, { turn }, box] = [path[0]!, path.at(-1)!, headOf(path, 1, long), dotSize(name, size)]
  return [[0, 0], [long, 0], [long, half], [long, -half], [long / 2, half / 2], [long / 2, -half / 2]].some(([back, side]) =>
    Math.abs(tip.x - Math.cos(turn) * back! - Math.sin(turn) * side! - start.x) < box.w / 2 + 0.4 && Math.abs(tip.y - Math.sin(turn) * back! + Math.cos(turn) * side! - start.y) < box.h / 2 + 0.4)
}
const Head = ({ tip, turn, long, half, colour, ...rest }: { tip: Point; turn: number; long: number; half: number; colour: string; 'data-head'?: ''; 'data-over'?: '' }) => (
  <path {...rest} d={`M${-long} ${-half}L0 0L${-long} ${half}z`} fill={colour} stroke={PAPER} strokeWidth={0.7} strokeLinejoin="round" paintOrder="stroke" transform={`translate(${tip.x} ${tip.y}) rotate(${(turn * 180) / Math.PI})`} />
)

/** The parts of a short arrow's start, for the page and the saved picture. The tick is drawn from the tip, turned the way the arrow goes. */
export function shortShape(at: Point, path: Point[], size: number, head: { long: number; half: number } = HEAD.other) {
  const [tip, { turn }] = [path.at(-1)!, headOf(path, 1, head.long)]
  const away = Math.hypot(tip.x - at.x, tip.y - at.y)
  const ahead = (tip.x - at.x) * Math.cos(turn) + (tip.y - at.y) * Math.sin(turn)
  const inside = away < size
  // The number goes to the side of the dot that the tick leaves free. After a turn back that is the side in front of the tick.
  const mark = ahead - size * 0.22
  const back = inside ? Math.max(-size * 0.35, Math.min(size * 0.35, mark < 0 ? -mark - size * 0.55 : size * 0.55 - mark)) : 0
  const long = Math.min(head.long, away - size * 0.38 - 0.4)
  const [arm, side, thick] = [size * 0.28, size * 0.5, size * 0.17]
  return {
    tip, turn, inside, long, half: (head.half * long) / head.long,
    number: { x: at.x - Math.cos(turn) * back, y: at.y - Math.sin(turn) * back + size * 0.36 },
    tick: [{ x: -arm, y: -side }, { x: 0, y: 0 }, { x: -arm, y: side }, { x: -arm - thick, y: side }, { x: -thick, y: 0 }, { x: -arm - thick, y: -side }],
  }
}

/**
 * The start of a short arrow, with its head on top. When the end lies outside the dot, the head is as long as it can be without touching the number.
 * When the end lies on the dot itself, a white tick marks it, and inside the dot the number makes room for the tick.
 */
function ShortStart({ at, path, seat, mine, lit, size }: { at: Point; path: Point[]; seat: string; mine: boolean; lit: boolean; size: number }) {
  const colour = mine ? INK : TEAM
  const { tip, turn, inside, number, tick, long, half } = shortShape(at, path, size, mine ? HEAD.mine : HEAD.other)
  return (
    <>
      {lit && <circle cx={at.x} cy={at.y} r={size * 0.85 + 0.9} fill={SUN} stroke={INK} strokeWidth={0.4} />}
      <circle cx={at.x} cy={at.y} r={size * 0.85} fill={colour} stroke="#fff" strokeWidth={0.4} />
      <text x={number.x} y={number.y} textAnchor="middle" fontSize={size} fill="#fff">{seat}</text>
      {inside
        ? <path data-over="" d={`${line(tick)}z`} fill="#fff" stroke={colour} strokeWidth={size * 0.12} paintOrder="stroke" transform={`translate(${tip.x} ${tip.y}) rotate(${(turn * 180) / Math.PI})`} />
        : <Head tip={tip} turn={turn} long={long} half={half} colour={colour} data-over="" />}
    </>
  )
}

/**
 * One arrow. The tip is exactly where the player stops, and the line ends under the head, so nothing shows past that point.
 * A paper gap keeps it readable where lines cross. `drawn` is 0 to 1. Somebody who stays put gets a ring, not an arrow.
 * `curve` is a smooth drawing of the same path. Without it the line is the path itself, point by point.
 */
// A separate drawing key lets the two labels share a start without sharing a seat.
export const VISITOR = -1
type Marker = Seat | typeof VISITOR
type ArrowProps = {
  path: Point[]; curve?: Drawn; seat: Marker; mine?: boolean; drawn?: number; label?: boolean; hold?: boolean | undefined; guess?: boolean
}

// Define each path once beside its head. Paint both strokes of every path underneath all the heads.
export function Arrows({ arrows }: { arrows: ArrowProps[] }) {
  const prefix = useId()
  const id = (a: ArrowProps) => prefix + (a.guess ? 'guess' : a.seat)
  return <>
    {arrows.map(a => {
      if (a.hold || a.path.length < 2 || a.drawn === 0) return null
      const shape = { href: '#' + id(a), fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const
      const width = a.mine ? 1.7 : 0.85
      return <g key={id(a)} data-line={a.guess ? undefined : a.seat}>
        {a.seat === VISITOR && <use {...shape} stroke={SUN} strokeWidth={width + 2} opacity={0.8} />}
        <use {...shape} stroke={PAPER} strokeWidth={width + 0.7} />
        <use {...shape} stroke={a.mine ? INK : TEAM} strokeWidth={width} strokeDasharray={a.guess ? '1.6 1.8' : undefined} />
      </g>
    })}
    {arrows.map(a => <Arrow key={id(a)} {...a} label={false} pathId={id(a)} />)}
  </>
}

export function Arrow({ path, curve, seat, mine = false, drawn = 1, label = true, hold = false, guess = false, pathId }: ArrowProps & { pathId?: string }) {
  const { px, w, h, walls } = useContext(Glass)
  if (!path.length || drawn <= 0) return null
  const wide = mine ? 1.7 : 0.85
  const colour = mine ? INK : TEAM
  if (hold) {
    const { x, y } = path[0]!
    const edge = Math.min(x, y, w - x, h - y) - 0.8
    const [least, most] = mine ? [Math.max(3.4, 22 / px), Math.max(4.6, 26 / px)] : [Math.max(2.8, 15 / px), Math.max(3.4, 17 / px)]
    const round = { cx: x, cy: y, r: Math.max(least, Math.min(most, edge)), fill: 'none', opacity: drawn }
    return <g data-arrow={guess ? undefined : seat} data-hold=""><circle {...round} stroke={seat === VISITOR ? SUN : PAPER} strokeWidth={seat === VISITOR ? 3 : 1.6} /><circle {...round} stroke={colour} strokeWidth={mine ? 1.1 : 0.85} /></g>
  }
  if (path.length < 2) return null
  const { tip, turn, long, half, under } = arrowShape(path, curve, drawn, mine ? HEAD.mine : HEAD.other, walls)
  const shape = { d: under.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(''), fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const
  return (
    <g data-arrow={guess ? undefined : seat} data-guess={guess ? seat : undefined}>
      {pathId ? <defs><path id={pathId} d={shape.d} /></defs> : <>
        <path {...shape} stroke={PAPER} strokeWidth={wide + 0.7} />
        <path {...shape} strokeDasharray={guess ? '1.6 1.8' : undefined} stroke={colour} strokeWidth={wide} />
      </>}
      <Head tip={tip} turn={turn} long={long} half={half} colour={colour} data-head="" />
      {label && <Dot at={path[0]!} name={mine && !guess ? 'You' : String(seat)} mine={mine} seat={seat} goes={path} />}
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
  dots = [...dots, ...letters.labels.values()]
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

/** `lit` puts a sun ring round it: this player reached the spot in time. `goes` is the path that begins here. With a short one only the number of the `seat` fits. */
/** `empty` is a seat that gave no answer: only its edge, so it can be read and still never looks like an answer. */
export function Dot({ at: start, name, mine = false, lit = false, empty = false, seat, goes }: { at: Point; name: string; mine?: boolean; lit?: boolean; empty?: boolean; seat?: Marker | undefined; goes?: Point[] | undefined }) {
  const colour = mine ? INK : TEAM
  const { size, labels } = useLetters(2.1)
  const at = (seat && labels.get(seat)) || start
  if (at === start && goes && isShort(goes, name, mine, size)) return <g data-dot={name} data-quiet=""><ShortStart at={at} path={goes} seat={String(seat ?? name)} mine={mine} lit={lit} size={size} /></g>
  const { w: wide, h: tall } = dotSize(name, size)
  const box = (more: number) => ({ x: at.x - wide / 2 - more, y: at.y - tall / 2 - more, width: wide + more * 2, height: tall + more * 2, rx: tall / 2 + more })
  return (
    <g data-dot={name}>
      {at !== start && <>
        <line x1={start.x} y1={start.y} x2={at.x} y2={at.y} stroke={colour} strokeWidth={size * 0.1} />
        <circle cx={start.x} cy={start.y} r={size * 0.16} fill={colour} />
      </>}
      {(lit || seat === VISITOR) && <rect {...box(0.9)} fill={SUN} stroke={INK} strokeWidth={0.4} />}
      <rect {...box(0)} fill={empty ? '#fff' : colour} stroke={empty ? colour : '#fff'} strokeWidth={empty ? 0.5 : 0.4} strokeDasharray={empty ? '1.1 0.8' : undefined} />
      <text x={at.x} y={at.y + size * 0.36} textAnchor="middle" fontSize={size} fill={empty ? colour : '#fff'}>{name}</text>
    </g>
  )
}

/**
 * The ring and its word. `bare` leaves what is inside the ring clear. `part` draws one of the two, so arrows can go between them.
 * `room` is the longest word this spot will show, so the word does not jump when it changes.
 */
export function Spot({ points, word, open = false, bare = false, part, avoid, lines = [], room = word, near = false }: {
  points: Point[]; word: string; open?: boolean; bare?: boolean; part?: 'ring' | 'word'; avoid?: Point[]; lines?: Point[]; room?: string; near?: boolean
}) {
  const letters = useLetters(2.1)
  const { size, wide: widthOf } = letters
  const box = wordBox(points, room.length > word.length ? room : word, [...(avoid ?? letters.players), ...letters.labels.values()], lines, letters, near)
  const wide = widthOf(word)
  return (
    <g {...(part === 'ring' ? { 'data-ring': '' } : { 'data-spot': open ? 'open' : 'shut' })}>
      {part !== 'word' && <path d={line(points) + 'Z'} fill={open ? 'url(#stripes)' : '#fff'} fillOpacity={open ? 1 : bare ? 0 : 0.7} stroke={INK} strokeWidth={0.6} />}
      {part !== 'ring' && (
        <Word x={box.x} room={letters.w} pill={{ y: box.y, w: wide, h: box.h, fill: open ? OPEN : INK }} y={box.y + size * 0.36} fontSize={size} fill="#fff">{word}</Word>
      )}
    </g>
  )
}

/** Place names, without the ones that would sit on a player, on the spot, on another name or under your arrow. */
function Names({ world, scene, clear, under }: { world: World; scene: PublicScene | undefined; clear: Point[] | undefined; under: Point[] }) {
  const { size, w } = useLetters(1.8)
  const letters = useLetters(2.1)
  const players = [...(scene?.players ?? []), ...letters.labels.values()]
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
    return <Word key={p.name} x={box.x} room={w} y={p.at.y + size / 3} fontSize={size} fill="#4f4c39">{p.name}</Word>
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

function enclosed({ walls, size: { w, h } }: World) {
  const covered = (axis: 'x' | 'y', edge: number, length: number) => {
    const along = axis === 'x' ? 'y' : 'x'
    const spans: [number, number][] = []
    for (const wall of walls) wall.forEach((a, i) => {
      const b = wall[(i + 1) % wall.length]!
      if (a[axis] === edge && b[axis] === edge) spans.push([Math.min(a[along], b[along]), Math.max(a[along], b[along])])
    })
    let end = 0, walled = 0
    for (const [a, b] of spans.sort((a, b) => a[0] - b[0])) {
      walled += Math.max(0, b - Math.max(a, end))
      end = Math.max(end, b)
    }
    // The floor of a real map touches the edge in a place or two. What lies past it is still not floor.
    return walled >= length * 0.75
  }
  return covered('x', 0, h) && covered('x', w, h) && covered('y', 0, w) && covered('y', h, w)
}

export function MapView({ world, scene, markers = scene?.players, label, children, me, mover = me, showNames = true, clear, under = NO_ONE, svgRef, className = '', ...rest }: {
  world: World; scene?: PublicScene; markers?: (Point & { seat: Marker | null })[]; label: string; children?: ReactNode; me?: Marker | undefined; mover?: Marker | undefined; showNames?: boolean; clear?: Point[]; under?: Point[]; svgRef?: Ref<SVGSVGElement>
} & Omit<SVGProps<SVGSVGElement>, 'ref'>) {
  const { w, h } = world.size
  const own = useRef<SVGSVGElement>(null)
  const [px, setPx] = useState(10)
  const closed = useMemo(() => enclosed(world), [world])
  const labels = useMemo(() => seatLabels(markers ?? [], Math.max(2.1, LEAST_PX / px), world.size, me), [markers, me, px, world])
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
    <svg ref={both} style={closed ? { background: WALL } : undefined} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className={`map ${className}`} {...rest}>
      <defs>
        <pattern id="stripes" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="2" height="2" fill="#fff" /><rect width="1.1" height="2" fill={OPEN} />
        </pattern>
      </defs>
      <Glass value={{ px, w, h, labels, walls: world.walls, players: scene?.players ?? NO_ONE }}>
        {closed && <rect width={w} height={h} fill={PAPER} />}
        {world.walls.map((wall, i) => <path key={i} d={line(wall) + 'Z'} fill={WALL} stroke={WALL} strokeWidth={0.8} strokeLinejoin="round" />)}
        {showNames && <Names world={world} scene={scene} clear={clear} under={under} />}
        {children}
        {scene?.players.map((p, i) => (p.ours ? <Dot key={i} at={p} name={p.seat === me ? 'You' : String(p.seat)} mine={p.seat === me} seat={p.seat ?? undefined} goes={p.seat === mover ? under : undefined} /> : <Enemy key={i} at={p} />))}
      </Glass>
    </svg>
  )
}
