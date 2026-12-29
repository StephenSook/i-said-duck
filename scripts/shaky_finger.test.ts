import { beforeAll, describe, expect, it } from 'vitest'
import { countTrials, measure, runTry, type Measurement } from './shaky_finger.ts'
import type { Point } from '@duck/contracts'
import { route, type World } from '../web/src/map/route.ts'
import type { Trial } from './shaky_finger.ts'

const p = (x: number, y: number): Point => ({ x, y })
const kind = { wobble: 0, movePixels: 40 }

describe('the shaky finger counts', () => {
  it('counts a finger that stops at a wall it cannot get around', () => {
    const world: World = {
      madeUp: true,
      name: 'Long wall',
      size: { w: 30, h: 30 },
      walls: [[p(14, 0), p(16, 0), p(16, 28), p(14, 28)]],
      places: [{ name: 'Other side', at: p(18, 15), level: 0 }],
    }
    expect(route(p(12, 15), world.places[0]!.at, world).length).toBeGreaterThan(1)
    const result = runTry(world, p(12, 15), world.places[0]!, kind, 11)
    expect(result.stuck).toBe(true)
    expect(result.told).toBe(true)
    expect(result.short).toBeGreaterThan(3)
    expect(result.wall).toBe(false)

    const wide = { ...world, walls: [[p(14, 0), p(26, 0), p(26, 28), p(14, 28)]] }
    const onWall = runTry(wide, p(12, 15), { name: 'On wall', at: p(20, 15), level: 0 }, kind, 11)
    expect(onWall.stuck).toBe(true)
    expect(onWall.told).toBe(false)
    expect(countTrials([result, onWall])).toMatchObject({ stuck: 2, told: 1 })
  })

  it('does not count a clear straight drag as stuck or long', () => {
    const world: World = {
      madeUp: true,
      name: 'Open floor',
      size: { w: 30, h: 30 },
      walls: [],
      places: [{ name: 'Across', at: p(8, 2), level: 0 }],
    }
    const result = runTry(world, p(2, 2), world.places[0]!, kind, 11)
    expect(result.stuck).toBe(false)
    expect(result.told).toBe(false)
    expect(result.longWay).toBe(false)
    expect(result.wall).toBe(false)
  })

  // All 11,430 tries take seconds. Two tests read the same count.
  let first: Measurement
  beforeAll(() => { first = measure() })

  it('counts each attacking dot against every named place once', () => {
    const { trials } = first
    const starts = [
      { map: 'Pondside', dot: p(6, 6), places: 10 },
      { map: 'Pondside', dot: p(19, 46), places: 10 },
      { map: 'courtyard', dot: p(12, 40), places: 11 },
      { map: 'rooftops', dot: p(56, 52), places: 12 },
      { map: 'Pondside', dot: p(20, 48), places: 10 },
    ]
    for (const { map, dot, places } of starts) {
      const attempts = trials.filter(trial => trial.map === map && trial.dot.x === dot.x && trial.dot.y === dot.y)
      const keys = attempts.map(trial => `${trial.place}|${trial.kind.wobble}|${trial.kind.movePixels}`)
      expect(attempts).toHaveLength(places * 9)
      expect(new Set(keys).size).toBe(places * 9)
      expect(new Set(attempts.map(trial => trial.place)).size).toBe(places)
    }
  })

  it('keeps the seeded totals fixed', () => {
    expect(countTrials(first.trials)).toEqual(first.totals)
    expect(first.rows).toHaveLength(27)
    expect(first.totals).toEqual({ tries: 11430, stuck: 843, told: 843, longWay: 268, wall: 0 })
    expect(first.totals.tries).toBe(first.trials.length)
  })

  it('counts each kind of try once', () => {
    const trial: Trial = {
      map: 'Test floor', dot: p(1, 1), place: 'Test place', kind, short: 4,
      stuck: true, told: false, longWay: true, wall: true,
    }
    expect(countTrials([trial])).toEqual({ tries: 1, stuck: 1, told: 0, longWay: 1, wall: 1 })
  })
})
