import type { Point, Seat, Shown } from '@duck/contracts'
import {
  BoxGeometry, BufferGeometry, DoubleSide, Float32BufferAttribute, FrontSide, Mesh, MeshBasicMaterial,
  OrthographicCamera, Scene, Shape, ShapeGeometry, Vector3, WebGLRenderer,
} from 'three'
import type { World } from '../map/route.ts'
import { position, timeline } from './model.ts'

const ink = '#0a1a33'
const sky = '#0067b8'
const coral = '#c2321a'
type Timed = Point & { second: number }

// Each segment is a flat strip facing the camera. Its centre line stays in map
// coordinates, so the depth buffer can separate paths at a crossing.
function strip(points: Vector3[], eye: Vector3, width: number) {
  const vertices: number[] = []
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const offset = b.clone().sub(a).cross(eye).normalize().multiplyScalar(width / 2)
    for (const [p, sign] of [[a, 1], [b, 1], [a, -1], [a, -1], [b, 1], [b, -1]] as const) {
      vertices.push(...p.clone().addScaledVector(offset, sign).toArray())
    }
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(vertices, 3))
}

export function buildScene(canvas: HTMLCanvasElement, world: World, shown: Shown, mine?: Seat) {
  const { w, h } = world.size
  const { start, covered, limit, end, tracks } = timeline(shown)
  const rise = canvas.clientWidth < 540 ? 54 : 36
  const height = rise / end
  const space = (p: Timed) => new Vector3(p.x - w / 2, p.second * height - rise / 2, p.y - h / 2)
  const scene = new Scene()
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 400)
  const meshes: Mesh<BufferGeometry, MeshBasicMaterial>[] = []
  function add(geometry: BufferGeometry, color: string, opacity = 1) {
    const mesh = new Mesh(geometry, new MeshBasicMaterial({
      color, side: DoubleSide, transparent: opacity < 1, opacity, depthWrite: opacity === 1,
    }))
    scene.add(mesh)
    meshes.push(mesh)
    return mesh
  }
  function slab(y: number, color: string, opacity = 1) {
    const mesh = add(new BoxGeometry(w, 0.35, h), color, opacity)
    mesh.position.y = y
    return mesh
  }
  slab(-rise / 2 - 0.6, ink)
  slab(-rise / 2 - 0.2, '#ffffff')
  for (const wall of world.walls) {
    const shape = new Shape()
    wall.forEach(({ x, y }, i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y))
    const mesh = add(new ShapeGeometry(shape), '#bdcfe2')
    mesh.rotation.x = Math.PI / 2
    mesh.position.set(-w / 2, -rise / 2, -h / 2)
  }
  const sheet = slab(0, '#00aeef', 0.15)
  const spot = shown.notes.spot
  const centre = {
    x: spot.reduce((sum, p) => sum + p.x, 0) / spot.length,
    y: spot.reduce((sum, p) => sum + p.y, 0) / spot.length,
  }
  // A neutral pedestal marks time before entry. Only the reader's window
  // makes a claim about coverage.
  function band(from: number, to: number, color: string, stripe = false) {
    if (to <= from) return
    const points: number[] = []
    spot.forEach((a, i) => {
      const b = spot[(i + 1) % spot.length]!
      const low = space({ ...a, second: from })
      const high = space({ ...a, second: to })
      const next = space({ ...b, second: from })
      const top = space({ ...b, second: to })
      const faces = [low, high, next, high, top, next]
      if (!stripe) faces.push(high, top, space({ ...centre, second: to }))
      for (const point of faces) points.push(...point.toArray())
    })
    const ring = add(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3)), color)
    if (stripe) ring.material.side = FrontSide
  }
  band(0, start, '#829cb9')
  band(covered, limit, ink)
  if (covered > start) {
    const count = Math.max(2, Math.ceil((covered - start) * height / 3))
    const pitch = (covered - start) / (count - 0.6)
    for (let i = 0; i < count; i++) {
      const from = start + i * pitch
      band(from, from + pitch * 0.4, coral, true)
    }
    for (const p of spot.filter((_, i) => i % 4 === 0)) {
      const post = add(new BoxGeometry(0.5, height * (covered - start), 0.5), coral)
      post.position.copy(space({ ...p, second: (start + covered) / 2 }))
    }
  }
  const ribbons = tracks.map(track => ({ ...track, mesh: add(new BufferGeometry(), sky) }))
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  let lastAngle: number | undefined
  let lastScale = 0
  function draw(angle: number, at: number, selected?: Seat) {
    const width = canvas.clientWidth
    const size = canvas.clientHeight
    const eye = new Vector3(Math.sin(angle), 0.43, Math.cos(angle))
    const scale = Math.min((width - 32) / (w * Math.abs(eye.z) + h * Math.abs(eye.x)), (size - 40) / (rise * 0.92 + 0.40 * (h * Math.abs(eye.z) + w * Math.abs(eye.x))))
    if (scale <= 0) return
    if (canvas.width !== Math.floor(width * renderer.getPixelRatio()) || canvas.height !== Math.floor(size * renderer.getPixelRatio())) renderer.setSize(width, size, false)
    camera.position.copy(eye).multiplyScalar(120)
    camera.lookAt(0, 0, 0)
    camera.right = width / (2 * scale)
    camera.left = -camera.right
    camera.top = size / (2 * scale)
    camera.bottom = -camera.top
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    function project(point: Timed) {
      const p = space(point).project(camera)
      return { x: (1 + p.x) * width / 2, y: (1 - p.y) * size / 2 }
    }
    sheet.position.y = at * height - rise / 2
    const paths = ribbons.map(({ answer, moving, first, mesh }) => {
      const seat = answer.seat
      const faded = !!selected && seat !== selected
      const color = faded ? '#a7cbe3' : seat === mine ? ink : sky
      mesh.material.color.set(color)
      if (angle !== lastAngle || scale !== lastScale) {
        mesh.geometry.dispose()
        mesh.geometry = strip(moving.map(space), eye, (seat === mine ? 2 : 1) * Math.max(1, 5 / scale))
      }
      const moment = position(answer, at)
      return { seat, faded, color, moment, dot: project(moment), base: project(first),
        path: [first, ...moving, at > moving.at(-1)!.second ? moment : moving.at(-1)!].map(project) }
    })
    lastAngle = angle
    lastScale = scale
    renderer.render(scene, camera)
    return { paths, gap: project({ ...centre, second: (start + covered) / 2 }), width, size }
  }
  function dispose() {
    meshes.forEach(m => { m.geometry.dispose(); m.material.dispose() })
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return { draw, dispose }
}

export type Projection = NonNullable<ReturnType<ReturnType<typeof buildScene>['draw']>>
