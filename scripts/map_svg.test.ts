// The web map, the printed card and both phone maps must all be the same made-up map.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { Place } from '@duck/contracts'
import { describe, expect, it } from 'vitest'
import { MapView, WALL } from '../web/src/map/MapView.tsx'
import type { World } from '../web/src/map/route.ts'
import { mapSvg } from './map_svg.ts'

const read = <T>(name: string) => JSON.parse(readFileSync(`content/made-up/${name}`, 'utf8')) as T
const world = read<World>('world.json')
const places = read<Record<string, Place[]>>('places.json')
const saved = readFileSync('content/made-up/map.svg', 'utf8')
const inWeb = createRequire(new URL('../web/package.json', import.meta.url))
const { createElement } = inWeb('react') as { createElement: (part: unknown, props: object) => unknown }
const { renderToStaticMarkup } = inWeb('react-dom/server') as { renderToStaticMarkup: (e: unknown) => string }

// The website paints its walls a little darker than the printed card. The shapes must be the very same.
const walls = (svg: string, colour = '#d9d3bd') => [...svg.matchAll(new RegExp(`<path d="([^"]+)" fill="${colour}"`, 'g'))].map((m) => m[1])
const names = (svg: string) => [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]+)<\/text>/g)].map((m) => [m[3], Number(m[1]).toFixed(2), Number(m[2]).toFixed(2)])

describe('map.svg', () => {
  it('matches the made-up world file', () => {
    expect(saved, 'run: pnpm exec tsx scripts/map_svg.ts').toBe(mapSvg(world, places))
  })

  it('says it is made up', () => {
    expect(saved).toContain('data-made-up="true"')
    expect(() => mapSvg({ ...world, madeUp: false }, places)).toThrow(/made up/)
  })

  it('draws the same walls and names as the web map', () => {
    const web = renderToStaticMarkup(createElement(MapView, { world, label: 'test' }))
    expect(walls(web, WALL)).toHaveLength(world.walls.length)
    expect(walls(saved)).toEqual(walls(web, WALL))
    expect(names(web)).toHaveLength(world.places.length)
    expect(names(saved)).toEqual(names(web))
  })

  it('refuses a place that sits somewhere else in places.json', () => {
    const [round] = Object.keys(places)
    const moved = structuredClone(places)
    moved[round!]![0]!.at.x += 1
    expect(() => mapSvg(world, moved)).toThrow(/Long gate/)
    const lost = structuredClone(places)
    lost[round!]!.pop()
    expect(() => mapSvg(world, lost)).toThrow(/Home wall/)
  })
})
