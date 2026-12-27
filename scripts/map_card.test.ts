// The apps trust the sizes in print/card.json, so the paper must really have them.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { World } from '../web/src/map/route.ts'
import { CARD, PAPERS, cardSvg, drawnFrom, load } from './map_card.ts'

const world = JSON.parse(readFileSync('content/made-up/world.json', 'utf8')) as World
const saved = JSON.parse(readFileSync('print/card.json', 'utf8')) as typeof CARD & { drawnFrom: string }

describe('the printed map card', () => {
  it('was drawn from the map and the script that are here now', () => {
    expect(saved, 'run: pnpm exec tsx scripts/map_card.ts').toMatchObject(CARD)
    expect(saved.drawnFrom, 'run: pnpm exec tsx scripts/map_card.ts').toBe(drawnFrom(load()))
  })

  it('is true to scale and says it is made up', () => {
    expect(saved.madeUp).toBe(true)
    expect(saved.mapWidthMm).toBe(world.size.w * saved.mmPerMetre)
    expect(saved.mapHeightMm).toBe(world.size.h * saved.mmPerMetre)
    expect(saved.mapLeftMm * 2 + saved.mapWidthMm).toBe(saved.widthMm)
    expect(saved.mapTopMm * 2 + saved.mapHeightMm).toBe(saved.heightMm)
  })

  it.each(Object.values(PAPERS))('$file is one page of $name with room for a printer edge', ({ file, widthMm, heightMm }) => {
    const pdf = readFileSync(`print/${file}`, 'latin1')
    const boxes = [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)]
    expect(boxes).toHaveLength(1)
    expect(Math.abs((Number(boxes[0]![1]) / 72) * 25.4 - widthMm)).toBeLessThan(0.5)
    expect(Math.abs((Number(boxes[0]![2]) / 72) * 25.4 - heightMm)).toBeLessThan(0.5)
    expect(widthMm - CARD.widthMm).toBeGreaterThan(12)
    expect(heightMm - CARD.heightMm).toBeGreaterThan(20)
  })

  it('card.png has the shape the apps are told', () => {
    const png = readFileSync('print/card.png')
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    expect(png.readUInt32BE(16)).toBe(CARD.widthMm * CARD.pixelsPerMm)
    expect(png.readUInt32BE(20)).toBe(CARD.heightMm * CARD.pixelsPerMm)
  })

  it('never draws the same block twice, because a repeat confuses a camera', () => {
    const shapes = [...cardSvg(load().map).matchAll(/<path d="M([^"]+)Z" fill="#/g)].map((m) => {
      const points = m[1]!.split('L').map((p) => p.split(' ').map(Number) as [number, number])
      return points.map(([x, y]) => `${(x - points[0]![0]).toFixed(1)} ${(y - points[0]![1]).toFixed(1)}`).join(',')
    })
    expect(shapes.length).toBeGreaterThan(300)
    expect(new Set(shapes).size).toBe(shapes.length)
  })
})
