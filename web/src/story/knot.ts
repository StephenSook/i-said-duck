// The tangle and the straight wires are two drawings of the same five people. This moves one into the other, by any amount and in both directions.
// It finds the parts by name. The wires are redrawn from points along both paths. A person changes pose in one squash, when the wire that ends there is half straight.
type Point = readonly [x: number, y: number]
type Place = { x: number; y: number; turn: number; size: number }

const POINTS = 90
const PEOPLE = [1, 2, 3, 4, 5]
/** How far behind the last wire is, so they come straight one after another. */
const LAG = 0.55

const part = (root: Element, name: string) => root.querySelector<SVGGElement>(`[data-part="${name}"]`)!
const mix = (a: number, b: number, k: number) => a + (b - a) * k
export const clamp = (n: number) => Math.min(1, Math.max(0, n))
const smooth = (n: number) => n * n * (3 - 2 * n)

export function place(transform: string): Place {
  const numbers = (name: string) => (new RegExp(`${name}\\(([^)]*)`).exec(transform)?.[1]?.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number)
  const [x = 0, y = 0] = numbers('translate')
  return { x, y, turn: numbers('rotate')[0] ?? 0, size: numbers('scale')[0] ?? 1 }
}
const between = (a: Place, b: Place, k: number): Place => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), turn: mix(a.turn, b.turn, k), size: mix(a.size, b.size, k) })
const write = ({ x, y, turn, size }: Place) => `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)}) scale(${size.toFixed(3)})`

function points(path: SVGPathElement): Point[] {
  const long = path.getTotalLength()
  return Array.from({ length: POINTS + 1 }, (_, i) => { const { x, y } = path.getPointAtLength((long * i) / POINTS); return [x, y] })
}
/** How far along wire `n` is when the whole is at `t`. The coach's end is 0, the five follow. */
export const share = (t: number, n: number) => smooth(clamp(t * (1 + LAG) - (LAG * n) / 5))
const show = (node: Element, on: boolean) => node.setAttribute('visibility', on ? 'visible' : 'hidden')

/** `tangle` keeps the wires all the way. From `straight` only the people and the duck are used, and they move in beside the ones they replace, so who stands in front stays the same. Call it once for each pair. */
export function knot(tangle: Element, straight: HTMLElement) {
  const lines = ['trunk', ...PEOPLE.map((n) => `wire-${n}`)].map((name, n) => {
    const line = part(tangle, name).querySelector('path')!
    const goal = part(straight, name).querySelector('path')!
    return { line, n, first: line.getAttribute('d')!, last: goal.getAttribute('d')!, a: points(line), b: points(goal) }
  })
  /** Its place is on the group around it, so the small moves on the part itself go on. */
  const seat = (root: Element, name: string) => { const inner = part(root, name); const outer = inner.parentElement!; return { inner, outer, at: place(outer.getAttribute('transform')!) } }
  const people = ['coach', ...PEOPLE.map((n) => `player-${n}`)].map((name, n) => ({ n, a: seat(tangle, name), b: seat(straight, name) }))
  const splitter = { a: seat(tangle, 'splitter'), b: seat(straight, 'splitter') }
  const duck = { a: seat(tangle, 'duck'), b: seat(straight, 'duck') }
  // In one shape the third player holds the duck, so its place counts from hers.
  const holder = duck.b.outer.closest('[data-part="player-3"]') ? people[3]!.b.at : null
  const home: Place = holder ? { x: holder.x + duck.b.at.x * holder.size, y: holder.y + duck.b.at.y * holder.size, turn: duck.b.at.turn, size: duck.b.at.size * holder.size } : duck.b.at
  const over = part(tangle, 'wires-over')
  for (const { a, b } of people) a.outer.after(b.outer)
  if (!holder) duck.a.outer.after(duck.b.outer)
  straight.style.visibility = 'hidden'

  return (t: number) => {
    const root = share(t, 0)
    for (const { line, n, first, last, a, b } of lines) {
      const k = share(t, n)
      if (t <= 0 || t >= 1) { line.setAttribute('d', t <= 0 ? first : last); continue }
      let d = 'M'
      for (let i = 0; i <= POINTS; i++) {
        // The near end moves with the splitter and the far end with the player, so a wire never comes loose.
        const own = mix(root, k, smooth(clamp((i / POINTS) * 4)))
        d += `${i ? 'L' : ''}${mix(a[i]![0], b[i]![0], own).toFixed(1)} ${mix(a[i]![1], b[i]![1], own).toFixed(1)}`
      }
      line.setAttribute('d', d)
    }
    over.style.visibility = t <= 0 ? '' : 'hidden'
    splitter.a.outer.setAttribute('transform', write(between(splitter.a.at, splitter.b.at, root)))
    for (const { n, a, b } of people) {
      const k = share(t, n)
      const at = write(between(a.at, b.at, k))
      const squash = 1 - 0.14 * Math.max(0, 1 - Math.abs(k - 0.5) / 0.3)
      const pose = squash === 1 ? at : `${at} translate(0 640) scale(${(2 - squash).toFixed(3)} ${squash.toFixed(3)}) translate(0 -640)`
      a.outer.setAttribute('transform', pose)
      b.outer.setAttribute('transform', pose)
      show(a.outer, k < 0.5)
      show(b.outer, k >= 0.5)
    }
    const fall = share(t, 3)
    const now = between(duck.a.at, home, fall * fall)
    duck.a.outer.setAttribute('transform', write({ ...now, turn: now.turn + 16 * Math.sin(fall * Math.PI * 2) }))
    show(duck.a.outer, fall < 1)
    duck.b.outer.setAttribute('visibility', fall < 1 ? 'hidden' : 'visible')
  }
}
