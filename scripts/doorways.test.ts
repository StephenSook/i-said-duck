import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Answer, Seat } from '@duck/contracts'
import { readArrows } from '@duck/reader'
import { expect, it } from 'vitest'
import { centreOf, compare, reader, sampler, type Finished } from './doorways.ts'

const box = (x: number, y: number, w = 2, h = 2) => [
  { x: x - w, y: y - h }, { x: x + w, y: y - h },
  { x: x + w, y: y + h }, { x: x - w, y: y + h },
]
const walk = (seat: Seat, y: number, x = 16): Answer => ({
  roundId: 'example', seat, path: [{ x: 4, y }, { x, y }], leaveAt: 0, stamp: null, endLevel: 0,
})
const seats: Seat[] = [1, 2, 3, 4, 5]
const example: Finished = {
  madeUp: true, recordedOn: '2026-01-01', people: 1,
  world: { madeUp: true, name: 'Practice', size: { w: 80, h: 60 }, walls: [], places: [] },
  spot: box(12, 20), entryAt: 4, spotLevel: 0, answers: seats.map(s => walk(s, 20)),
  goals: [{ who: 'any', how: 'go-around', grade: 'fine' }],
}

it('everyone crosses one doorway but nobody stays to cover it', () => {
  const read = reader(example)
  const base = read(example.spot)
  expect(base).toMatchObject({ seats, groups: [seats], uncoveredFor: 10, goalsMet: [false], sure: true })
  expect(compare(base, read(box(12, 30)), example.goals)).toMatchObject({
    owner: 1, plans: 0, advice: 1, unvisited: 1, goals: [{ changed: 1, met: 1 }],
  })
  expect(compare(base, read(box(12, 22)), example.goals)).toMatchObject({
    becameUnsure: 1, certainty: 1, advice: 1, owner: 0,
  })
})

it('a different seat clearing the same job changes the advice', () => {
  const answers = [1, 2].map(n => ({ ...walk(n as Seat, n * 10, 12), stamp: { ability: 'Drone', at: 1 } }))
  const round: Finished = { ...example, answers, goals: [{ how: 'clear-with-ability', who: 'one', grade: 'best' }] }
  const read = reader(round)
  const first = read(box(12, 10)), second = read(box(12, 20))
  expect([first.goalsMet, second.goalsMet]).toEqual([[true], [true]])
  expect(compare(first, second, round.goals)).toMatchObject({ advice: 1 })
})

it('nobody moves and no goal is met, even away from the ring', () => {
  const read = reader({ ...example, answers: seats.map(s => walk(s, 20, 4)) })
  const base = read(example.spot)
  expect(base).toMatchObject({ seats: [], goalsMet: [false], sure: true })
  expect(compare(base, read(box(4, 20)), example.goals)).toMatchObject({
    owner: 1, advice: 0, openTime: 1, becameUnsure: 0,
  })
})

it('two players split evenly and the owner changes even though both rings have one owner', () => {
  const read = reader({ ...example, people: 2, answers: [walk(1, 20), walk(2, 30)] })
  const left = read(example.spot), right = read(box(12, 30))
  expect(left.groups).toEqual([[1], [2]])
  expect(right.seats).toEqual([2])
  expect(compare(left, right, example.goals)).toMatchObject({ owner: 1, advice: 0, visitedOwner: 1 })
})

it('rejects a ring on a wall, a wall within a ring and a disconnected room', () => {
  for (const wall of [box(12, 20, 1, 8), box(12, 20, 0.5, 0.5), box(8, 30, 1, 30)]) {
    expect(() => sampler({ ...example, world: { ...example.world, walls: [wall] } }, 1)).toThrow(/wall/)
  }
})

it('keeps the shape, distance and reachable side of a solid wall', () => {
  const sample = sampler({ ...example, world: { ...example.world, walls: [box(60, 30, 1, 30)] } }, 42)
  for (const distance of [0, 1, 2, 4]) {
    const ring = sample(distance)
    const c = centreOf(ring)
    if (distance) expect(Math.hypot(c.x - 12, c.y - 20)).toBeCloseTo(distance, 10)
    expect(ring.every(p => p.x < 59)).toBe(true)
    for (const p of ring) expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeCloseTo(Math.sqrt(8), 10)
  }
})

