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
