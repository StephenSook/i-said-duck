import type { Point } from '@duck/contracts'
import { useRef } from 'react'
import { hitsWall, inWorld } from '@duck/contracts/walls'
import type { World } from '../map/world.ts'

const metres = (n: number) => +n.toFixed(2)
export const coordinates = (p: Point) => `${metres(p.x)} across, ${metres(p.y)} down`

/** Add straight segments to a stored walk or start at the dot. Same walls as the pad. */
export function RouteEditor({ world, start, path, limit, spot, onChange, warn }: {
  world: World; start: Point; path: Point[]; limit: number; spot: Point[]
  onChange: (points: Point[]) => void; warn: (message: string) => void
}) {
  const x = useRef<HTMLInputElement>(null)
  const y = useRef<HTMLInputElement>(null)
  const end = path.at(-1) ?? start
  const across = spot.map(p => p.x)
  const down = spot.map(p => p.y)
  const left = Math.min(...across), right = Math.max(...across)
  const top = Math.min(...down), bottom = Math.max(...down)
  const middle = { x: (left + right) / 2, y: (top + bottom) / 2 }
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
      <p>From the top left, the map runs {world.size.w} metres across and {world.size.h} down.</p>
      {spot.length > 0 && <p>The spot spans {metres(left)} to {metres(right)} across and {metres(top)} to {metres(bottom)} down, with its middle at {coordinates(middle)}.</p>}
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
