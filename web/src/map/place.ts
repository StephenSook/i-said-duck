/** A label on the map: its middle and its full size, in map units. */
export type Box = { x: number; y: number; w: number; h: number }

const shared = (a: number, wideA: number, b: number, wideB: number) => Math.max(0, Math.min(a + wideA / 2, b + wideB / 2) - Math.max(a - wideA / 2, b - wideB / 2))
export const overlap = (a: Box, b: Box) => shared(a.x, a.w, b.x, b.w) * shared(a.y, a.h, b.y, b.h)

const inside = (b: Box, world: { w: number; h: number }): Box => ({
  ...b, x: Math.max(b.w / 2 + 0.3, Math.min(world.w - b.w / 2 - 0.3, b.x)), y: Math.max(b.h / 2 + 0.3, Math.min(world.h - b.h / 2 - 0.3, b.y)),
})

/** The first place that is free. When none is, the one that covers the least. */
export function bestPlace(options: Box[], taken: Box[], world: { w: number; h: number }): Box {
  let best: { box: Box; covers: number } | null = null
  for (const option of options) {
    const box = inside(option, world)
    const covers = taken.reduce((sum, t) => sum + overlap(box, t), 0)
    if (!best || covers < best.covers) best = { box, covers }
    if (covers === 0) break
  }
  return best!.box
}

/** Diamonds of radius `r` that would touch become one, in the middle of their rounds, with the rounds added up. */
export function gather<T extends { x: number; y: number; count: number }>(cells: T[], r: number): { x: number; y: number; count: number }[] {
  const out = cells.map(({ x, y, count }) => ({ x, y, count }))
  for (;;) {
    let near = { gap: 2 * r, i: -1, j: -1 }
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const gap = Math.abs(out[i]!.x - out[j]!.x) + Math.abs(out[i]!.y - out[j]!.y)
      if (gap < near.gap) near = { gap, i, j }
    }
    if (near.i < 0) return out
    const [a, b] = [out[near.i]!, out[near.j]!]
    const count = a.count + b.count
    out[near.i] = { x: (a.x * a.count + b.x * b.count) / count, y: (a.y * a.count + b.y * b.count) / count, count }
    out.splice(near.j, 1)
  }
}

type Marker = { x: number; y: number; seat: number | null }

/** Only the labels move. Try the shortest visible leader first, facing away from the nearest seat. */
export function seatLabels(players: Marker[], size: number, world: { w: number; h: number }, me?: number) {
  const labels = new Map<number, Box>()
  const seats = players.filter(p => p.seat).map(p => ({
    seat: p.seat!, x: p.x, y: p.y, w: (p.seat === me ? 2.7 : 1.7) * size, h: 1.7 * size,
  }))
  // A pill is a circle extended horizontally. Leave at least two thirds of its height clear.
  const gap = (a: Box, b: Box) => Math.hypot(Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w - a.h - b.h) / 2), a.y - b.y)
  const close = (a: Box, b: Box) => gap(a, b) < a.h * 0.68
  const crowded = seats.filter(a => seats.some(b => a !== b && close(a, b)))
  const placed: Box[] = seats.filter(a => !crowded.includes(a))
  for (const a of crowded) {
    const other = seats.filter(b => b !== a).sort((b, c) => gap(a, b) - gap(a, c))[0]!
    const away = Math.atan2(a.y - other.y, a.x - other.x)
    let label = inside(a, world)
    search: for (let r = 1.15; r <= 6; r += 0.25) for (let k = 0; k < 16; k++) {
      const turn = away + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * Math.PI / 8
      const q = inside({ ...a, x: a.x + Math.cos(turn) * r * size, y: a.y + Math.sin(turn) * r * size }, world)
      if (seats.some(p => gap(q, { ...p, w: p.h }) < size * 1.08)) continue
      if (placed.every(b => !close(q, b))) {
        label = q
        break search
      }
    }
    placed.push(label)
    labels.set(a.seat, label)
  }
  return labels
}
