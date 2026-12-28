import type { Point } from '@duck/contracts'
import { useRef } from 'react'
import { hitsWall, inWorld, type World } from '../map/route.ts'

export const coordinates = (p: Point) => `${+p.x.toFixed(2)} across, ${+p.y.toFixed(2)} down`

/** Add straight segments to a stored walk or start at the dot. Same walls as the pad. */
export function RouteEditor({ world, start, path, limit, spot, onChange, warn }: {
  world: World; start: Point; path: Point[]; limit: number; spot: Point[]
  onChange: (points: Point[]) => void; warn: (message: string) => void
}) {
  const x = useRef<HTMLInputElement>(null)
  const y = useRef<HTMLInputElement>(null)
  const end = path.at(-1) ?? start
  const add = () => {
    const point = { x: x.current!.valueAsNumber, y: y.current!.valueAsNumber }
    if (!inWorld(point, world)) return warn('Choose a point on the map.')
    if (hitsWall(end, point, world.walls)) return warn('A wall blocks that path. Add a point before it.')
    if (Math.hypot(point.x - end.x, point.y - end.y) < 0.6) return warn('Move at least 0.6 metres from the last point.')
    onChange([...(path.length ? path : [start]), point])
  }
  return (
    <details className="text-base" onKeyDown={e => {
      if (e.key === 'Escape') {
        e.currentTarget.open = false
        e.currentTarget.querySelector('summary')?.focus()
      }
    }}>
      <summary className="min-h-12 cursor-pointer py-3 font-black">Edit the route</summary>
      <p>The list uses a stored route. Add or undo points for other turns. A drag also records pauses for replay.</p>
      <p>Metres from the top left. The map is {world.size.w} across and {world.size.h} down.</p>
      <p>The spot runs through {spot.map(coordinates).join('. ')}.</p>
      <p className="sr-only">Walls. {world.walls.map((wall, i) => `Wall ${i + 1}. ${wall.map(coordinates).join('. ')}.`).join(' ')}</p>
      <p className="sr-only">Current points. {(path.length ? path : [start]).map(coordinates).join('. ')}.</p>
      <div key={coordinates(end)} className="grid grid-cols-2 gap-2">
        <label>Across<input ref={x} className="field" type="number" min={0} max={world.size.w} defaultValue={end.x} /></label>
        <label>Down<input ref={y} className="field" type="number" min={0} max={world.size.h} defaultValue={end.y} /></label>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="toggle" aria-disabled={path.length >= limit} onClick={() => path.length < limit && add()}>Add point</button>
        <button type="button" className="toggle" data-repeat="" aria-disabled={path.length < 2} onClick={() => path.length >= 2 && onChange(path.slice(0, -1))}>Undo point</button>
      </div>
    </details>
  )
}
