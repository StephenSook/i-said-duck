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
