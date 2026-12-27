// pnpm exec node --import tsx reader/cases/speed.ts
import { execFileSync } from 'node:child_process'
import type { Answer, Seat } from '@duck/contracts'
import scenes from '../../content/made-up/scenes.json' with { type: 'json' }
import places from '../../content/made-up/places.json' with { type: 'json' }
import * as plain from './plain-read.ts'
import { readArrows } from '../ts/read.ts'

const [, script, version, size] = process.argv
if (!version) {
  console.log('madeUp: true | points | reader | first ms | median of next 11 ms')
  for (const n of [20, 100, 600]) {
    for (const name of ['before', 'after']) {
      execFileSync(process.execPath, ['--import', 'tsx', script!, name, String(n)], { stdio: 'inherit' })
    }
  }
} else {
  const { scene, spot, spotLevel, entryAt } = scenes[0]!
  const corner = places['pond-1'].find(p => p.name === 'The corner')!
  const seats: Seat[] = [1, 2, 3, 4, 5]
  const answers: Answer[] = seats.map(seat => ({
    roundId: scene.id, seat, endLevel: corner.level, leaveAt: 0, stamp: null,
    path: Array.from({ length: Number(size) }, (_, i) =>
      plain.pointAlong(corner.routeFrom[seat], i / (Number(size) - 1))),
  }))
  const read = version === 'before' ? plain.readArrows : readArrows
  const measure = () => {
    const start = performance.now()
    const result = read(answers, spot, [], entryAt, { spotLevel })
    const ms = performance.now() - start
    if (!scene.madeUp || !result.sure || result.seats.length !== 5) throw Error('Check the example.')
    return ms
  }
  const first = measure()
  const times = Array.from({ length: 11 }, measure).sort((a, b) => a - b)
  console.log(size, version, first.toFixed(3), times[5]!.toFixed(3))
}
