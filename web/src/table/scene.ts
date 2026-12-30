import type { LocalShown } from '../local/room.ts'
import type { Point, Seat } from '@duck/contracts'
import { Matrix4 } from 'three/src/math/Matrix4.js'
import { Vector3 } from 'three/src/math/Vector3.js'
import { Vector2 } from 'three/src/math/Vector2.js'
import { ShapeUtils } from 'three/src/extras/ShapeUtils.js'
import type { World } from '../map/route.ts'
import { isClose, position, timeline } from './model.ts'
import { paper } from './paper.ts'

const ink = '#0a1a33'
const sky = '#0067b8'
const coral = '#c2321a'
type Timed = Point & { second: number }

function quad(points: number[], a: Vector3, b: Vector3, c: Vector3, d: Vector3) {
  for (const p of [a, b, c, a, c, d]) points.push(p.x, p.y, p.z)
}

// Each strip faces the eye. Its centre stays in map coordinates, so the
// depth buffer separates ribbons when their projections cross.
function strip(points: Vector3[], eye: Vector3, width: number) {
  const vertices: number[] = []
  let previous: Vector3 | undefined
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const offset = b.clone().sub(a).cross(eye).normalize().multiplyScalar(width / 2)
    const left = a.clone().add(offset)
    const right = a.clone().sub(offset)
    if (previous) quad(vertices, a.clone().add(previous), left, right, a.clone().sub(previous))
    quad(vertices, left, b.clone().add(offset), b.clone().sub(offset), right)
    previous = offset
  }
  return vertices
}

export function buildScene(canvas: HTMLCanvasElement, world: World, shown: LocalShown, mine?: Seat) {
  const { w, h } = world.size
  const { start, covered, limit, end, tracks } = timeline(shown)
  const spot = shown.notes.spot
  const centre = {
    x: spot.reduce((sum, p) => sum + p.x, 0) / spot.length,
    y: spot.reduce((sum, p) => sum + p.y, 0) / spot.length,
  }
  const walls = world.walls.flatMap(wall => {
    const outline = wall.map(p => new Vector2(p.x, p.y))
    return ShapeUtils.triangulateShape(outline, []).flatMap(face => face.map(i => wall[i]!))
  })
  const { paint, begin, dispose } = paper(canvas)
  function draw(angle: number, at: number, selected?: Seat) {
    const width = canvas.clientWidth
    const size = canvas.clientHeight
    const rise = width < 540 ? 54 : 36
    const height = rise / end
    const eye = new Vector3(Math.sin(angle), 0.43, Math.cos(angle))
    const across = w * Math.abs(eye.z) + h * Math.abs(eye.x)
    const depth = h * Math.abs(eye.z) + w * Math.abs(eye.x)
    const scale = Math.min((width - 32) / across, (size - 40) / (rise + depth * eye.y) * eye.length())
    if (scale <= 0) return
    const right = width / (2 * scale)
    const top = size / (2 * scale)
    const view = new Matrix4().lookAt(eye, new Vector3(), new Vector3(0, 1, 0)).transpose()
    const camera = new Matrix4().makeOrthographic(-right, right, top, -top, -200, 200).multiply(view)
    const space = ({ x, y }: Point, second: number) => new Vector3(x - w / 2, second * height - rise / 2, y - h / 2)
    const vertex = (p: Timed) => space(p, p.second)
    function project(point: Timed) {
      const p = vertex(point).applyMatrix4(camera)
      return { x: (1 + p.x) * width / 2, y: (1 - p.y) * size / 2 }
    }
    function plane(second: number) {
      const points: number[] = []
      quad(points, space({ x: 0, y: 0 }, second), space({ x: w, y: 0 }, second),
        space({ x: w, y: h }, second), space({ x: 0, y: h }, second))
      return points
    }
    begin(camera)
    paint(plane(-0.4 / height), '#ffffff')
    paint(walls.flatMap(p => space(p, 0).toArray()), '#bdcfe2')

    function band(from: number, to: number, color: string, stripe = false) {
      if (to <= from) return
      const points: number[] = []
      spot.forEach((a, i) => {
        const b = spot[(i + 1) % spot.length]!
        // Leave out the back rails so the openings stay clear at every angle.
        if (stripe && (a.x - centre.x) * eye.x + (a.y - centre.y) * eye.z < 0) return
        quad(points, space(a, from), space(a, to), space(b, to), space(b, from))
        if (!stripe) points.push(...space(a, to).toArray(), ...space(b, to).toArray(), ...space(centre, to).toArray())
      })
      paint(points, color)
    }
    // Neutral before entry. Only the reader's window makes a coverage claim.
    band(0, start, '#829cb9')
    const timed = !shown.coachReading && !isClose(shown)
    if (timed) band(covered, limit, ink)
    if (timed && covered > start) {
      const count = Math.max(2, Math.ceil((covered - start) * height / 3))
      const pitch = (covered - start) / (count - 0.6)
      for (let i = 0; i < count; i++) {
        const from = start + i * pitch
        band(from, from + pitch * 0.4, coral, true)
      }
      const posts = spot.filter((_, i) => i % Math.ceil(spot.length / 4) === 0)
      paint(posts.flatMap(p => strip([space(p, start), space(p, covered)], eye, 0.5)), coral)
    }
    const paths = tracks.map(({ answer, moving, first }) => {
      const seat = answer.seat
      const faded = !!selected && seat !== selected
      const color = faded ? '#a7cbe3' : seat === mine ? ink : sky
      const breadth = (seat === mine ? 2 : 1) * Math.max(1, 5 / scale)
      paint(strip(moving.map(vertex), eye, breadth), color)
      const moment = position(answer, at)
      const last = moving.at(-1)!
      return { seat, faded, color, moment, dot: project(moment), base: project(first),
        path: [first, ...moving, at > last.second ? moment : last].map(project) }
    })
    paint(plane(at), '#00aeef', 0.22)
    return { paths, gap: project({ ...centre, second: (start + covered) / 2 }), width, size }
  }
  return { draw, dispose }
}

export type Projection = NonNullable<ReturnType<ReturnType<typeof buildScene>['draw']>>
