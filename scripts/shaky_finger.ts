import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Point } from '@duck/contracts'
import { random } from '@duck/reader'
import { follow } from '../web/src/map/follow.ts'
import { route, touchesWall, type World } from '../web/src/map/route.ts'

const metresPerPixel = 1 / 2.7
const seed = 27122026
const kinds = [0, 1, 2].flatMap(wobble => [5, 15, 40].map(movePixels => ({ wobble, movePixels })))
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const length = (path: Point[]) => path.slice(1).reduce((sum, p, i) => sum + distance(path[i]!, p), 0)
const kindName = ({ wobble, movePixels }: FingerKind) => `${wobble}m / ${movePixels}px`

export type FingerKind = { wobble: number; movePixels: number }
export type Counts = { tries: number; stuck: number; longWay: number; wall: number }
export type Trial = {
  map: string
  dot: Point
  place: string
  kind: FingerKind
  short: number
  stuck: boolean
  longWay: boolean
  wall: boolean
}
export type Measurement = { rows: (Counts & { map: string; kind: FingerKind })[]; totals: Counts; trials: Trial[] }

export function countTrials(trials: Trial[]): Counts {
  return {
    tries: trials.length,
    stuck: trials.filter(trial => trial.stuck).length,
    longWay: trials.filter(trial => trial.longWay).length,
    wall: trials.filter(trial => trial.wall).length,
  }
}

export function runTry(world: World, dot: Point, place: World['places'][number], kind: FingerKind, trialSeed: number): Trial {
  const walk = route(dot, place.at, world)
  const shortest = length(walk)
  const walkLength = distance(dot, place.at)
  const steps = Math.ceil(walkLength / (kind.movePixels * metresPerPixel))
  const wobble = random(trialSeed)
  const dx = (place.at.x - dot.x) / walkLength
  const dy = (place.at.y - dot.y) / walkLength
  let stroke = { path: [dot], strokes: [0] }
  for (let i = 1; i <= steps; i++) {
    const along = i / steps
    const sideways = i === steps ? 0 : (wobble() * 2 - 1) * kind.wobble
    const finger = {
      x: dot.x + (place.at.x - dot.x) * along - dy * sideways,
      y: dot.y + (place.at.y - dot.y) * along + dx * sideways,
    }
    stroke = follow(stroke, finger, metresPerPixel, world, i * 16)
  }
  const short = distance(stroke.path.at(-1)!, place.at)
  const drawn = length(stroke.path)
  const wall = stroke.path.some((point, i) => i > 0 && touchesWall(stroke.path[i - 1]!, point, world.walls))
  return {
    map: world.name,
    dot,
    place: place.name,
    kind,
    short,
    stuck: short > 3,
    longWay: shortest > 0 && drawn > shortest * 1.5,
    wall,
  }
}

export function measure(): Measurement {
  const data = JSON.parse(readFileSync(new URL('../content/made-up/maps.json', import.meta.url), 'utf8')) as {
    madeUp: boolean
    maps: (World & { starts: { attack: Point } })[]
  }
  if (!data.madeUp || !data.maps.length || data.maps.some(map => !map.madeUp)) throw Error('Expected made-up maps.')
  const rows: Measurement['rows'] = []
  const trials: Trial[] = []
  for (const world of data.maps) {
    const dot = world.starts.attack
    for (const kind of kinds) {
      const attempts: Trial[] = []
      for (const place of world.places) {
        if (route(dot, place.at, world).length < 2) continue
        const trial = runTry(world, dot, place, kind, seed + trials.length)
        trials.push(trial)
        attempts.push(trial)
      }
      rows.push({ map: world.name, kind, ...countTrials(attempts) })
    }
  }
  const totals = countTrials(trials)
  return { rows, totals, trials }
}

function main() {
  const args = process.argv.slice(2)
  let worst = 0
  if (args.length) {
    if (args.length !== 2 || args[0] !== '--worst' || !/^\d+$/.test(args[1]!) || Number(args[1]) < 1) {
      throw Error('Use shaky_finger.ts [--worst count]')
    }
    worst = Number(args[1])
  }
  const result = measure()
  if (worst) {
    const sorted = [...result.trials].sort((a, b) => b.short - a.short
      || a.map.localeCompare(b.map) || a.place.localeCompare(b.place) || kindName(a.kind).localeCompare(kindName(b.kind)))
    console.log(`Worst ${Math.min(worst, sorted.length)} tries:`)
    for (const trial of sorted.slice(0, worst)) {
      console.log(`${trial.map} | ${trial.dot.x},${trial.dot.y} | ${trial.place} | ${kindName(trial.kind)} | ${trial.short.toFixed(2)} m short`)
    }
  }
  console.log('map | finger | tries | stuck | long way | wall')
  for (const row of result.rows) {
    console.log(`${row.map} | ${kindName(row.kind)} | ${row.tries} | ${row.stuck} | ${row.longWay} | ${row.wall}`)
  }
  console.log(`TOTAL | all | ${result.totals.tries} | ${result.totals.stuck} | ${result.totals.longWay} | ${result.totals.wall}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
