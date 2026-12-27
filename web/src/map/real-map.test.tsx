import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- React's HTML writer
import { expect, it, vi } from 'vitest'
import { apply, newRoom } from '../local/room.ts'
import { Picture } from '../reveal/Picture.tsx'
import { drawCard } from '../reveal/save.ts'
import { cardText } from '../reveal/say.ts'
import { GOALS } from '../ui/words.ts'
import { madeUp } from '../content.ts'
import { RoundFilters } from '../routes/Start.tsx'
import { firstWords as first } from '../ui/Sentence.tsx'
import { seatLabels } from './place.ts'
import { curveOf } from './curve.ts'
import { Arrow, arrowShape, MapView, WALL } from './MapView.tsx'
import { touchesWall } from './route.ts'
import { orchard, p, scene } from './orchard.fixture.ts'

const habit = { ...madeUp.habits[0]!, map: orchard.name, ability: 'TrapWire' }
it('uses the selected ability, keeping the exact practice sentence', () => {
  expect(first(madeUp.habits[0]!)).toBe('Somebody clear the alarm box before we go in.')
  expect(first(habit)).toBe('Somebody clear the trapwire before we go in.')
})
it('prints the same map name as the habit page', () => {
  expect(render(<RoundFilters habit={habit} waiting={false} onHabit={() => {}} />)).toContain('>Orchard</option>')
})
it('moves close numbers with a line to their start', () => {
  const map = render(<MapView world={orchard} scene={scene} label="" />)
  expect(map.match(/<line /g)).toHaveLength(2)
  expect(map).toContain('>3</text>')
})

it('keeps empty seats apart on the reveal and the saved card without adding answers', async () => {
  const record = { ...madeUp.scenes[0]!, habitId: habit.id, scene }
  const room = newRoom({ ...madeUp, world: orchard, habits: [habit], scenes: [record] }, { revealAfter: 0 })
  const roundId = room.now.id
  const wording = first(habit)
  const sealed = apply(room, 'coach', { type: 'seal', roundId, wording, goals: [GOALS[0]!.goal] }, { now: 1 })
  if ('refused' in sealed) throw Error(sealed.refused.why)
  const reveal = apply(sealed.room, 'coach', { type: 'reveal', roundId }, { now: 2 })
  if ('refused' in reveal) throw Error(reveal.refused.why)
  const shown = reveal.room.shown[0]!
  const svg = render(<Picture world={orchard} shown={shown} />)
  expect(svg).toContain('Nobody answered.')
  expect(svg).not.toContain('data-arrow')
  expect(svg).toContain('data-dot="3"><line x1="20" y1="18"')
  const card = { ...habit, leftOpen: true, who: '', when: '', withWhat: '', skipIf: '' }
  expect(cardText(wording, card, shown)).toContain(' on Orchard,')
  const numbers = new Map<string, number>()
  const pen = new Proxy({
    measureText: (s: string) => ({ width: s.length * 12 }),
    fillText: (s: string, x: number) => { if (/^[1-5]$/.test(s)) numbers.set(s, x) },
  }, { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) })
  vi.stubGlobal('document', { fonts: { ready: Promise.resolve() }, createElement: () => ({ getContext: () => pen }) })
  try {
    await drawCard(orchard, 'Test', wording, card, shown)
    expect(numbers.size).toBe(5)
    expect(numbers.get('3')! - numbers.get('2')!).toBeGreaterThan(3.8)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('only colours the margins as wall on an enclosed map', () => {
  const background = (world: typeof orchard) => render(<MapView world={world} label="" />).split('>')[0]
  expect(background(orchard)).toContain(WALL)
  expect(background(madeUp.world)).not.toContain(WALL)
  // A real floor can touch the edge of its map in a place or two. Outside is still not floor.
  const notched = (share: number) => {
    const { w, h } = orchard.size, gap = w * share
    return { ...orchard, walls: [[p(0, 0), p(2, 0), p(2, h), p(0, h)], [p(w - 2, 0), p(w, 0), p(w, h), p(w - 2, h)],
      [p(0, 0), p(w - gap, 0), p(w - gap, 2), p(0, 2)], [p(gap, h - 2), p(w, h - 2), p(w, h), p(gap, h)]] }
  }
  expect(background(notched(0.15))).toContain(WALL)
  expect(background(notched(0.6))).not.toContain(WALL)
})

it('does not cut through a partition on the last bend under the arrowhead', () => {
  const path = [p(12.9, 29.8), p(12.98, 28.45), p(12.98, 30.02), p(13.7, 30.02)]
  const svg = render(<MapView world={orchard} label=""><Arrow seat={1} path={path} /></MapView>)
  const d = svg.match(/data-arrow="1"><path d="([^"]+)"/)![1]!
  const points = [...d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map(m => p(Number(m[1]), Number(m[2])))
  expect(points.length).toBeGreaterThan(1)
  expect(points.some((b, i) => i && touchesWall(points[i - 1]!, b, orchard.walls))).toBe(false)
})

it.each([320, 390, 768, 1366])('separates seats consistently at %i px, including a group at the edge', width => {
  const size = Math.max(2.1, 14 * orchard.size.w / (width - 52))
  for (const players of [scene.players, scene.players.map(s => ({ ...s, x: 2, y: 2 }))]) {
    const labels = seatLabels(players, size, orchard.size, 2)
    expect(labels).toEqual(seatLabels(players, size, orchard.size, 2))
    expect(labels.has(3)).toBe(true)
    for (const a of labels.values()) {
      expect(a.x).toBeGreaterThan(a.w / 2)
      expect(a.y).toBeGreaterThan(a.h / 2)
      for (const b of labels.values()) if (a !== b) {
        const gap = Math.hypot(Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w - a.h - b.h) / 2), a.y - b.y)
        expect(gap).toBeGreaterThanOrEqual(a.h * 2 / 3)
      }
    }
  }
})

it('keeps a rounded arrow in the aisle at each stage of the reveal', () => {
  const path = [p(12, 16), p(12.5, 30.5), p(14.5, 30.5), p(16, 18)]
  const curve = curveOf(path, orchard, habit.spot)
  expect(curve.points.length).toBeGreaterThan(path.length)
  for (let i = 1; i <= 100; i++) {
    const { under } = arrowShape(path, curve, i / 100, undefined, orchard.walls)
    expect(under.some((q, j) => j && touchesWall(under[j - 1]!, q, orchard.walls))).toBe(false)
  }
})
