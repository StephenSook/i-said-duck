import type { Point } from '@duck/contracts'

type Arrow<S extends number> = { seat: S; path: Point[] }

export function samePath(path: Point[], other: Point[]) {
  return path.length === other.length && path.every(({ x, y }, i) => x === other[i]?.x && y === other[i]?.y)
}

// Keep the points from the reply, even when a path has no field name or seat number.
export function pathsIn<S extends number>(messages: unknown[], arrows: Arrow<S>[]) {
  const found = new Map<S, Point[]>()
  function visit(value: unknown) {
    if (!value || typeof value !== 'object') return
    if ('seat' in value && 'path' in value && Array.isArray(value.path)) {
      const { path } = value
      const arrow = arrows.find(a => a.seat === value.seat)
      if (arrow && path.length && path.every(p => Number.isFinite(p?.x) && Number.isFinite(p?.y))) found.set(arrow.seat, path)
    }
    if (Array.isArray(value)) {
      for (const { seat, path } of arrows) {
        if (path.length && samePath(path, value)) found.set(seat, value)
      }
    }
    for (const child of Object.values(value)) visit(child)
  }
  messages.forEach(visit)
  return Array.from(found, ([seat, path]) => ({ seat, path }))
}

export function seatPaths(messages: unknown[], arrows: Arrow<number>[], mine?: number) {
  if (!messages.length || !arrows.length) return null
  return pathsIn(messages, arrows).map(a => a.seat).filter(seat => seat !== mine)
}