it('matches uncached readings for distant misses, ability reach and near edges', () => {
  const answers = [{ ...walk(1, 20), stamp: { ability: 'flash', at: 1 } }, walk(2, 20)]
  const round = { ...example, answers }
  const read = reader(round)
  for (const x of [60, 52, 21, 18, 17, 12]) {
    const spot = box(x, 20)
    expect(read(spot)).toEqual(readArrows(answers, spot, round.goals, round.entryAt))
  }
})

// DOORWAYS_BENCH=1 runs the same byte comparisons on 30 moving rounds.
// Short walks leave most of the floor untouched. This is not a worst case.
const bench = process.env.DOORWAYS_BENCH === '1'
it('repeats both files with one and four workers and labels every line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'doorways-'))
  try {
    const input = join(dir, 'input.json')
    const rounds = Array.from({ length: bench ? 30 : 4 }, (_, i) => ({
      ...example,
      spot: box(38, 30),
      answers: seats.map(seat => ({
        ...walk(seat, 10 + seat),
        path: [{ x: 5 + i, y: 10 + seat }, { x: 9 + i, y: 10 + seat }],
      })),
    }))
    writeFileSync(input, JSON.stringify({ madeUp: true, rounds }))
    const run = (workers: string) => {
      const start = performance.now()
      const stdout = execFileSync(process.execPath, ['--import', 'tsx', 'scripts/doorways.ts', input, dir, workers], { encoding: 'utf8' })
      if (bench) {
        const seconds = (performance.now() - start) / 1000
        console.log(`made-up input, not a result | ${workers} workers in ${seconds.toFixed(2)} s`)
        expect(seconds).toBeLessThan(60)
      }
      const files = ['json', 'txt'].map(ext => readFileSync(join(dir, 'doorways.' + ext), 'utf8'))
      for (const output of [stdout, ...files]) {
        expect(output.trim().split('\n').every(line => line.includes('made-up input, not a result'))).toBe(true)
      }
      expect(files[1]).toContain('All five are you')
      expect(files[1]).toContain('Everybody kept clear. 5 arrows, 1 plan.')
      expect(JSON.parse(files[0]!).rounds[0].moves.map((m: { total: number }) => m.total)).toEqual([1000, 1000, 1000, 1000])
      return files
    }
    const first = run('1')
    expect(run('1')).toEqual(first)
    expect(run('4')).toEqual(first)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, bench ? 185000 : process.platform === 'win32' ? 60000 : 30000) // it starts other programs, and that is slow on Windows

// Set DOORWAYS_BROWSER to a local Chromium executable to check the actual plain text.
it.runIf(process.env.DOORWAYS_BROWSER)('keeps the summary readable at phone and laptop widths', async () => {
  const { chromium } = await import('@playwright/test')
  const browser = await chromium.launch({ executablePath: process.env.DOORWAYS_BROWSER })
  const dir = mkdtempSync(join(tmpdir(), 'doorways-view-'))
  try {
    const input = join(dir, 'input.json')
    const round = { ...example, answers: seats.map(s => walk(s, 4, 4)) }
    writeFileSync(input, JSON.stringify({ madeUp: true, rounds: [round] }))
    execFileSync(process.execPath, ['--import', 'tsx', 'scripts/doorways.ts', input, dir])
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    await page.route('http://localhost/doorways.txt', route =>
      route.fulfill({ path: join(dir, 'doorways.txt'), contentType: 'text/plain' }))
    await page.goto('http://localhost/doorways.txt')
    expect(await page.locator('body').innerText()).toContain('All five are you')
    for (const [width, height] of [[1366, 768], [1440, 900], [390, 844], [360, 640]] as const) {
      await page.setViewportSize({ width, height })
      for (const zoom of [1, 2]) {
        await page.evaluate(z => { document.body.style.zoom = String(z) }, zoom)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      }
    }
  } finally {
    await browser.close()
    rmSync(dir, { recursive: true, force: true })
  }
}, 30000)
