import type { Point, Seat } from '@duck/contracts'
import { pointAlong } from '@duck/reader'
import { useId } from 'react'
import { Arrow, type ArrowProps, HEAD, INK, PAPER, SUN, TEAM, VISITOR, dotBox, stepBox, useLetters, wordBox } from './MapView.tsx'
import { cutBack } from './path.ts'
import { far, middle } from './world.ts'
import { bestPlace } from './place.ts'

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

type End = { seat: Seat; path: Point[]; second: number; mine: boolean }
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
    const near = groups.find((g) => far(head(g[0]!), head(e)) < 4)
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
