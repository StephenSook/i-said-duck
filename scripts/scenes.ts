// Brings the big scenes into the site: tsx scripts/scenes.ts, or with --check to see if they are up to date.
// It names the layers with data-part, moves a layer's own transform to a group around it, so the layer can move freely,
// and takes out names and words the page adds itself. A file that is ready already comes through unchanged.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** The layers a page may move. Nothing else gets a name. */
export const PARTS = ['coach', 'player-1', 'player-2', 'player-3', 'player-4', 'player-5', 'player-listening', 'player-sure', 'player-caught', 'trunk', 'splitter', 'wire-1', 'wire-2', 'wire-3', 'wire-4', 'wire-5', 'wires-over', 'duck', 'body', 'head', 'eyes', 'brow', 'mouth', 'arm-left', 'arm-right', 'hand']
const OLD: Record<string, string> = {
  brows: 'brow', 'arm-near': 'arm-left', 'arm-far': 'arm-right',
  'player-up': 'player-1', 'player-down': 'player-2', 'player-bird': 'player-3', 'player-hmm': 'player-4', 'player-away': 'player-5',
  'pose-listening': 'player-1', 'pose-sure': 'player-2', 'pose-wrong': 'player-3',
  ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`strand-${n}`, `wire-${n}`])),
}

export function ready(svg: string): string {
  // Every open group is remembered, so a group added around another one is closed in the right place.
  const open: number[] = []
  return svg
    .replace(/<\?xml[^>]*\?>|<!--[\s\S]*?-->/g, '')
    .replace(/(<svg\b[^>]*?)((?:\s(?:role|aria-label|width|height|class)="[^"]*")+)/g, (all) => all.replace(/\s(?:role|aria-label|width|height|class)="[^"]*"/g, ''))
    .replace(/\n\s*/g, '')
    .replace(/<g\b([^>]*?)(\/?)>|<\/g>/g, (tag, attrs: string | undefined, empty: string) => {
      if (tag === '</g>') return '</g>'.repeat(open.pop() ?? 1)
      if (empty) return tag
      const old = /\sclass="([^"]*)"/.exec(attrs!)?.[1]
      const part = /\sdata-part="([^"]*)"/.exec(attrs!)?.[1] ?? OLD[old!] ?? old
      let rest = attrs!.replace(/\s(?:class|data-part)="[^"]*"/g, '')
      if (!part || !PARTS.includes(part)) { open.push(1); return `<g${rest}>` }
      const own = /\stransform="[^"]*"/.exec(rest)?.[0] ?? ''
      rest = rest.replace(own, '')
      open.push(own ? 2 : 1)
      return `${own ? `<g${own}>` : ''}<g data-part="${part}"${rest}>`
    })
    .replace(/\sclass="[^"]*"/g, '') + '\n'
}

// The wire printer uses one absolute start followed by relative lines and Beziers.
// Flatten each curve, then walk the cumulative lengths at equal intervals.
function samples(d: string) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? []
  const number = () => Number(tokens.shift())
  if (tokens.shift() !== 'M') throw new Error('Missing wire start')
  const path = [{ x: number(), y: number(), distance: 0 }]
  function add(x: number, y: number) {
    const last = path.at(-1)!
    const length = Math.hypot(x - last.x, y - last.y)
    if (!Number.isFinite(length)) throw new Error('Invalid wire')
    if (length) path.push({ x, y, distance: last.distance + length })
  }
  let command = ''
  while (tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[0]!)) command = tokens.shift()!
    const { x, y } = path.at(-1)!
    if (command === 'l') add(x + number(), y + number())
    else if (command === 'h') add(x + number(), y)
    else if (command === 'v') add(x, y + number())
    else if (command === 'q' || command === 'c') {
      const ax = number(), ay = number(), bx = number(), by = number()
      const cubic = command === 'c'
      const cx = cubic ? number() : 0, cy = cubic ? number() : 0
      for (let i = 1; i <= 64; i++) {
        const t = i / 64, u = 1 - t
        const curve = (a: number, b: number, c: number) => cubic
          ? 3 * u * u * t * a + 3 * u * t * t * b + t * t * t * c
          : 2 * u * t * a + t * t * b
        add(x + curve(ax, bx, cx), y + curve(ay, by, cy))
      }
    } else throw new Error('Unknown wire command ' + command)
  }
  let j = 1
  return Array.from({ length: 91 }, (_, i) => {
    const distance = path.at(-1)!.distance * (i / 90)
    while (path[j]!.distance < distance) j++
    const a = path[j - 1]!, b = path[j]!
    const t = (distance - a.distance) / (b.distance - a.distance)
    return [a.x + t * (b.x - a.x), a.y + t * (b.y - a.y)].map(v => Number(v.toFixed(1)))
  })
}

function wires(name: string) {
  const svg = readFileSync(join(to, name + '.svg'), 'utf8')
  return ['trunk', 'wire-1', 'wire-2', 'wire-3', 'wire-4', 'wire-5'].map(part => {
    const path = svg.split('data-part="' + part + '"')[1]?.match(/<path\b[^>]*\sd="([^"]+)"/)?.[1]
    if (!path) throw new Error(name + ' missing ' + part)
    return samples(path)
  })
}

const to = 'web/src/art/scenes'
/** These three go into the site as tools/art prints them. Everything else in the folder is a big scene. */
export const SMALL = ['empty-chairs', 'loose-plug', 'unplugged']

/** One source for every person: tools/art prints the scene, and this file tidies it. */
if (process.argv[1]?.endsWith('scenes.ts')) {
  const check = process.argv.includes('--check')
  const names = readdirSync(to).filter((file) => file.endsWith('.svg')).map((file) => file.slice(0, -4)).filter((name) => !SMALL.includes(name))
  if (!names.length) throw new Error('No scenes in ' + to)
  const old = names.filter((name) => {
    const svg = ready(execFileSync('python3', ['-B', 'tools/art/print.py', name], { encoding: 'utf8' }))
    const file = join(to, name + '.svg')
    if (readFileSync(file, 'utf8') === svg) return false
    if (!check) writeFileSync(file, svg)
    return true
  })
  const file = join(to, '../..', 'story/wires.json')
  const data = JSON.stringify({
    wide: [wires('joke-wide'), wires('straight-wires')],
    tall: [wires('joke-tall'), wires('straight-wires-tall')],
  }) + '\n'
  if (!check) writeFileSync(file, data)
  else if (readFileSync(file, 'utf8') !== data) old.push('wires.json')
  if (check && old.length) throw new Error('Not what tools/art prints: ' + old.join(', ') + '. Run pnpm art.')
  console.log(check ? `${names.length} scenes match their sources` : `${old.length} of ${names.length} scenes written`)
}
