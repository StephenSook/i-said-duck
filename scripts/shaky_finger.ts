import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Point } from '@duck/contracts'
import { random } from '@duck/reader'
import { follow } from '../web/src/map/follow.ts'
import { stoppedShort } from '../web/src/map/stoppedShort.ts'
import { route, touchesWall, type World } from '../web/src/map/route.ts'

const metresPerPixel = 1 / 2.7
const seed = 27122026
const kinds: FingerKind[] = [0, 1, 2].flatMap(wobble => [5, 15, 40].map(movePixels => ({ wobble, movePixels })))
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const length = (path: Point[]) => path.slice(1).reduce((sum, p, i) => sum + distance(path[i]!, p), 0)
const kindName = ({ wobble, movePixels }: FingerKind) => `${wobble}m / ${movePixels}px`

export type FingerKind = { wobble: number; movePixels: number }
export type Counts = { tries: number; stuck: number; told: number; longWay: number; wall: number }
export type Trial = {
  map: string
  dot: Point
  place: string
  kind: FingerKind
  short: number
  stuck: boolean
  told: boolean
  longWay: boolean
  wall: boolean
}
export type Measurement = { rows: (Counts & { map: string; kind: FingerKind })[]; totals: Counts; trials: Trial[] }

export function countTrials(trials: Trial[]): Counts {
  return {
    tries: trials.length,
    stuck: trials.filter(trial => trial.stuck).length,
    told: trials.filter(trial => trial.stuck && trial.told).length,
    longWay: trials.filter(trial => trial.longWay).length,
    wall: trials.filter(trial => trial.wall).length,
  }
}

export function runTry(world: World, dot: Point, place: World['places'][number], kind: FingerKind, trialSeed: number, walk = route(dot, place.at, world)): Trial {
  const shortest = walk.length > 1 ? length(walk) : distance(dot, place.at)
  const walkLength = distance(dot, place.at)
  const steps = Math.ceil(walkLength / (kind.movePixels * metresPerPixel))
  const wobble = random(trialSeed)
  const dx = walkLength ? (place.at.x - dot.x) / walkLength : 0
  const dy = walkLength ? (place.at.y - dot.y) / walkLength : 0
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
    told: stoppedShort(stroke.path, place.at, world),
    longWay: shortest > 0 && drawn > shortest * 1.5,
    wall,
  }
}

export function measure(): Measurement {
  const mapData = JSON.parse(readFileSync(new URL('../content/made-up/maps.json', import.meta.url), 'utf8')) as {
    madeUp: boolean
    maps: World[]
  }
  const pondside = JSON.parse(readFileSync(new URL('../content/made-up/world.json', import.meta.url), 'utf8')) as World
  type Scene = { madeUp: boolean; map: string; side?: string; players: { ours: boolean; x: number; y: number }[] }
  type SceneFile = { madeUp: boolean; scenes: { scene: Scene }[] }
  const load = (path: string) => JSON.parse(readFileSync(new URL(`../content/made-up/${path}`, import.meta.url), 'utf8'))
  const scenes = load('scenes.json') as { scene: Scene }[]
  const rooms = load('room-rounds.json') as SceneFile
  const season = load('season/scenes.json') as { scene: Scene }[]
  const rooftops = load('season/rooftops.json') as SceneFile
  const cardGoals = load('card-goals.json') as { madeUp: boolean; shown: { scene: Scene; habit: { side: string } } }
  const openJob = load('open-job.json') as { madeUp: boolean; reveal: { now: { scene: Scene; habit: { side: string } } } }
  const allScenes = [
    ...scenes.map(item => item.scene),
    ...rooms.scenes.map(item => item.scene),
    ...season.map(item => item.scene),
    ...rooftops.scenes.map(item => item.scene),
    { ...cardGoals.shown.scene, side: cardGoals.shown.habit.side },
    { ...openJob.reveal.now.scene, side: openJob.reveal.now.habit.side },
  ]
  if (!mapData.madeUp || !mapData.maps.length || mapData.maps.some(map => !map.madeUp) || !pondside.madeUp ||
    !rooms.madeUp || !rooftops.madeUp || !cardGoals.madeUp || !openJob.madeUp || allScenes.some(scene => !scene.madeUp)) {
    throw Error('Expected made-up maps and scenes.')
  }
  const worlds = [pondside, ...mapData.maps]
  const byName = new Map(worlds.map(world => [world.name, world]))
  const dots = new Map<string, { world: World; dot: Point }>()
  for (const scene of allScenes) {
    if (scene.side !== 'attack') continue
    const world = byName.get(scene.map)
    if (!world) throw Error(`Missing made-up map ${scene.map}.`)
    for (const player of scene.players) {
      if (!player.ours) continue
      const dot = { x: player.x, y: player.y }
      dots.set(`${world.name}|${dot.x}|${dot.y}`, { world, dot })
    }
  }
  const rows: Measurement['rows'] = []
  const trials: Trial[] = []
  const counted = new Set<string>()
  for (const world of worlds) {
    const starts = [...dots.values()].filter(start => start.world === world)
    const targets = starts.flatMap(({ dot }) => world.places.map(place => ({ dot, place, walk: route(dot, place.at, world) })))
    for (const kind of kinds) {
      const attempts: Trial[] = []
      for (const { dot, place, walk } of targets) {
        const key = `${world.name}|${dot.x}|${dot.y}|${place.name}|${kindName(kind)}`
        if (counted.has(key)) continue
        counted.add(key)
        const trial = runTry(world, dot, place, kind, seed + trials.length, walk)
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
  console.log('map | finger | tries | stuck | told | long way | wall')
  for (const row of result.rows) {
    console.log(`${row.map} | ${kindName(row.kind)} | ${row.tries} | ${row.stuck} | ${row.told} | ${row.longWay} | ${row.wall}`)
  }
  console.log(`TOTAL | all | ${result.totals.tries} | ${result.totals.stuck} | ${result.totals.told} | ${result.totals.longWay} | ${result.totals.wall}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
