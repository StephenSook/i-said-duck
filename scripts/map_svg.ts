// Writes content/made-up/map.svg from world.json and places.json.
// The web map, the printed card and both phone maps are all this one drawing.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import type { Place, Point } from '@duck/contracts'
import type { World } from '../web/src/map/route.ts'

const tidy = (n: number) => String(Number(n.toFixed(2)))
const outline = (wall: Point[]) => wall.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('') + 'Z'

/** Units are metres. 0,0 is the top left and y goes down. */
export function mapSvg(world: World, places: Record<string, Place[]>): string {
  if (!world.madeUp) throw new Error('this map must be made up')
  for (const [round, list] of Object.entries(places)) {
    for (const { name, at } of world.places) {
      const stored = list.find((p) => p.name === name)
      if (!stored || stored.at.x !== at.x || stored.at.y !== at.y) throw new Error(`${name} is not in the same place in ${round}`)
    }
  }
  const { w, h } = world.size
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" data-made-up="true">`,
    `<title>${world.name}, a made-up map</title>`,
    `<desc>1 unit is 1 metre. Written by scripts/map_svg.ts. Do not edit by hand.</desc>`,
    `<rect id="floor" width="${w}" height="${h}" fill="#f4f1e6"/>`,
    '<g id="walls">',
    ...world.walls.map((wall) => `<path d="${outline(wall)}" fill="#d9d3bd"/>`),
    '</g>',
    '<g id="names" font-family="Nunito, system-ui, sans-serif" font-weight="900" font-size="1.8" text-anchor="middle" fill="#6a6751">',
    ...world.places.map(({ name, at }) => `<text x="${tidy(at.x)}" y="${tidy(at.y + 0.6)}">${name}</text>`),
    '</g>',
    '</svg>',
    '',
  ].join('\n')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const read = <T>(name: string) => JSON.parse(readFileSync(`content/made-up/${name}.json`, 'utf8')) as T
  writeFileSync('content/made-up/map.svg', mapSvg(read<World>('world'), read<Record<string, Place[]>>('places')))
  console.log('wrote content/made-up/map.svg')
}
