import type { Point } from '@duck/contracts'

// Check the whole reply, even when a path has no field name or seat number.
export function seatPaths(messages: unknown[], arrows: { seat: number; path: Point[] }[], mine?: number) {
  if (!messages.length || !arrows.length) return null
  const found = new Set<number>()
  function visit(value: unknown) {
    if (!value || typeof value !== 'object') return
    if (mine !== undefined && 'seat' in value && 'path' in value && Array.isArray(value.path)) {
      const { seat, path } = value
      if (typeof seat === 'number' && seat !== mine && arrows.some(a => a.seat === seat) &&
        path.length && path.every(p => Number.isFinite(p?.x) && Number.isFinite(p?.y))) found.add(seat)
    }
    if (Array.isArray(value)) {
      for (const { seat, path } of arrows) {
        if (seat !== mine && path.length && path.length === value.length &&
          path.every(({ x, y }, i) => x === value[i]?.x && y === value[i]?.y)) found.add(seat)
      }
    }
    for (const child of Object.values(value)) visit(child)
  }
  messages.forEach(visit)
  return [...found]
}
